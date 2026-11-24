from __future__ import annotations

from note_kb_worker.providers.base import ProviderRegistry
from note_kb_worker.providers.demo import (
    DemoEmbeddingProvider,
    DemoLanguageModelProvider,
    DemoRerankProvider,
    DemoSpeechProvider,
)
from note_kb_worker.providers.gemini import GeminiLanguageModelProvider
from note_kb_worker.providers.openai import OpenAILanguageModelProvider
from note_kb_worker.providers.soniox import SonioxSpeechProvider
from note_kb_worker.providers.voyage import VoyageEmbeddingProvider, VoyageRerankProvider
from note_kb_worker.settings import Settings


def build_registry(settings: Settings) -> ProviderRegistry:
    registry = ProviderRegistry()
    registry.register("speech", "demo", DemoSpeechProvider)
    registry.register("language", "demo", DemoLanguageModelProvider)
    registry.register("embedding", "demo", DemoEmbeddingProvider)
    registry.register("rerank", "demo", DemoRerankProvider)

    if settings.soniox_api_key:
        registry.register(
            "speech",
            "soniox",
            lambda: SonioxSpeechProvider(
                settings.soniox_api_key or "",
                model=settings.soniox_model,
                base_url=settings.soniox_api_base_url,
            ),
        )
    if settings.google_generative_ai_api_key:
        registry.register(
            "language",
            "gemini",
            lambda: GeminiLanguageModelProvider(
                settings.google_generative_ai_api_key or "",
                model=settings.gemini_model,
                base_url=settings.gemini_api_base_url,
            ),
        )
    if settings.openai_api_key:
        registry.register(
            "language",
            "openai",
            lambda: OpenAILanguageModelProvider(
                settings.openai_api_key or "",
                model=settings.openai_model,
                base_url=settings.openai_api_base_url,
            ),
        )
    if settings.voyage_api_key:
        registry.register(
            "embedding",
            "voyage",
            lambda: VoyageEmbeddingProvider(
                settings.voyage_api_key or "",
                model=settings.voyage_embedding_model,
                base_url=settings.voyage_api_base_url,
            ),
        )
        registry.register(
            "rerank",
            "voyage",
            lambda: VoyageRerankProvider(
                settings.voyage_api_key or "",
                model=settings.voyage_rerank_model,
                base_url=settings.voyage_api_base_url,
            ),
        )
    return registry
