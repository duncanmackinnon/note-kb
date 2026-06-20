from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any

import asyncpg
import structlog
from pydantic import Field

from note_kb_worker.cli import build_registry
from note_kb_worker.domain import StrictModel
from note_kb_worker.pipeline import LectureJob, LecturePipeline
from note_kb_worker.settings import get_settings

logger = structlog.get_logger()
QUEUE_NAME = "lecture_processing"


class QueuedLecture(StrictModel):
    lecture_id: str
    source_path: Path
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


async def run_queue_worker() -> None:
    settings = get_settings()
    if not settings.database_url:
        raise RuntimeError("DATABASE_URL is required to run the private queue worker")

    pipeline = LecturePipeline(settings, build_registry())
    connection = await asyncpg.connect(settings.database_url)
    try:
        await logger.ainfo("queue_worker_started", queue=QUEUE_NAME)
        while True:
            message = await read_message(connection)
            if message is None:
                await asyncio.sleep(2)
                continue

            lecture = message.lecture
            lecture.work_dir.mkdir(parents=True, exist_ok=True)
            results = await pipeline.execute(
                LectureJob(
                    lecture_id=lecture.lecture_id,
                    source_path=lecture.source_path,
                    work_dir=lecture.work_dir,
                    language=lecture.language,
                    vocabulary=tuple(lecture.vocabulary),
                )
            )
            if all(result.status != "failed" for result in results):
                await archive_message(connection, message.msg_id)
            else:
                await logger.aerror(
                    "queue_message_failed",
                    queue=QUEUE_NAME,
                    msg_id=message.msg_id,
                    lecture_id=lecture.lecture_id,
                )
    finally:
        await connection.close()
