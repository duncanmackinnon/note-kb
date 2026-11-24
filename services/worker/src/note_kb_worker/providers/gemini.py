from __future__ import annotations

import json
from contextlib import suppress
from typing import Any, TypeVar

import httpx
from pydantic import BaseModel

StructuredOutput = TypeVar("StructuredOutput", bound=BaseModel)


class GeminiLanguageModelProvider:
    name = "gemini"

    def __init__(
        self,
        api_key: str,
        *,
        model: str = "gemini-2.5-flash",
        base_url: str = "https://generativelanguage.googleapis.com/v1beta",
        timeout_seconds: float = 300,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        if not api_key:
            raise ValueError("GOOGLE_GENERATIVE_AI_API_KEY is required")
        self.api_key = api_key
        self.model = model
        self.base_url = base_url.rstrip("/")
        self.timeout_seconds = timeout_seconds
        self.transport = transport

    async def generate_structured(
        self,
        *,
        task: str,
        instructions: str,
        context: dict[str, Any],
        output_model: type[StructuredOutput],
    ) -> StructuredOutput:
        payload = {
            "systemInstruction": {
                "parts": [{"text": instructions}],
            },
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {
                            "text": json.dumps(
                                {"task": task, "context": context},
                                ensure_ascii=False,
                            )
                        }
                    ],
                }
            ],
            "generationConfig": {
                "responseMimeType": "application/json",
                "responseJsonSchema": output_model.model_json_schema(),
            },
        }
        async with httpx.AsyncClient(
            headers={
                "x-goog-api-key": self.api_key,
                "Content-Type": "application/json",
            },
            timeout=self.timeout_seconds,
            transport=self.transport,
        ) as client:
            response = await client.post(
                f"{self.base_url}/models/{self.model}:generateContent",
                json=payload,
            )
            self._raise_for_status(response)
        return output_model.model_validate_json(self._extract_output_text(response.json()))

    def _raise_for_status(self, response: httpx.Response) -> None:
        if not response.is_error:
            return
        message = response.reason_phrase
        with suppress(ValueError, AttributeError):
            error = response.json().get("error", {})
            if isinstance(error, dict) and error.get("message"):
                message = str(error["message"])
        raise RuntimeError(
            f"Gemini API request failed ({response.status_code}): {message}"
        )

    def _extract_output_text(self, response: dict[str, Any]) -> str:
        for candidate in response.get("candidates", []):
            content = candidate.get("content", {})
            for part in content.get("parts", []):
                text = part.get("text")
                if isinstance(text, str) and text.strip():
                    return text
        raise RuntimeError("Gemini response did not contain structured JSON text")
