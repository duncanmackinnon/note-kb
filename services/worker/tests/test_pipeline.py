from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from pydantic_settings import SettingsConfigDict

import note_kb_worker.pipeline as pipeline_module
from note_kb_worker.domain import SpeechResult, SpeechSegment
from note_kb_worker.media import MediaToolUnavailable
from note_kb_worker.pipeline import LECTURE_STAGES, LectureJob, LecturePipeline
from note_kb_worker.providers.base import ProviderRegistry
from note_kb_worker.providers.registry import build_registry
from note_kb_worker.queue_worker import (
    QueuedLecture,
    persist_derived_artifacts,
    persist_transcript,
)
from note_kb_worker.settings import Settings


class IsolatedSettings(Settings):
    model_config = SettingsConfigDict(env_file=None, extra="ignore")


@pytest.mark.asyncio
async def test_demo_pipeline_produces_publishable_artifacts(tmp_path: Path) -> None:
    source = tmp_path / "lecture.wav"
    source.write_bytes(b"demo audio")
    work_dir = tmp_path / "work"
    settings = IsolatedSettings(
        demo_mode=True,
        speech_primary_provider="demo",
        llm_economy_provider="demo",
        llm_synthesis_provider="demo",
        llm_adjudication_provider="demo",
        embedding_provider="demo",
        rerank_provider="demo",
    )
    pipeline = LecturePipeline(settings, build_registry(settings))

    results = await pipeline.execute(
        LectureJob(
            lecture_id="lecture-1",
            source_path=source,
            work_dir=work_dir,
            vocabulary=("gradient",),
        )
    )

    assert [result.stage for result in results] == list(LECTURE_STAGES)
    assert not [result for result in results if result.status == "failed"]
    assert (work_dir / "transcript.raw.json").is_file()
    assert (work_dir / "diarization.json").is_file()
    assert (work_dir / "transcript.corrected.json").is_file()
    assert (work_dir / "notes.json").is_file()
    assert (work_dir / "study-materials.json").is_file()
    assert (work_dir / "published.json").is_file()

    embeddings_payload = json.loads(
        (work_dir / "course-model-embeddings.json").read_text(encoding="utf-8")
    )
    assert embeddings_payload["dimensions"] == 1024
    assert len(embeddings_payload["entries"][0]["embedding"]) == 1024


@pytest.mark.asyncio
async def test_recover_interruptions_adjudicates_semantic_reconstruction(
    tmp_path: Path,
) -> None:
    source = tmp_path / "lecture.wav"
    source.write_bytes(b"demo audio")
    work_dir = tmp_path / "work"
    work_dir.mkdir(parents=True, exist_ok=True)

    raw_transcript = SpeechResult(
        provider="demo",
        model="test",
        language="en",
        duration_ms=9000,
        segments=[
            SpeechSegment(
                external_id="seg-1",
                speaker_key="SPEAKER_00",
                start_ms=0,
                end_ms=3000,
                text="For an L-smooth objective we bound the step size.",
                confidence=0.96,
            ),
            SpeechSegment(
                external_id="seg-2",
                speaker_key="SPEAKER_00",
                start_ms=3000,
                end_ms=6000,
                text="[crosstalk] below two over L",
                confidence=0.42,
                overlapped=True,
            ),
            SpeechSegment(
                external_id="seg-3",
                speaker_key="SPEAKER_00",
                start_ms=6000,
                end_ms=9000,
                text="Otherwise the iterates oscillate across the valley.",
                confidence=0.95,
            ),
        ],
    )
    (work_dir / "transcript.raw.json").write_text(
        raw_transcript.model_dump_json(),
        encoding="utf-8",
    )

    settings = IsolatedSettings(demo_mode=True)
    pipeline = LecturePipeline(settings, build_registry(settings))
    result = await pipeline.execute_stage(
        LectureJob(lecture_id="lecture-overlap", source_path=source, work_dir=work_dir),
        "recover_interruptions",
    )

    assert result.status == "completed"
    recovery = json.loads((work_dir / "interruption-recovery.json").read_text(encoding="utf-8"))
    assert len(recovery["candidates"]) == 1
    candidate = recovery["candidates"][0]
    assert candidate["external_id"] == "seg-2"
    assert candidate["reconstruction"]["kind"] == "SEMANTIC_RECONSTRUCTION"
    assert candidate["reconstruction"]["interpretation_level"] == "meaning"


