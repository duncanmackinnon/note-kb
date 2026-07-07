from __future__ import annotations

import asyncio
import json
import shutil
from pathlib import Path
from typing import Annotated

import typer

from note_kb_worker.pipeline import LectureJob, LecturePipeline
from note_kb_worker.providers import build_registry
from note_kb_worker.settings import get_settings

app = typer.Typer(help="Lattice lecture processing worker.")


@app.command()
def process(
    source: Annotated[Path, typer.Argument(help="Audio or video file.")],
    lecture_id: Annotated[
        str,
        typer.Option(help="Lecture identifier."),
    ] = "local-demo",
    work_dir: Annotated[
        Path,
        typer.Option(help="Worker scratch directory."),
    ] = Path(".cache/local-demo"),
) -> None:
    """Run the lecture pipeline with configured providers."""
    work_dir.mkdir(parents=True, exist_ok=True)
    settings = get_settings()
    pipeline = LecturePipeline(settings, build_registry(settings))
    results = asyncio.run(
        pipeline.execute(
            LectureJob(
                lecture_id=lecture_id,
                source_path=source,
                work_dir=work_dir,
            )
        )
    )
    typer.echo(json.dumps([result.model_dump(mode="json") for result in results], indent=2))


@app.command()
def doctor() -> None:
    """Report the worker configuration without printing secrets."""
    settings = get_settings()
    typer.echo(
        json.dumps(
            {
                "app_env": settings.app_env,
                "demo_mode": settings.demo_mode,
                "speech_primary_provider": settings.speech_primary_provider,
                "llm_synthesis_provider": settings.llm_synthesis_provider,
                "embedding_provider": settings.embedding_provider,
                "database_configured": bool(settings.database_url),
                "temporal_configured": bool(settings.temporal_address),
                "soniox_configured": bool(settings.soniox_api_key),
                "openai_configured": bool(settings.openai_api_key),
                "voyage_configured": bool(settings.voyage_api_key),
                "huggingface_configured": bool(settings.huggingface_token),
                "ffmpeg_available": shutil.which("ffmpeg") is not None,
                "ffprobe_available": shutil.which("ffprobe") is not None,
            },
            indent=2,
        )
    )


@app.command("temporal-worker")
def temporal_worker() -> None:
    """Run the optional Temporal adapter used by managed deployments."""
    try:
        from note_kb_worker.temporal_worker import run_worker
    except ModuleNotFoundError as exc:
        raise typer.BadParameter(
            "Install the optional Temporal adapter with: uv sync --extra temporal"
        ) from exc
    asyncio.run(run_worker())


@app.command("queue-worker")
def queue_worker(
    once: Annotated[
        bool,
        typer.Option(
            "--once",
            help="Process at most one queued lecture and exit. Useful for local debugging.",
        ),
    ] = False,
) -> None:
    """Run the default private Supabase/Postgres queue worker."""
    from note_kb_worker.queue_worker import run_queue_worker, run_queue_worker_loop

    if once:
        processed = asyncio.run(run_queue_worker_loop(run_once=True))
        typer.echo("processed" if processed else "no queued messages")
        return
    asyncio.run(run_queue_worker())
