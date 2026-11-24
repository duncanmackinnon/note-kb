from __future__ import annotations

import json
from pathlib import Path

import httpx
import pytest
from pydantic import BaseModel

from note_kb_worker.providers.demo import DemoEmbeddingProvider
from note_kb_worker.providers.gemini import GeminiLanguageModelProvider
from note_kb_worker.providers.openai import OpenAILanguageModelProvider
from note_kb_worker.providers.soniox import SonioxSpeechProvider
from note_kb_worker.providers.voyage import (
    VoyageEmbeddingProvider,
    VoyageRerankProvider,
)


class GeneratedAnswer(BaseModel):
    title: str
    points: list[str]


@pytest.mark.asyncio
async def test_soniox_transcription_includes_speaker_segments(tmp_path: Path) -> None:
    audio_path = tmp_path / "lecture.wav"
    audio_path.write_bytes(b"audio")
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.method == "POST" and request.url.path == "/v1/files":
            return httpx.Response(200, json={"id": "file-1"})
        if request.method == "POST" and request.url.path == "/v1/transcriptions":
            body = json.loads(request.content)
            assert body["model"] == "stt-async-v5"
            assert body["enable_speaker_diarization"] is True
            assert body["language_hints"] == ["en"]
            assert body["context"] == {"terms": ["gradient"]}
            return httpx.Response(200, json={"id": "transcription-1"})
        if (
            request.method == "GET"
            and request.url.path == "/v1/transcriptions/transcription-1"
        ):
            return httpx.Response(200, json={"status": "completed"})
        if request.method == "GET" and request.url.path.endswith("/transcript"):
            return httpx.Response(
                200,
                json={
                    "audio_duration_ms": 2500,
                    "tokens": [
                        {
                            "text": "Hello ",
                            "start_ms": 0,
                            "end_ms": 500,
                            "confidence": 0.99,
                            "speaker": "1",
                            "language": "en",
                        },
                        {
                            "text": "class.",
                            "start_ms": 500,
                            "end_ms": 1000,
                            "confidence": 0.98,
                            "speaker": "1",
                            "language": "en",
                        },
                        {
                            "text": "Question?",
                            "start_ms": 1300,
                            "end_ms": 1800,
                            "confidence": 0.91,
                            "speaker": "2",
                            "language": "en",
                        },
                    ],
                },
            )
        if request.method == "DELETE":
            return httpx.Response(204)
        raise AssertionError(f"Unexpected request: {request.method} {request.url}")

    provider = SonioxSpeechProvider(
        "test-key",
        base_url="https://soniox.test",
        poll_interval_seconds=0,
        transport=httpx.MockTransport(handler),
    )
    result = await provider.transcribe(
        audio_path,
        language="en",
        vocabulary=["gradient"],
        diarize=True,
    )

    assert result.provider == "soniox"
    assert result.language == "en"
    assert result.duration_ms == 2500
    assert [segment.speaker_key for segment in result.segments] == ["1", "2"]
    assert [segment.text for segment in result.segments] == ["Hello class.", "Question?"]
    assert len([request for request in requests if request.method == "DELETE"]) == 2


@pytest.mark.asyncio
async def test_openai_provider_requests_structured_output() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        assert request.url.path == "/v1/responses"
        assert body["text"]["format"]["type"] == "json_schema"
        assert body["text"]["format"]["name"] == "GeneratedAnswer"
        return httpx.Response(
            200,
            json={
                "output": [
                    {
                        "content": [
                            {
                                "type": "output_text",
                                "text": '{"title":"Gradient descent","points":["Move downhill"]}',
                            }
                        ]
                    }
                ]
            },
        )

    provider = OpenAILanguageModelProvider(
        "test-key",
        base_url="https://openai.test/v1",
        transport=httpx.MockTransport(handler),
    )
    answer = await provider.generate_structured(
        task="notes",
        instructions="Generate concise notes.",
        context={"transcript": "The negative gradient points downhill."},
        output_model=GeneratedAnswer,
    )

    assert answer.title == "Gradient descent"
    assert answer.points == ["Move downhill"]


@pytest.mark.asyncio
async def test_gemini_provider_requests_structured_output() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        assert request.url.path == "/v1beta/models/gemini-2.5-flash:generateContent"
        assert request.headers["x-goog-api-key"] == "gemini-test-key"
        assert body["generationConfig"]["responseMimeType"] == "application/json"
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {
                                    "text": '{"title":"Smoothness","points":["Step below 2/L"]}',
                                }
                            ]
                        }
                    }
                ]
            },
        )

    provider = GeminiLanguageModelProvider(
        "gemini-test-key",
        base_url="https://gemini.test/v1beta",
        transport=httpx.MockTransport(handler),
    )
    answer = await provider.generate_structured(
        task="notes",
        instructions="Generate grounded notes.",
        context={"transcript": "Keep step size below 2/L."},
        output_model=GeneratedAnswer,
    )

    assert answer.title == "Smoothness"
    assert answer.points == ["Step below 2/L"]


@pytest.mark.asyncio
async def test_demo_embedding_provider_uses_1024_dimensions() -> None:
    provider = DemoEmbeddingProvider()
    assert provider.dimensions == 1024
    vectors = await provider.embed(["gradient descent"])
    assert len(vectors) == 1
    assert len(vectors[0]) == 1024


@pytest.mark.asyncio
async def test_voyage_embedding_and_rerank_providers() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        if request.url.path == "/v1/embeddings":
            assert body["output_dimension"] == 1024
            return httpx.Response(
                200,
                json={
                    "data": [
                        {"index": 1, "embedding": [0.3, 0.4]},
                        {"index": 0, "embedding": [0.1, 0.2]},
                    ]
                },
            )
        if request.url.path == "/v1/rerank":
            assert body["top_k"] == 2
            return httpx.Response(
                200,
                json={
                    "data": [
                        {"index": 1, "relevance_score": 0.9},
                        {"index": 0, "relevance_score": 0.2},
                    ]
                },
            )
        raise AssertionError(f"Unexpected request: {request.method} {request.url}")

    transport = httpx.MockTransport(handler)
    embedding_provider = VoyageEmbeddingProvider(
        "test-key",
        base_url="https://voyage.test/v1",
        transport=transport,
    )
    rerank_provider = VoyageRerankProvider(
        "test-key",
        base_url="https://voyage.test/v1",
        transport=transport,
    )

    embeddings = await embedding_provider.embed(["first", "second"])
    ranking = await rerank_provider.rerank("query", ["first", "second"])

    assert embeddings == [[0.1, 0.2], [0.3, 0.4]]
    assert ranking == [(1, 0.9), (0, 0.2)]
