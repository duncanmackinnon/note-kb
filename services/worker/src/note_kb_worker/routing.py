from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class BenchmarkModel:
    provider: str
    model: str
    quality_score: float
    blended_cost_per_million: float
    capabilities: frozenset[str]

    @property
    def score_per_dollar(self) -> float:
        if self.blended_cost_per_million <= 0:
            return float("inf")
        return self.quality_score / self.blended_cost_per_million


def choose_model(
    models: list[BenchmarkModel],
    *,
    required_capabilities: set[str],
    minimum_quality: float,
) -> BenchmarkModel:
    eligible = [
        model
        for model in models
        if model.quality_score >= minimum_quality
        and required_capabilities.issubset(model.capabilities)
    ]
    if not eligible:
        raise ValueError(
            "No benchmarked model satisfies the required capability and quality threshold"
        )
    return max(
        eligible,
        key=lambda model: (model.score_per_dollar, model.quality_score),
    )
