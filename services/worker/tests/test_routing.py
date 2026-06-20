import pytest

from note_kb_worker.routing import BenchmarkModel, choose_model


def test_choose_model_prefers_score_per_dollar_above_threshold() -> None:
    selected = choose_model(
        [
            BenchmarkModel(
                provider="economy",
                model="small",
                quality_score=40,
                blended_cost_per_million=0.5,
                capabilities=frozenset({"structured_output"}),
            ),
            BenchmarkModel(
                provider="frontier",
                model="large",
                quality_score=56,
                blended_cost_per_million=9,
                capabilities=frozenset({"structured_output"}),
            ),
        ],
        required_capabilities={"structured_output"},
        minimum_quality=38,
    )
    assert selected.model == "small"


def test_choose_model_rejects_missing_capability() -> None:
    with pytest.raises(ValueError):
        choose_model(
            [
                BenchmarkModel(
                    provider="economy",
                    model="small",
                    quality_score=40,
                    blended_cost_per_million=0.5,
                    capabilities=frozenset(),
                )
            ],
            required_capabilities={"audio"},
            minimum_quality=20,
        )
