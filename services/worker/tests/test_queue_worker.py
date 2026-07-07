from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

import note_kb_worker.queue_worker as queue_worker_module
from note_kb_worker.queue_worker import QueuedLecture, QueueMessage, process_queue_message


class FakeConnection:
    def __init__(self) -> None:
        self.executed: list[tuple[str, tuple[Any, ...]]] = []
        self.archived = False

    async def execute(self, query: str, *args: Any) -> None:
        self.executed.append((query, args))

    async def fetchval(self, query: str, *args: Any) -> bool:
        if "pgmq.archive" in query:
            self.archived = True
            return True
        raise AssertionError(f"Unexpected fetchval: {query}")


class UnusedPipeline:
    pass


@pytest.mark.asyncio
async def test_queue_message_download_failure_marks_run_failed_and_archives(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def fail_download(_lecture: QueuedLecture) -> Path:
        raise RuntimeError("signed URL expired")

    monkeypatch.setattr(queue_worker_module, "download_source", fail_download)
    connection = FakeConnection()
    lecture = QueuedLecture(
        workspace_id="00000000-0000-4000-8000-000000000001",
        course_id="00000000-0000-4000-8000-000000000002",
        lecture_id="00000000-0000-4000-8000-000000000003",
        processing_run_id="00000000-0000-4000-8000-000000000004",
        work_dir=tmp_path,
        source_download_url="https://example.invalid/source.wav",
        source_file_name="source.wav",
    )

    await process_queue_message(
        connection,  # type: ignore[arg-type]
        UnusedPipeline(),  # type: ignore[arg-type]
        QueueMessage(msg_id=7, lecture=lecture),
    )

    assert connection.archived is True
    assert any("update public.processing_runs" in query for query, _args in connection.executed)
    assert any("update public.lectures" in query for query, _args in connection.executed)
    assert any(
        args[1] == '{"type": "RuntimeError", "message": "signed URL expired"}'
        for _query, args in connection.executed
        if len(args) >= 2
    )
