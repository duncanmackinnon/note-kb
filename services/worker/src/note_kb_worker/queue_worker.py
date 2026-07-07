from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any

import asyncpg
import httpx
import orjson
import structlog
from pydantic import Field

from note_kb_worker.domain import StrictModel
from note_kb_worker.pipeline import LECTURE_STAGES, LectureJob, LecturePipeline
from note_kb_worker.providers import build_registry
from note_kb_worker.settings import get_settings

logger = structlog.get_logger()
QUEUE_NAME = "lecture_processing"


class QueuedLecture(StrictModel):
    workspace_id: str
    course_id: str
    lecture_id: str
    processing_run_id: str
    source_download_url: str | None = None
    source_file_name: str | None = None
    source_path: Path | None = None
    work_dir: Path
    language: str | None = "en"
    vocabulary: list[str] = Field(default_factory=list)


class QueueMessage(StrictModel):
    msg_id: int
    lecture: QueuedLecture


async def read_message(connection: asyncpg.Connection[Any]) -> QueueMessage | None:
    row = await connection.fetchrow(
        """
        select msg_id, message
        from pgmq.read(
          queue_name => $1,
          vt => $2,
          qty => $3
        )
        """,
        QUEUE_NAME,
        1800,
        1,
    )
    if row is None:
        return None
    raw_message = row["message"]
    payload = json.loads(raw_message) if isinstance(raw_message, str) else raw_message
    return QueueMessage(
        msg_id=int(row["msg_id"]),
        lecture=QueuedLecture.model_validate(payload),
    )


async def archive_message(connection: asyncpg.Connection[Any], msg_id: int) -> None:
    archived = await connection.fetchval(
        "select pgmq.archive(queue_name => $1, msg_id => $2)",
        QUEUE_NAME,
        msg_id,
    )
    if not archived:
        raise RuntimeError(f"Could not archive queue message {msg_id}")


async def fail_queued_lecture(
    connection: asyncpg.Connection[Any],
    lecture: QueuedLecture,
    error: dict[str, Any],
) -> None:
    await connection.execute(
        """
        update public.processing_runs
        set status = 'failed', completed_at = now(), error = $2::jsonb
        where id = $1::uuid
        """,
        lecture.processing_run_id,
        json.dumps(error),
    )
    await connection.execute(
        """
        update public.lectures
        set status = 'failed', updated_at = now()
        where id = $1::uuid
        """,
        lecture.lecture_id,
    )


async def download_source(lecture: QueuedLecture) -> Path:
    if lecture.source_path is not None:
        return lecture.source_path
    if not lecture.source_download_url:
        raise RuntimeError("Queue message does not contain a source path or download URL")

    file_name = Path(lecture.source_file_name or "source-media").name
    destination = lecture.work_dir / f"source-{file_name}"
    async with (
        httpx.AsyncClient(timeout=300) as client,
        client.stream("GET", lecture.source_download_url) as response,
    ):
        response.raise_for_status()
        with destination.open("wb") as output:
            async for chunk in response.aiter_bytes():
                output.write(chunk)
    return destination


async def start_stage(
    connection: asyncpg.Connection[Any],
    lecture: QueuedLecture,
    stage: str,
    progress: float,
) -> int:
    attempt = await connection.fetchval(
        """
        select coalesce(max(attempt), 0) + 1
        from public.processing_stage_attempts
        where processing_run_id = $1::uuid and stage = $2
        """,
        lecture.processing_run_id,
        stage,
    )
    await connection.execute(
        """
        insert into public.processing_stage_attempts (
          workspace_id, processing_run_id, stage, attempt, status
        )
        values ($1::uuid, $2::uuid, $3, $4, 'running')
        """,
        lecture.workspace_id,
        lecture.processing_run_id,
        stage,
        attempt,
    )
    await connection.execute(
        """
        update public.processing_runs
        set status = 'running', current_stage = $2, started_at = coalesce(started_at, now())
        where id = $1::uuid
        """,
        lecture.processing_run_id,
        stage,
    )
    await connection.execute(
        """
        update public.lectures
        set status = 'processing', processing_progress = $2, updated_at = now()
        where id = $1::uuid
        """,
        lecture.lecture_id,
        progress,
    )
    return int(attempt)