@pytest.mark.asyncio
async def test_queue_worker_persists_transcript_and_derived_artifacts(
    tmp_path: Path,
) -> None:
    class FakeTransaction:
        async def __aenter__(self) -> FakeTransaction:
            return self

        async def __aexit__(self, *_args: object) -> None:
            return None

    class FakeConnection:
        def __init__(self) -> None:
            self.executed: list[str] = []
            self._counter = 0

        def transaction(self) -> FakeTransaction:
            return FakeTransaction()

        async def execute(self, query: str, *_args: object) -> str:
            self.executed.append(" ".join(query.split()))
            return "OK"

        async def fetchval(self, query: str, *_args: object) -> str:
            self.executed.append(" ".join(query.split()))
            self._counter += 1
            return f"00000000-0000-0000-0000-{self._counter:012d}"

    source = tmp_path / "lecture.wav"
    source.write_bytes(b"demo audio")
    work_dir = tmp_path / "work"
    settings = IsolatedSettings(demo_mode=True)
    pipeline = LecturePipeline(settings, build_registry(settings))
    await pipeline.execute(
        LectureJob(lecture_id="lecture-1", source_path=source, work_dir=work_dir)
    )

    queued = QueuedLecture(
        workspace_id="00000000-0000-0000-0000-000000000001",
        course_id="00000000-0000-0000-0000-000000000002",
        lecture_id="00000000-0000-0000-0000-000000000003",
        processing_run_id="00000000-0000-0000-0000-000000000004",
        source_path=source,
        work_dir=work_dir,
    )
    conn = FakeConnection()
    seg_ids, prof_id = await persist_transcript(conn, queued)
    await persist_derived_artifacts(
        conn,
        queued,
        segment_ids=seg_ids,
        professor_speaker_id=prof_id,
    )

    joined_sql = "\n".join(conn.executed)
    assert "insert into public.transcript_segments" in joined_sql
    assert "insert into public.note_documents" in joined_sql
    assert "insert into public.note_blocks" in joined_sql
    assert "insert into public.flashcards" in joined_sql
    assert "insert into public.exercises" in joined_sql
    assert "insert into public.audio_clips" in joined_sql
    assert "insert into public.embeddings" in joined_sql


@pytest.mark.asyncio
async def test_pipeline_returns_failed_stage_for_provider_error(tmp_path: Path) -> None:
    class FailingSpeechProvider:
        name = "failing"

        async def transcribe(self, *_args: Any, **_kwargs: Any) -> None:
            raise RuntimeError("Provider balance exhausted")

    source = tmp_path / "lecture.wav"
    source.write_bytes(b"demo audio")
    settings = IsolatedSettings(
        demo_mode=True,
        speech_primary_provider="failing",
    )
    providers = ProviderRegistry()
    providers.register("speech", "failing", FailingSpeechProvider)
    pipeline = LecturePipeline(settings, providers)

    result = await pipeline.execute_stage(
        LectureJob(
            lecture_id="lecture-1",
            source_path=source,
            work_dir=tmp_path / "work",
        ),
        "transcribe",
    )

    assert result.status == "failed"
    assert result.error == {
        "type": "RuntimeError",
        "message": "Provider balance exhausted",
    }


@pytest.mark.asyncio
async def test_pipeline_continues_without_local_media_tools(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    source = tmp_path / "lecture.wav"
    source.write_bytes(b"demo audio")
    settings = IsolatedSettings(demo_mode=False)
    pipeline = LecturePipeline(settings, build_registry(settings))

    def missing_ffprobe(_source: Path) -> dict[str, str]:
        raise MediaToolUnavailable("ffprobe missing")

    def missing_ffmpeg(_source: Path, _destination: Path) -> None:
        raise MediaToolUnavailable("ffmpeg missing")

    monkeypatch.setattr(pipeline_module, "inspect_media", missing_ffprobe)
    monkeypatch.setattr(pipeline_module, "normalize_audio", missing_ffmpeg)

    job = LectureJob(
        lecture_id="lecture-1",
        source_path=source,
        work_dir=tmp_path / "work",
    )

    validate = await pipeline.execute_stage(job, "validate_sources")
    normalize = await pipeline.execute_stage(job, "normalize_media")

    assert validate.status == "completed"
    assert validate.metrics == {}
    assert (job.work_dir / "media-inspection.json").is_file()
    assert normalize.status == "skipped"
    assert normalize.error == {
        "type": "MediaToolUnavailable",
        "message": "ffmpeg missing",
    }
