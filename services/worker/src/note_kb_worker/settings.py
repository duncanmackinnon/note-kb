from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: Literal["development", "test", "staging", "production"] = "development"
    demo_mode: bool = True
    database_url: str | None = None

    temporal_address: str | None = None
    temporal_namespace: str = "default"
    temporal_api_key: str | None = None
    temporal_tls: bool | None = None

    speech_primary_provider: str = "demo"
    speech_escalation_provider: str = "demo"
    llm_economy_provider: str = "demo"
    llm_synthesis_provider: str = "demo"
    llm_adjudication_provider: str = "demo"
    embedding_provider: str = "demo"
    rerank_provider: str = "demo"

    raw_audio_retention_hours: int = Field(default=24, ge=1)
    failed_audio_retention_hours: int = Field(default=72, ge=1)
    derived_audio_retention_hours: int = Field(default=168, ge=1)

    soniox_api_key: str | None = None
    elevenlabs_api_key: str | None = None
    mistral_api_key: str | None = None
    huggingface_token: str | None = None
    google_generative_ai_api_key: str | None = None
    anthropic_api_key: str | None = None
    openai_api_key: str | None = None
    cohere_api_key: str | None = None
    voyage_api_key: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()
