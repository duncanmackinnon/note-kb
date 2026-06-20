from __future__ import annotations

import tempfile
from pathlib import Path
from typing import Any

import modal

app = modal.App("lattice-media")

media_image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg")
    .uv_pip_install("httpx>=0.28.1", "orjson>=3.10.18")
    .add_local_python_source("note_kb_worker")
)

worker_secrets = modal.Secret.from_name("lattice-worker-secrets")


@app.function(
    image=media_image,
    secrets=[worker_secrets],
    cpu=2,
    memory=4096,
    timeout=1800,
)
def normalize_media_from_signed_urls(
    source_download_url: str,
    destination_upload_url: str,
) -> dict[str, Any]:
    """Normalize media entirely in cloud compute using short-lived signed URLs."""
    import httpx

    from note_kb_worker.media import inspect_media, normalize_audio

    with tempfile.TemporaryDirectory(prefix="lattice-media-") as temporary_directory:
        work_dir = Path(temporary_directory)
        source = work_dir / "source"
        destination = work_dir / "normalized.wav"

        with httpx.stream("GET", source_download_url, timeout=300) as response:
            response.raise_for_status()
            with source.open("wb") as output:
                for chunk in response.iter_bytes():
                    output.write(chunk)

        source_metadata = inspect_media(source)
        normalize_audio(source, destination)

        with destination.open("rb") as normalized:
            upload = httpx.put(
                destination_upload_url,
                content=normalized,
                headers={"content-type": "audio/wav"},
                timeout=300,
            )
            upload.raise_for_status()

        return {
            "source_metadata": source_metadata,
            "normalized_bytes": destination.stat().st_size,
            "sample_rate_hz": 16000,
            "channels": 1,
        }


@app.function(image=media_image, cpu=1, memory=512, timeout=60)
def cloud_runtime_probe() -> dict[str, object]:
    """Deployment smoke test; it does not require local media or GPU hardware."""
    import shutil

    return {
        "ffmpeg_available": shutil.which("ffmpeg") is not None,
        "ffprobe_available": shutil.which("ffprobe") is not None,
        "execution": "cloud",
        "gpu_required": False,
    }
