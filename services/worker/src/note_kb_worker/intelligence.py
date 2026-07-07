from __future__ import annotations

from collections.abc import Iterable

from note_kb_worker.domain import (
    EvidenceReference,
    ProfessorInference,
    ReconstructionCandidate,
    ReconstructionKind,
    ReconstructionResult,
    SpeakerFeatures,
    SpeakerRole,
    TurnKind,
)

PROFESSOR_WEIGHTS = {
    "speaking_share": 0.30,
    "average_turn_duration_score": 0.15,
    "temporal_coverage": 0.15,
    "instructional_language": 0.15,
    "response_to_question_pattern": 0.10,
    "course_terminology_density": 0.10,
    "historical_voice_similarity": 0.05,
}


def infer_professor(features: Iterable[SpeakerFeatures]) -> ProfessorInference | None:
    scored: list[tuple[SpeakerFeatures, float, dict[str, float]]] = []
    for speaker in features:
        components = {
            name: getattr(speaker, name) * weight
            for name, weight in PROFESSOR_WEIGHTS.items()
        }
        scored.append((speaker, sum(components.values()), components))

    scored.sort(key=lambda item: item[1], reverse=True)
    if not scored:
        return None

    winner, score, components = scored[0]
    second_score = scored[1][1] if len(scored) > 1 else 0.0
    margin = score - second_score
    accepted = score >= 0.80 and margin >= 0.15
    return ProfessorInference(
        speaker_id=winner.speaker_id,
        role=SpeakerRole.PROFESSOR if accepted else SpeakerRole.LIKELY_PROFESSOR,
        score=score,
        accepted=accepted,
        margin=margin,
        components=components,
    )


def focused_turn_is_visible(kind: TurnKind) -> bool:
    return kind not in {TurnKind.SIDE_CONVERSATION, TurnKind.NOISE}


def adjudicate_reconstruction(
    candidates: list[ReconstructionCandidate],
    evidence: list[EvidenceReference],
    *,
    recovered_audio_threshold: float = 0.86,
    correction_threshold: float = 0.78,
    meaning_threshold: float = 0.62,
) -> ReconstructionResult:
    ranked = sorted(candidates, key=lambda candidate: candidate.combined_score, reverse=True)
    if not ranked:
        return ReconstructionResult(
            kind=ReconstructionKind.UNRECOVERABLE,
            best_interpretation=None,
            interpretation_level="unknown",
            alternatives=[],
            confidence=0,
            evidence=evidence,
        )

    best = ranked[0]
    alternatives = [candidate.text for candidate in ranked[1:4]]
    score = best.combined_score

    if best.source == "separated_stem" and score >= recovered_audio_threshold:
        return ReconstructionResult(
            kind=ReconstructionKind.RECOVERED_AUDIO,
            best_interpretation=best.text,
            interpretation_level="wording",
            alternatives=alternatives,
            confidence=score,
            evidence=evidence,
        )
    if best.source != "context" and score >= correction_threshold:
        return ReconstructionResult(
            kind=ReconstructionKind.CORRECTED_ASR,
            best_interpretation=best.text,
            interpretation_level="wording",
            alternatives=alternatives,
            confidence=score,
            evidence=evidence,
        )
    if best.language_confidence >= meaning_threshold:
        return ReconstructionResult(
            kind=ReconstructionKind.SEMANTIC_RECONSTRUCTION,
            best_interpretation=best.text,
            interpretation_level="meaning",
            alternatives=alternatives,
            confidence=best.language_confidence,
            evidence=evidence,
        )
    return ReconstructionResult(
        kind=ReconstructionKind.UNRECOVERABLE,
        best_interpretation=None,
        interpretation_level="unknown",
        alternatives=alternatives,
        confidence=score,
        evidence=evidence,
    )
