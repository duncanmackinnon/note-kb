from __future__ import annotations

import asyncio
from collections.abc import Sequence
from contextlib import suppress
from pathlib import Path
from typing import Any

import httpx

from note_kb_worker.domain import SpeechResult, SpeechSegment, SpeechWord


class SonioxSpeechProvider:
    name = "soniox"

    def __init__(
        self,
        api_key: str,
        *,
        model: str = "stt-async-v5",
        base_url: str = "https://api.soniox.com",
        poll_interval_seconds: float = 1.0,
        timeout_seconds: float = 1800,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        if not api_key:
            raise ValueError("SONIOX_API_KEY is required")
        self.api_key = api_key
        self.model = model
        self.base_url = base_url.rstrip("/")
        self.poll_interval_seconds = poll_interval_seconds
        self.timeout_seconds = timeout_seconds
        self.transport = transport

    async def transcribe(
        self,
        audio_path: Path,
        *,
        language: str | None,
        vocabulary: Sequence[str],
        diarize: bool,
    ) -> SpeechResult:
        if not audio_path.is_file():
            raise FileNotFoundError(audio_path)

        headers = {"Authorization": f"Bearer {self.api_key}"}
        timeout = httpx.Timeout(self.timeout_seconds)
        async with httpx.AsyncClient(
            headers=headers,
            timeout=timeout,
            transport=self.transport,
        ) as client:
            file_id: str | None = None
            transcription_id: str | None = None
            try:
                with audio_path.open("rb") as audio_file:
                    upload = await client.post(
                        f"{self.base_url}/v1/files",
                        files={"file": (audio_path.name, audio_file)},
                    )
                self._raise_for_status(upload)
                file_id = str(upload.json()["id"])

                config: dict[str, Any] = {
                    "model": self.model,
                    "file_id": file_id,
                    "enable_language_identification": True,
                    "enable_speaker_diarization": diarize,
                }
                if language:
                    config["language_hints"] = [language]
                if vocabulary:
                    config["context"] = {"terms": list(vocabulary)}

                created = await client.post(
                    f"{self.base_url}/v1/transcriptions",
                    json=config,
                )
                self._raise_for_status(created)
                transcription_id = str(created.json()["id"])

                await self._wait_until_completed(client, transcription_id)
                response = await client.get(
                    f"{self.base_url}/v1/transcriptions/{transcription_id}/transcript"
                )
                self._raise_for_status(response)
                return self._to_speech_result(response.json(), language)
            finally:
                if transcription_id:
                    await self._delete_quietly(
                        client,
                        f"{self.base_url}/v1/transcriptions/{transcription_id}",
                    )
                if file_id:
                    await self._delete_quietly(
                        client,
                        f"{self.base_url}/v1/files/{file_id}",
                    )

    async def _wait_until_completed(
        self,
        client: httpx.AsyncClient,
        transcription_id: str,
    ) -> None:
        while True:
            response = await client.get(
                f"{self.base_url}/v1/transcriptions/{transcription_id}"
            )
            self._raise_for_status(response)
            data = response.json()
            status = data.get("status")
            if status == "completed":
                return
            if status == "error":
                message = data.get("error_message") or "Unknown Soniox transcription error"
                raise RuntimeError(message)
            await asyncio.sleep(self.poll_interval_seconds)

    def _raise_for_status(self, response: httpx.Response) -> None:
        if not response.is_error:
            return
        message = response.reason_phrase
        with suppress(ValueError, AttributeError):
            data = response.json()
            if data.get("error_message"):
                message = str(data["error_message"])
            elif data.get("message"):
                message = str(data["message"])
        raise RuntimeError(
            f"Soniox API request failed ({response.status_code}): {message}"
        )

    async def _delete_quietly(self, client: httpx.AsyncClient, url: str) -> None:
        with suppress(httpx.HTTPError):
            await client.delete(url)

    def _to_speech_result(
        self,
        response: dict[str, Any],
        requested_language: str | None,
    ) -> SpeechResult:
        raw_tokens = [
            token
            for token in response.get("tokens", [])
            if token.get("translation_status") != "translation"
        ]
        words = [self._to_word(token) for token in raw_tokens]
        valid_words = [word for word in words if word is not None]
        segments = self._group_segments(valid_words)
        duration_ms = max(
            [word.end_ms for word in valid_words]
            + [int(response.get("audio_duration_ms") or 0), 1]
        )
        language = requested_language or self._dominant_language(raw_tokens) or "und"
        return SpeechResult(
            provider=self.name,
            model=self.model,
            language=language,
            duration_ms=duration_ms,
            segments=segments,
        )

    def _to_word(self, token: dict[str, Any]) -> SpeechWord | None:
        text = str(token.get("text") or "")
        start_ms = int(token.get("start_ms") or 0)
        end_ms = int(token.get("end_ms") or start_ms)
        if not text or end_ms <= start_ms:
            return None
        confidence_value = token.get("confidence")
        confidence = float(confidence_value) if confidence_value is not None else None
        speaker = token.get("speaker")
        return SpeechWord(
            text=text,
            start_ms=start_ms,
            end_ms=end_ms,
            confidence=confidence,
            speaker_key=str(speaker) if speaker is not None else None,
        )

    def _group_segments(self, words: list[SpeechWord]) -> list[SpeechSegment]:
        if not words:
            raise RuntimeError("Soniox returned no timed transcript tokens")

        groups: list[list[SpeechWord]] = []
        current: list[SpeechWord] = []
        for word in words:
            speaker_changed = bool(
                current and word.speaker_key != current[-1].speaker_key
            )
            long_pause = bool(current and word.start_ms - current[-1].end_ms > 1500)
            if speaker_changed or long_pause:
                groups.append(current)
                current = []
            current.append(word)
        if current:
            groups.append(current)

        segments: list[SpeechSegment] = []
        for index, group in enumerate(groups):
            confidence_values = [
                word.confidence for word in group if word.confidence is not None
            ]
            confidence = (
                sum(confidence_values) / len(confidence_values)
                if confidence_values
                else None
            )
            segments.append(
                SpeechSegment(
                    external_id=f"soniox-{index}",
                    speaker_key=group[0].speaker_key,
                    start_ms=group[0].start_ms,
                    end_ms=group[-1].end_ms,
                    text="".join(word.text for word in group).strip(),
                    confidence=confidence,
                    words=group,
                    provider_metadata={"token_count": len(group)},
                )
            )
        return segments

    def _dominant_language(self, tokens: list[dict[str, Any]]) -> str | None:
        counts: dict[str, int] = {}
        for token in tokens:
            language = token.get("language")
            if language:
                key = str(language)
                counts[key] = counts.get(key, 0) + 1
        return max(counts, key=lambda key: counts[key]) if counts else None