async def finish_stage(
    connection: asyncpg.Connection[Any],
    lecture: QueuedLecture,
    stage: str,
    attempt: int,
    status: str,
    metrics: dict[str, float],
    error: dict[str, Any] | None,
) -> None:
    await connection.execute(
        """
        update public.processing_stage_attempts
        set status = $4,
            metrics = $5::jsonb,
            error = $6::jsonb,
            completed_at = now()
        where processing_run_id = $1::uuid and stage = $2 and attempt = $3
        """,
        lecture.processing_run_id,
        stage,
        attempt,
        status,
        json.dumps(metrics),
        json.dumps(error) if error else None,
    )


async def persist_transcript(
    connection: asyncpg.Connection[Any],
    lecture: QueuedLecture,
) -> None:
    transcript_path = lecture.work_dir / "transcript.raw.json"
    if not transcript_path.exists():
        return

    transcript = orjson.loads(transcript_path.read_bytes())
    classifications_path = lecture.work_dir / "turn-classifications.json"
    corrections_path = lecture.work_dir / "transcript.corrected.json"
    professor_path = lecture.work_dir / "professor-inference.json"
    classifications = (
        orjson.loads(classifications_path.read_bytes()) if classifications_path.exists() else {}
    )
    corrections = (
        orjson.loads(corrections_path.read_bytes()) if corrections_path.exists() else {}
    )
    professor = orjson.loads(professor_path.read_bytes()) if professor_path.exists() else {}
    kinds = {
        item["external_id"]: item["turn_kind"]
        for item in classifications.get("segments", [])
    }
    corrected_text = {
        item["external_id"]: item["corrected_text"]
        for item in corrections.get("segments", [])
    }

    async with connection.transaction():
        await connection.execute(
            "delete from public.transcript_segments where lecture_id = $1::uuid",
            lecture.lecture_id,
        )
        await connection.execute(
            "delete from public.speakers where lecture_id = $1::uuid",
            lecture.lecture_id,
        )
        speaker_ids: dict[str, str] = {}
        speaker_keys = sorted(
            {
                str(segment.get("speaker_key") or "UNKNOWN")
                for segment in transcript.get("segments", [])
            }
        )
        for index, speaker_key in enumerate(speaker_keys, start=1):
            is_professor = speaker_key == professor.get("speaker_id")
            speaker_id = await connection.fetchval(
                """
                insert into public.speakers (
                  workspace_id, course_id, lecture_id, label, role, role_score,
                  external_cluster_key
                )
                values (
                  $1::uuid, $2::uuid, $3::uuid, $4,
                  $5::public.speaker_role, $6, $7
                )
                returning id::text
                """,
                lecture.workspace_id,
                lecture.course_id,
                lecture.lecture_id,
                "Professor" if is_professor else f"Speaker {index}",
                professor.get("role", "professor") if is_professor else "unknown",
                professor.get("score") if is_professor else None,
                speaker_key,
            )
            speaker_ids[speaker_key] = str(speaker_id)

        for sequence, segment in enumerate(transcript.get("segments", [])):
            external_id = str(segment["external_id"])
            speaker_key = str(segment.get("speaker_key") or "UNKNOWN")
            evidence_text = str(segment["text"])
            revised = corrected_text.get(external_id, evidence_text)
            turn_kind = kinds.get(external_id, "uncertain")
            collapsed = turn_kind in {"side_conversation", "noise"}
            await connection.execute(
                """
                insert into public.transcript_segments (
                  workspace_id, lecture_id, speaker_id, sequence, start_ms, end_ms,
                  evidence_text, corrected_text, focused_text, turn_kind, confidence,
                  speaker_confidence, overlapped, collapsed_in_focused_view, words,
                  provider_metadata
                )
                values (
                  $1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9,
                  $10::public.turn_kind, $11, $12, $13, $14, $15::jsonb, $16::jsonb
                )
                """,
                lecture.workspace_id,
                lecture.lecture_id,
                speaker_ids[speaker_key],
                sequence,
                int(segment["start_ms"]),
                int(segment["end_ms"]),
                evidence_text,
                revised,
                None if collapsed else revised,
                turn_kind,
                float(segment.get("confidence") or 0.5),
                float(professor.get("score") or 0.5)
                if speaker_key == professor.get("speaker_id")
                else 0.5,
                bool(segment.get("overlapped", False)),
                collapsed,
                json.dumps(segment.get("words", [])),
                json.dumps(
                    {
                        **segment.get("provider_metadata", {}),
                        "external_id": external_id,
                    }
                ),
            )

        professor_speaker_id = speaker_ids.get(str(professor.get("speaker_id")))
        await connection.execute(
            """
            update public.lectures
            set duration_ms = $2,
                professor_speaker_id = $3::uuid,
                professor_confidence = $4,
                updated_at = now()
            where id = $1::uuid
            """,
            lecture.lecture_id,
            int(transcript["duration_ms"]),
            professor_speaker_id,
            professor.get("score"),
        )


