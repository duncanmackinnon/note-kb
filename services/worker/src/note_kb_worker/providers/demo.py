from __future__ import annotations

import hashlib
import math
from collections.abc import Sequence
from pathlib import Path
from typing import Any, TypeVar

from pydantic import BaseModel

from note_kb_worker.domain import SpeechResult, SpeechSegment, SpeechWord

StructuredOutput = TypeVar("StructuredOutput", bound=BaseModel)


class DemoSpeechProvider:
    name = "demo"

    async def transcribe(
        self,
        audio_path: Path,
        *,
        language: str | None,
        vocabulary: Sequence[str],
        diarize: bool,
    ) -> SpeechResult:
        del audio_path, vocabulary, diarize
        text = (
            "The gradient points in the direction of steepest increase, "
            "so the negative gradient gives a local descent direction."
        )
        words = []
        cursor = 0
        for token in text.split():
            words.append(
                SpeechWord(
                    text=token,
                    start_ms=cursor,
                    end_ms=cursor + 420,
                    confidence=0.98,
                    speaker_key="SPEAKER_00",
                )
            )
            cursor += 450
        return SpeechResult(
            provider=self.name,
            model="deterministic-demo-v1",
            language=language or "en",
            duration_ms=max(cursor, 1),
            segments=[
                SpeechSegment(
                    external_id="demo-segment-1",
                    speaker_key="SPEAKER_00",
                    start_ms=0,
                    end_ms=max(cursor, 1),
                    text=text,
                    confidence=0.98,
                    words=words,
                )
            ],
        )


class DemoLanguageModelProvider:
    name = "demo"

    async def generate_structured(
        self,
        *,
        task: str,
        instructions: str,
        context: dict[str, Any],
        output_model: type[StructuredOutput],
    ) -> StructuredOutput:
        del task, instructions
        return output_model.model_validate(context)


class DemoEmbeddingProvider:
    name = "demo"
    dimensions = 1024

    async def embed(self, texts: Sequence[str]) -> list[list[float]]:
        return [self._embed_one(text) for text in texts]

    def _embed_one(self, text: str) -> list[float]:
        digest = hashlib.sha256(text.encode("utf-8")).digest()
        values = [
            ((digest[index % len(digest)] / 255) * 2) - 1
            for index in range(self.dimensions)
        ]
        magnitude = math.sqrt(sum(value * value for value in values))
        return [value / magnitude for value in values]


class DemoRerankProvider:
    name = "demo"

    async def rerank(self, query: str, documents: Sequence[str]) -> list[tuple[int, float]]:
        query_tokens = set(query.lower().split())
        scored = []
        for index, document in enumerate(documents):
            document_tokens = set(document.lower().split())
            overlap = len(query_tokens & document_tokens)
            denominator = max(len(query_tokens | document_tokens), 1)
            scored.append((index, overlap / denominator))
        return sorted(scored, key=lambda item: item[1], reverse=True)
