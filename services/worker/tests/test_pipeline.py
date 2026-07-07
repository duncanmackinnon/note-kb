from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

import note_kb_worker.pipeline as pipeline_module
from note_kb_worker.media import MediaToolUnavailable
from note_kb_worker.pipeline import LECTURE_STAGES, LectureJob, LecturePipeline
from note_kb_worker.providers.base import ProviderRegistry
from note_kb_worker.providers.registry import build_registry
from note_kb_worker.settings import Settings


@pytest.mark.asyncio
async def test_demo_pipeline_produces_publishable_artifacts(tmp_path: Path) -> None:
    source = tmp_path / "lecture.wav"
    source.write_bytes(b"demo audio")
    work_dir = tmp_path / "work"
    settings = Settings(
        _env_file=None,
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


@pytest.mark.asyncio
async def test_pipeline_returns_failed_stage_for_provider_error(tmp_path: Path) -> None:
    class FailingSpeechProvider:
        name = "failing"

        async def transcribe(self, *_args: Any, **_kwargs: Any) -> None:
            raise RuntimeError("Provider balance exhausted")

    source = tmp_path / "lecture.wav"
    source.write_bytes(b"demo audio")
    settings = Settings(
        _env_file=None,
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
    settings = Settings(_env_file=None, demo_mode=False)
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
