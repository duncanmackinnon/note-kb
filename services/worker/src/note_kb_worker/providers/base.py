from __future__ import annotations

from collections.abc import Awaitable, Callable, Sequence
from pathlib import Path
from typing import Any, Protocol, TypeVar

from pydantic import BaseModel

from note_kb_worker.domain import SpeechResult

StructuredOutput = TypeVar("StructuredOutput", bound=BaseModel)


class SpeechProvider(Protocol):
    name: str

    async def transcribe(
        self,
        audio_path: Path,
        *,
        language: str | None,
        vocabulary: Sequence[str],
        diarize: bool,
    ) -> SpeechResult: ...


class LanguageModelProvider(Protocol):
    name: str

    async def generate_structured(
        self,
        *,
        task: str,
        instructions: str,
        context: dict[str, Any],
        output_model: type[StructuredOutput],
    ) -> StructuredOutput: ...


class EmbeddingProvider(Protocol):
    name: str
    dimensions: int

    async def embed(self, texts: Sequence[str]) -> list[list[float]]: ...


class RerankProvider(Protocol):
    name: str

    async def rerank(self, query: str, documents: Sequence[str]) -> list[tuple[int, float]]: ...


ProviderFactory = Callable[[], Any]


class ProviderRegistry:
    def __init__(self) -> None:
        self._factories: dict[tuple[str, str], ProviderFactory] = {}

    def register(self, capability: str, name: str, factory: ProviderFactory) -> None:
        self._factories[(capability, name)] = factory

    def create(self, capability: str, name: str) -> Any:
        try:
            return self._factories[(capability, name)]()
        except KeyError as exc:
            available = sorted(
                provider_name
                for (provider_capability, provider_name) in self._factories
                if provider_capability == capability
            )
            raise ValueError(
                f"Provider {name!r} is not registered for {capability}. Available: {available}"
            ) from exc


AsyncActivity = Callable[..., Awaitable[Any]]
