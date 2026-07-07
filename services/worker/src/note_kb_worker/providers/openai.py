from __future__ import annotations

import json
import re
from contextlib import suppress
from typing import Any, TypeVar

import httpx
from pydantic import BaseModel

StructuredOutput = TypeVar("StructuredOutput", bound=BaseModel)


class OpenAILanguageModelProvider:
    name = "openai"

    def __init__(
        self,
        api_key: str,
        *,
        model: str = "gpt-5.4-mini",
        base_url: str = "https://api.openai.com/v1",
        timeout_seconds: float = 300,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        if not api_key:
            raise ValueError("OPENAI_API_KEY is required")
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
        schema_name = re.sub(r"[^a-zA-Z0-9_-]", "_", output_model.__name__)[:64]
        payload = {
            "model": self.model,
            "store": False,
            "instructions": instructions,
            "input": json.dumps({"task": task, "context": context}, ensure_ascii=False),
            "text": {
                "format": {
                    "type": "json_schema",
                    "name": schema_name,
                    "schema": output_model.model_json_schema(),
                    "strict": False,
                }
            },
        }
        async with httpx.AsyncClient(
            headers={
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
            },
            timeout=self.timeout_seconds,
            transport=self.transport,
        ) as client:
            response = await client.post(f"{self.base_url}/responses", json=payload)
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
            f"OpenAI API request failed ({response.status_code}): {message}"
        )

    def _extract_output_text(self, response: dict[str, Any]) -> str:
        direct = response.get("output_text")
        if isinstance(direct, str):
            return direct
        for item in response.get("output", []):
            for content in item.get("content", []):
                if content.get("type") == "output_text" and isinstance(
                    content.get("text"), str
                ):
                    return str(content["text"])
                if content.get("type") == "refusal":
                    raise RuntimeError(str(content.get("refusal") or "OpenAI refusal"))
        raise RuntimeError("OpenAI response did not contain structured output text")
