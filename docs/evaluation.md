# Evaluation and release gates

The system cannot be evaluated with generic summary quality alone. Fixtures must
include clean lectures, accented speech, technical vocabulary, student
questions, side conversations, overlapping speech, slides, board work, code,
equations, and intentionally unrecoverable gaps.

## Fixture layout

```text
evals/
  audio/
    manifest.jsonl
    sources/
    references/
  reconstruction/
  retrieval/
  notes/
  exercises/
```

Do not commit copyrighted or personally identifying lecture material. Store
private fixtures in encrypted evaluation storage and commit only manifests and
synthetic/public fixtures.

## Metrics

| Area | Primary metrics | Release gate |
|---|---|---|
| Speech | WER, terminology WER, timestamp error | correction improves fixture baseline |
| Speakers | DER, professor precision, professor loss | >98% precision, <1% loss |
| Suppression | side-conversation precision/recall | >95% precision |
| Recovery | word accuracy by recovery class, false recovery rate | no unsupported verbatim recovery |
| Retrieval | recall@10, MRR, citation support | >90% recall@10, >95% supported citations |
| Notes | objective coverage, evidence coverage, render defects | every important block cited |
| Exercises | solution correctness, validator mutation score | injected errors detected |
| Operations | p50/p95 latency, cost, cleanup lag | <15 min p95, <$1.50 standard |

## Reconstruction confusion matrix

Every overlap fixture has an expected maximum evidence class:

- `RECOVERED_AUDIO`: waveform supports the words.
- `CORRECTED_ASR`: acoustic candidates support the correction.
- `SEMANTIC_RECONSTRUCTION`: context supports meaning only.
- `UNRECOVERABLE`: evidence is insufficient.

Treat overclaiming as more severe than under-recovery. A semantically plausible
sentence classified as recovered speech is a release-blocking error.

## Cost routing

Store measured rows containing:

- Provider and model version.
- Fixture cohort.
- Quality score and metric definition.
- Input/output/audio units.
- Total price.
- p50/p95 latency.
- Feature compatibility.
- Failure rate.

The router chooses the least expensive candidate meeting a task-specific quality
floor. Escalation is triggered by measurable uncertainty, not brand preference.

## Regression protocol

1. Freeze provider/model versions for the run.
2. Execute all deterministic stages once.
3. Run stochastic stages at least three times.
4. Compare quality, latency, and cost to the release baseline.
5. Inspect every reconstruction-class promotion.
6. Render all note themes and exports.
7. Publish the evaluation artifact with hashes and configuration.
