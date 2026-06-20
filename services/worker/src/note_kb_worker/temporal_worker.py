from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import timedelta
from pathlib import Path
from typing import Any

from temporalio import activity, workflow
from temporalio.client import Client, TLSConfig
from temporalio.common import RetryPolicy
from temporalio.worker import Worker

with workflow.unsafe.imports_passed_through():
    from note_kb_worker.pipeline import LECTURE_STAGES, LectureJob, LecturePipeline
    from note_kb_worker.providers import (
        DemoEmbeddingProvider,
        DemoLanguageModelProvider,
        DemoRerankProvider,
        DemoSpeechProvider,
        ProviderRegistry,
    )
    from note_kb_worker.settings import get_settings


@dataclass(frozen=True)
class LectureWorkflowInput:
    lecture_id: str
    source_path: str
    work_dir: str
    language: str | None = "en"
    vocabulary: tuple[str, ...] = ()


@dataclass(frozen=True)
class StageActivityInput:
    lecture: LectureWorkflowInput
    stage: str


def build_registry() -> ProviderRegistry:
    registry = ProviderRegistry()
    registry.register("speech", "demo", DemoSpeechProvider)
    registry.register("language", "demo", DemoLanguageModelProvider)
    registry.register("embedding", "demo", DemoEmbeddingProvider)
    registry.register("rerank", "demo", DemoRerankProvider)
    return registry


@activity.defn
async def execute_lecture_stage(stage_input: StageActivityInput) -> dict[str, Any]:
    pipeline = LecturePipeline(get_settings(), build_registry())
    lecture = stage_input.lecture
    job = LectureJob(
        lecture_id=lecture.lecture_id,
        source_path=Path(lecture.source_path),
        work_dir=Path(lecture.work_dir),
        language=lecture.language,
        vocabulary=lecture.vocabulary,
    )
    job.work_dir.mkdir(parents=True, exist_ok=True)
    result = await pipeline.execute_stage(job, stage_input.stage)
    return result.model_dump(mode="json")


@workflow.defn
class LectureProcessingWorkflow:
    @workflow.run
    async def run(self, lecture: LectureWorkflowInput) -> list[dict[str, Any]]:
        results: list[dict[str, Any]] = []
        for stage in LECTURE_STAGES:
            result = await workflow.execute_activity(
                execute_lecture_stage,
                StageActivityInput(lecture=lecture, stage=stage),
                start_to_close_timeout=timedelta(minutes=20),
                retry_policy=RetryPolicy(
                    initial_interval=timedelta(seconds=5),
                    maximum_interval=timedelta(minutes=2),
                    maximum_attempts=4,
                    non_retryable_error_types=["ValueError"],
                ),
            )
            results.append(result)
            if result.get("status") == "failed":
                break
        return results


async def run_worker() -> None:
    settings = get_settings()
    if not settings.temporal_address:
        raise RuntimeError("TEMPORAL_ADDRESS is required to run the Temporal worker")

    api_key = settings.temporal_api_key.strip() if settings.temporal_api_key else None
    use_tls = settings.temporal_tls if settings.temporal_tls is not None else bool(api_key)
    if not use_tls:
        api_key = None
    tls = TLSConfig() if use_tls else None
    client = await Client.connect(
        settings.temporal_address,
        namespace=settings.temporal_namespace,
        api_key=api_key,
        tls=tls,
    )
    worker = Worker(
        client,
        task_queue="lecture-processing",
        workflows=[LectureProcessingWorkflow],
        activities=[execute_lecture_stage],
    )
    await worker.run()


def main() -> None:
    asyncio.run(run_worker())
