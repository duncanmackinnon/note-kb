from __future__ import annotations

import asyncio
import hashlib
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
) -> tuple[dict[str, str], str | None]:
    transcript_path = lecture.work_dir / "transcript.raw.json"
    if not transcript_path.exists():
        return {}, None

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
    corrected_map = {
        item["external_id"]: item
        for item in corrections.get("segments", [])
    }

    segment_ids: dict[str, str] = {}
    professor_speaker_id: str | None = None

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
            corr_item = corrected_map.get(external_id)
            revised = str(corr_item["corrected_text"]) if corr_item else evidence_text
            turn_kind = kinds.get(external_id, "uncertain")
            collapsed = turn_kind in {"side_conversation", "noise"}
            seg_db_id = await connection.fetchval(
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
                returning id::text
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
            if seg_db_id is not None:
                segment_ids[external_id] = str(seg_db_id)

                if revised.strip() != evidence_text.strip():
                    rev_conf = float(corr_item.get("confidence", 0.85)) if corr_item else 0.85
                    await connection.execute(
                        """
                        insert into public.transcript_revisions (
                          workspace_id, segment_id, original_text, revised_text,
                          reason, confidence, processing_run_id
                        )
                        values ($1::uuid, $2::uuid, $3, $4, $5, $6, $7::uuid)
                        """,
                        lecture.workspace_id,
                        str(seg_db_id),
                        evidence_text,
                        revised,
                        "terminology",
                        min(1.0, max(0.0, rev_conf)),
                        lecture.processing_run_id,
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

    return segment_ids, professor_speaker_id


async def persist_derived_artifacts(
    connection: asyncpg.Connection[Any],
    lecture: QueuedLecture,
    *,
    segment_ids: dict[str, str],
    professor_speaker_id: str | None,
) -> None:
    recovery_path = lecture.work_dir / "interruption-recovery.json"
    notes_path = lecture.work_dir / "notes.json"
    study_path = lecture.work_dir / "study-materials.json"
    clips_path = lecture.work_dir / "clips.json"
    embeddings_path = lecture.work_dir / "course-model-embeddings.json"

    async with connection.transaction():
        if recovery_path.exists():
            recovery = orjson.loads(recovery_path.read_bytes())
            await connection.execute(
                "delete from public.reconstructions where lecture_id = $1::uuid",
                lecture.lecture_id,
            )
            for item in recovery.get("candidates", []):
                recon = item.get("reconstruction")
                if not isinstance(recon, dict):
                    continue
                ext_id = str(item.get("external_id", ""))
                await connection.execute(
                    """
                    insert into public.reconstructions (
                      workspace_id, lecture_id, segment_id, kind, start_ms, end_ms,
                      best_interpretation, interpretation_level, alternatives,
                      confidence, adjudication
                    )
                    values (
                      $1::uuid, $2::uuid, $3::uuid, $4::public.reconstruction_kind,
                      $5, $6, $7, $8, $9::jsonb, $10, $11::jsonb
                    )
                    """,
                    lecture.workspace_id,
                    lecture.lecture_id,
                    segment_ids.get(ext_id),
                    str(recon.get("kind", "UNRECOVERABLE")),
                    int(item.get("start_ms", 0)),
                    int(item.get("end_ms", 1)),
                    recon.get("best_interpretation"),
                    str(recon.get("interpretation_level", "unknown")),
                    json.dumps(recon.get("alternatives", [])),
                    float(recon.get("confidence", 0.0)),
                    json.dumps({"reason": item.get("reason", "low_asr_confidence")}),
                )

        if notes_path.exists():
            notes = orjson.loads(notes_path.read_bytes())
            await connection.execute(
                "delete from public.note_documents where lecture_id = $1::uuid",
                lecture.lecture_id,
            )
            blocks: list[dict[str, Any]] = []
            for sec_idx, section in enumerate(notes.get("sections", [])):
                heading = str(section.get("heading", f"Section {sec_idx + 1}"))
                blocks.append(
                    {
                        "id": f"heading-{sec_idx + 1}",
                        "type": "heading",
                        "level": 2,
                        "text": heading,
                        "citations": [],
                    }
                )
                bullets = [str(b) for b in section.get("bullets", []) if str(b).strip()]
                if bullets:
                    blocks.append(
                        {
                            "id": f"exp-{sec_idx + 1}",
                            "type": "explanation",
                            "title": heading,
                            "text": " ".join(bullets),
                            "citations": [],
                        }
                    )

            document_payload = {
                "id": f"note-doc-{lecture.lecture_id}",
                "lectureId": lecture.lecture_id,
                "title": str(notes.get("title", "Lecture Notes")),
                "theme": "academic",
                "version": 1,
                "overview": str(notes.get("summary", "")),
                "learningObjectives": [],
                "blocks": blocks,
                "summary": [str(notes.get("summary", ""))] if notes.get("summary") else [],
                "glossary": [],
                "exercises": [],
            }
            doc_id = await connection.fetchval(
                """
                insert into public.note_documents (
                  workspace_id, lecture_id, title, theme, schema_version,
                  document, version, status
                )
                values ($1::uuid, $2::uuid, $3, 'academic', '1.0', $4::jsonb, 1, 'published')
                returning id::text
                """,
                lecture.workspace_id,
                lecture.lecture_id,
                document_payload["title"],
                json.dumps(document_payload),
            )
            if doc_id is not None:
                for seq, block in enumerate(blocks):
                    await connection.execute(
                        """
                        insert into public.note_blocks (
                          workspace_id, note_document_id, sequence, block_type, content
                        )
                        values ($1::uuid, $2::uuid, $3, $4, $5::jsonb)
                        """,
                        lecture.workspace_id,
                        str(doc_id),
                        seq,
                        str(block["type"]),
                        json.dumps(block),
                    )

        if study_path.exists():
            study = orjson.loads(study_path.read_bytes())
            await connection.execute(
                "delete from public.flashcards where lecture_id = $1::uuid",
                lecture.lecture_id,
            )
            await connection.execute(
                "delete from public.exercises where lecture_id = $1::uuid",
                lecture.lecture_id,
            )
            for card in study.get("flashcards", []):
                await connection.execute(
                    """
                    insert into public.flashcards (
                      workspace_id, course_id, lecture_id, kind, front, back
                    )
                    values ($1::uuid, $2::uuid, $3::uuid, 'atomic', $4::jsonb, $5::jsonb)
                    """,
                    lecture.workspace_id,
                    lecture.course_id,
                    lecture.lecture_id,
                    json.dumps({"text": str(card.get("front", ""))}),
                    json.dumps({"text": str(card.get("back", ""))}),
                )
            for question in study.get("questions", []):
                await connection.execute(
                    """
                    insert into public.exercises (
                      workspace_id, course_id, lecture_id, kind, difficulty,
                      prompt, hints, answer, validation
                    )
                    values (
                      $1::uuid, $2::uuid, $3::uuid, 'explanation', 2,
                      $4, '[]'::jsonb, $5, $6::jsonb
                    )
                    """,
                    lecture.workspace_id,
                    lecture.course_id,
                    lecture.lecture_id,
                    str(question.get("question", "")),
                    str(question.get("answer", "")),
                    json.dumps({"grounded": True}),
                )

        if clips_path.exists():
            clips_data = orjson.loads(clips_path.read_bytes())
            await connection.execute(
                "delete from public.audio_clips where lecture_id = $1::uuid",
                lecture.lecture_id,
            )
            for clip in clips_data.get("clips", []):
                start_ms = int(clip.get("start_ms", 0))
                end_ms = max(start_ms + 1, int(clip.get("end_ms", start_ms + 1000)))
                label = str(clip.get("label", "Lecture moment"))
                clip_file = clip.get("path")
                if isinstance(clip_file, str) and Path(clip_file).is_file():
                    checksum = hashlib.sha256(Path(clip_file).read_bytes()).hexdigest()
                else:
                    checksum = hashlib.sha256(
                        f"{lecture.lecture_id}:{start_ms}:{end_ms}:{label}".encode()
                    ).hexdigest()
                await connection.execute(
                    """
                    insert into public.audio_clips (
                      workspace_id, lecture_id, title, start_ms, end_ms,
                      speaker_id, transcript, local_object_key, checksum
                    )
                    values (
                      $1::uuid, $2::uuid, $3, $4, $5,
                      $6::uuid, $7, $8, $9
                    )
                    """,
                    lecture.workspace_id,
                    lecture.lecture_id,
                    label[:120],
                    start_ms,
                    end_ms,
                    professor_speaker_id,
                    label,
                    clip_file if isinstance(clip_file, str) else None,
                    checksum,
                )

        if embeddings_path.exists():
            emb_data = orjson.loads(embeddings_path.read_bytes())
            dimensions = int(emb_data.get("dimensions", 0))
            provider_name = str(emb_data.get("provider", "demo"))
            if dimensions == 1024:
                await connection.execute(
                    "delete from public.source_chunks where lecture_id = $1::uuid",
                    lecture.lecture_id,
                )
                for entry in emb_data.get("entries", []):
                    vector = entry.get("embedding", [])
                    if not isinstance(vector, list) or len(vector) != 1024:
                        continue
                    ext_id = str(entry.get("external_id", ""))
                    chunk_id = await connection.fetchval(
                        """
                        insert into public.source_chunks (
                          workspace_id, course_id, lecture_id, transcript_segment_id,
                          chunk_kind, content, source_locator, speaker_id
                        )
                        values (
                          $1::uuid, $2::uuid, $3::uuid, $4::uuid,
                          'transcript_turn', $5, $6::jsonb, $7::uuid
                        )
                        returning id::text
                        """,
                        lecture.workspace_id,
                        lecture.course_id,
                        lecture.lecture_id,
                        segment_ids.get(ext_id),
                        str(entry.get("text", "")),
                        json.dumps({"external_id": ext_id}),
                        professor_speaker_id,
                    )
                    if chunk_id is not None:
                        vector_literal = "[" + ",".join(f"{float(v):.6f}" for v in vector) + "]"
                        await connection.execute(
                            """
                            insert into public.embeddings (
                              workspace_id, source_chunk_id, model, dimensions, embedding
                            )
                            values ($1::uuid, $2::uuid, $3, 1024, $4::vector)
                            """,
                            lecture.workspace_id,
                            str(chunk_id),
                            provider_name,
                            vector_literal,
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

        segment_ids, professor_speaker_id = await persist_transcript(connection, lecture)
        if failed_result is None:
            await persist_derived_artifacts(
                connection,
                lecture,
                segment_ids=segment_ids,
                professor_speaker_id=professor_speaker_id,
            )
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
