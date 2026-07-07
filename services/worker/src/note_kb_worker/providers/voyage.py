from __future__ import annotations

from collections.abc import Sequence
from contextlib import suppress
from typing import Any, cast

import httpx


class VoyageEmbeddingProvider:
    name = "voyage"
    dimensions = 1024

    def __init__(
        self,
        api_key: str,
        *,
        model: str = "voyage-4",
        base_url: str = "https://api.voyageai.com/v1",
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        if not api_key:
            raise ValueError("VOYAGE_API_KEY is required")
        self.api_key = api_key
        self.model = model
        self.base_url = base_url.rstrip("/")
        self.transport = transport

    async def embed(self, texts: Sequence[str]) -> list[list[float]]:
        if not texts:
            return []
        response = await self._post(
            "/embeddings",
            {
                "input": list(texts),
                "model": self.model,
                "input_type": "document",
                "output_dimension": self.dimensions,
            },
        )
        ordered = sorted(response["data"], key=lambda item: int(item["index"]))
        return [[float(value) for value in item["embedding"]] for item in ordered]

    async def _post(self, endpoint: str, payload: dict[str, Any]) -> dict[str, Any]:
        async with httpx.AsyncClient(
            headers={
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
            },
            timeout=120,
            transport=self.transport,
        ) as client:
            response = await client.post(f"{self.base_url}{endpoint}", json=payload)
            self._raise_for_status(response)
            parsed = response.json()
            if not isinstance(parsed, dict):
                raise RuntimeError("Voyage returned a non-object response")
            return cast(dict[str, Any], parsed)

    def _raise_for_status(self, response: httpx.Response) -> None:
        if not response.is_error:
            return
        message = response.reason_phrase
        with suppress(ValueError, AttributeError):
            detail = response.json().get("detail")
            if detail:
                message = str(detail)
        raise RuntimeError(
            f"Voyage API request failed ({response.status_code}): {message}"
        )


class VoyageRerankProvider:
    name = "voyage"

    def __init__(
        self,
        api_key: str,
        *,
        model: str = "rerank-2.5-lite",
        base_url: str = "https://api.voyageai.com/v1",
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        if not api_key:
            raise ValueError("VOYAGE_API_KEY is required")
        self.api_key = api_key
        self.model = model
        self.base_url = base_url.rstrip("/")
        self.transport = transport

    async def rerank(
        self,
        query: str,
        documents: Sequence[str],
    ) -> list[tuple[int, float]]:
        if not documents:
            return []
        async with httpx.AsyncClient(
            headers={
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
            },
            timeout=120,
            transport=self.transport,
        ) as client:
            response = await client.post(
                f"{self.base_url}/rerank",
                json={
                    "query": query,
                    "documents": list(documents),
                    "model": self.model,
                    "top_k": len(documents),
                },
            )
            self._raise_for_status(response)
            data = response.json()
        return [
            (int(item["index"]), float(item["relevance_score"]))
            for item in data["data"]
        ]

    def _raise_for_status(self, response: httpx.Response) -> None:
        if not response.is_error:
            return
        message = response.reason_phrase
        with suppress(ValueError, AttributeError):
            detail = response.json().get("detail")
            if detail:
                message = str(detail)
        raise RuntimeError(
            f"Voyage API request failed ({response.status_code}): {message}"
        )
