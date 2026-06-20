from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

import structlog

from note_kb_worker.domain import StageArtifact, StageResult
from note_kb_worker.media import inspect_media, normalize_audio
from note_kb_worker.providers.base import ProviderRegistry
from note_kb_worker.settings import Settings

logger = structlog.get_logger()

LECTURE_STAGES = (
    "validate_sources",
    "normalize_media",
    "transcribe",
    "diarize",
    "infer_professor",
    "align_multimodal_timeline",
    "classify_turns",
    "recover_interruptions",
    "correct_transcript",
    "update_course_model",
    "generate_notes",
    "generate_study_materials",
    "generate_clips",
    "publish",
    "cleanup_raw_media",
)


@dataclass(frozen=True, slots=True)
class LectureJob:
    lecture_id: str
    source_path: Path
    work_dir: Path
    language: str | None = "en"
    vocabulary: tuple[str, ...] = ()


StageHandler = Callable[[LectureJob], Awaitable[StageResult]]


class LecturePipeline:
    def __init__(self, settings: Settings, providers: ProviderRegistry) -> None:
        self.settings = settings
        self.providers = providers
        self._handlers: dict[str, StageHandler] = {
            "validate_sources": self._validate_sources,
            "normalize_media": self._normalize_media,
            "transcribe": self._transcribe,
        }

    async def execute(self, job: LectureJob) -> list[StageResult]:
        results: list[StageResult] = []
        for stage in LECTURE_STAGES:
            result = await self.execute_stage(job, stage)
            results.append(result)
            await logger.ainfo(
                "lecture_stage_finished",
                lecture_id=job.lecture_id,
                stage=stage,
                status=result.status,
            )
            if result.status == "failed":
                break
        return results

    async def execute_stage(self, job: LectureJob, stage: str) -> StageResult:
        if stage not in LECTURE_STAGES:
            raise ValueError(f"Unknown lecture stage: {stage}")
        handler = self._handlers.get(stage, self._placeholder(stage))
        return await handler(job)

    async def _validate_sources(self, job: LectureJob) -> StageResult:
        try:
            metadata = inspect_media(job.source_path)
        except Exception as exc:
            if self.settings.demo_mode:
                metadata = {"demo": True, "source": str(job.source_path)}
            else:
                return StageResult(
                    stage="validate_sources",
                    status="failed",
                    error={"type": type(exc).__name__, "message": str(exc)},
                )
        return StageResult(
            stage="validate_sources",
            status="completed",
            artifacts=[
                StageArtifact(
                    artifact_type="media_inspection",
                    artifact_id=f"{job.lecture_id}:inspection",
                    metadata=metadata,
                )
            ],
        )

    async def _normalize_media(self, job: LectureJob) -> StageResult:
        destination = job.work_dir / "normalized.wav"
        try:
            normalize_audio(job.source_path, destination)
        except Exception as exc:
            if self.settings.demo_mode:
                return StageResult(
                    stage="normalize_media",
                    status="skipped",
                    metrics={"demo_mode": 1},
                )
            return StageResult(
                stage="normalize_media",
                status="failed",
                error={"type": type(exc).__name__, "message": str(exc)},
            )
        return StageResult(
            stage="normalize_media",
            status="completed",
            artifacts=[
                StageArtifact(
                    artifact_type="normalized_audio",
                    artifact_id=f"{job.lecture_id}:normalized-audio",
                    payload_ref=str(destination),
                )
            ],
        )

    async def _transcribe(self, job: LectureJob) -> StageResult:
        provider = self.providers.create("speech", self.settings.speech_primary_provider)
        source = job.work_dir / "normalized.wav"
        if not source.exists():
            source = job.source_path
        result = await provider.transcribe(
            source,
            language=job.language,
            vocabulary=job.vocabulary,
            diarize=True,
        )
        return StageResult(
            stage="transcribe",
            status="completed",
            artifacts=[
                StageArtifact(
                    artifact_type="raw_transcript",
                    artifact_id=f"{job.lecture_id}:raw-transcript",
                    metadata={
                        "provider": result.provider,
                        "model": result.model,
                        "segments": len(result.segments),
                    },
                )
            ],
            metrics={"duration_ms": float(result.duration_ms)},
        )

    def _placeholder(self, stage: str) -> StageHandler:
        async def run(_job: LectureJob) -> StageResult:
            return StageResult(
                stage=stage,
                status="skipped",
                metrics={
                    "adapter_required": 1,
                    "timestamp": datetime.now(UTC).timestamp(),
                },
            )

        return run