async def run_queue_worker() -> None:
    await run_queue_worker_loop()


async def run_queue_worker_loop(*, run_once: bool = False) -> bool:
    settings = get_settings()
    if not settings.database_url:
        raise RuntimeError("DATABASE_URL is required to run the private queue worker")

    pipeline = LecturePipeline(settings, build_registry(settings))
    connection = await asyncpg.connect(settings.database_url)
    processed_any = False
    try:
        await logger.ainfo("queue_worker_started", queue=QUEUE_NAME)
        while True:
            message = await read_message(connection)
            if message is None:
                if run_once:
                    return processed_any
                await asyncio.sleep(2)
                continue

            await process_queue_message(connection, pipeline, message)
            processed_any = True
            if run_once:
                return True
    finally:
        await connection.close()


async def process_queue_message(
    connection: asyncpg.Connection[Any],
    pipeline: LecturePipeline,
    message: QueueMessage,
) -> None:
    lecture = message.lecture
    try:
        lecture.work_dir.mkdir(parents=True, exist_ok=True)
        source_path = await download_source(lecture)
        job = LectureJob(
            lecture_id=lecture.lecture_id,
            source_path=source_path,
            work_dir=lecture.work_dir,
            language=lecture.language,
            vocabulary=tuple(lecture.vocabulary),
        )
        failed_result = None
        for index, stage in enumerate(LECTURE_STAGES):
            attempt = await start_stage(
                connection,
                lecture,
                stage,
                index / len(LECTURE_STAGES),
            )
            result = await pipeline.execute_stage(job, stage)
            await finish_stage(
                connection,
                lecture,
                stage,
                attempt,
                result.status,
                result.metrics,
                result.error,
            )
            if result.status == "failed":
                failed_result = result
                break

        await persist_transcript(connection, lecture)
        if failed_result is None:
            await connection.execute(
                """
                update public.processing_runs
                set status = 'completed', current_stage = 'cleanup_raw_media',
                    completed_at = now(), error = null
                where id = $1::uuid
                """,
                lecture.processing_run_id,
            )
            await connection.execute(
                """
                update public.lectures
                set status = 'ready', processing_progress = 1, published_at = now(),
                    updated_at = now()
                where id = $1::uuid
                """,
                lecture.lecture_id,
            )
        else:
            await fail_queued_lecture(
                connection,
                lecture,
                failed_result.error or {"message": "Processing failed"},
            )
            await logger.aerror(
                "queue_message_failed",
                queue=QUEUE_NAME,
                msg_id=message.msg_id,
                lecture_id=lecture.lecture_id,
            )
    except Exception as exc:
        await fail_queued_lecture(
            connection,
            lecture,
            {"type": type(exc).__name__, "message": str(exc)},
        )
        await logger.aerror(
            "queue_message_crashed",
            queue=QUEUE_NAME,
            msg_id=message.msg_id,
            lecture_id=lecture.lecture_id,
            error_type=type(exc).__name__,
            error_message=str(exc),
        )
    finally:
        await archive_message(connection, message.msg_id)
