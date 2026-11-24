from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path
from typing import Any


class MediaToolUnavailable(RuntimeError):
    pass


def require_binary(name: str) -> str:
    binary = shutil.which(name)
    if binary is None:
        raise MediaToolUnavailable(
            f"{name} is required. Install FFmpeg and ensure {name} is on PATH."
        )
    return binary


def inspect_media(path: Path) -> dict[str, Any]:
    ffprobe = require_binary("ffprobe")
    process = subprocess.run(
        [
            ffprobe,
            "-v",
            "error",
            "-show_format",
            "-show_streams",
            "-of",
            "json",
            str(path),
        ],
        stdin=subprocess.DEVNULL,
        check=True,
        capture_output=True,
        text=True,
    )
    parsed: object = json.loads(process.stdout)
    if not isinstance(parsed, dict):
        raise ValueError("ffprobe returned a non-object JSON payload")
    return {str(key): value for key, value in parsed.items()}


def normalize_audio(source: Path, destination: Path) -> None:
    ffmpeg = require_binary("ffmpeg")
    destination.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            ffmpeg,
            "-nostdin",
            "-y",
            "-i",
            str(source),
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-af",
            "highpass=f=70,loudnorm=I=-20:LRA=11:TP=-2",
            "-c:a",
            "pcm_s16le",
            str(destination),
        ],
        stdin=subprocess.DEVNULL,
        check=True,
        capture_output=True,
        text=True,
    )


def cut_clip(
    source: Path,
    destination: Path,
    *,
    start_ms: int,
    end_ms: int,
    padding_ms: int = 1500,
) -> None:
    if end_ms <= start_ms:
        raise ValueError("end_ms must be greater than start_ms")
    ffmpeg = require_binary("ffmpeg")
    destination.parent.mkdir(parents=True, exist_ok=True)
    padded_start = max(0, start_ms - padding_ms) / 1000
    padded_end = (end_ms + padding_ms) / 1000
    subprocess.run(
        [
            ffmpeg,
            "-nostdin",
            "-y",
            "-ss",
            f"{padded_start:.3f}",
            "-to",
            f"{padded_end:.3f}",
            "-i",
            str(source),
            "-c:a",
            "libopus",
            "-b:a",
            "48k",
            str(destination),
        ],
        stdin=subprocess.DEVNULL,
        check=True,
        capture_output=True,
        text=True,
    )
