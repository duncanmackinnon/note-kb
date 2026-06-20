from note_kb_worker.domain import (
    EvidenceReference,
    ReconstructionCandidate,
    ReconstructionKind,
    SpeakerFeatures,
)
from note_kb_worker.intelligence import adjudicate_reconstruction, infer_professor


def test_infer_professor_accepts_dominant_speaker() -> None:
    result = infer_professor(
        [
            SpeakerFeatures(
                speaker_id="professor",
                speaking_share=0.92,
                average_turn_duration_score=0.91,
                temporal_coverage=0.96,
                instructional_language=0.94,
                response_to_question_pattern=0.90,
                course_terminology_density=0.91,
                historical_voice_similarity=0.80,
            ),
            SpeakerFeatures(
                speaker_id="student",
                speaking_share=0.08,
                average_turn_duration_score=0.12,
                temporal_coverage=0.20,
                instructional_language=0.05,
                response_to_question_pattern=0.10,
                course_terminology_density=0.16,
                historical_voice_similarity=0,
            ),
        ]
    )
    assert result is not None
    assert result.accepted is True
    assert result.speaker_id == "professor"


def test_reconstruction_prefers_recovered_audio() -> None:
    evidence = [
        EvidenceReference(
            id="audio-1",
            source_type="audio",
            source_id="lecture-1",
            label="Recovered stem",
            start_ms=1000,
            end_ms=2000,
        )
    ]
    result = adjudicate_reconstruction(
        [
            ReconstructionCandidate(
                text="the maximum stable step size",
                source="separated_stem",
                acoustic_confidence=0.94,
                language_confidence=0.90,
                professor_match=0.95,
            ),
            ReconstructionCandidate(
                text="the appropriate step size",
                source="context",
                acoustic_confidence=0,
                language_confidence=0.78,
                professor_match=0,
            ),
        ],
        evidence,
    )
    assert result.kind == ReconstructionKind.RECOVERED_AUDIO
    assert result.interpretation_level == "wording"


def test_reconstruction_labels_context_only_candidate_as_semantic() -> None:
    result = adjudicate_reconstruction(
        [
            ReconstructionCandidate(
                text="The smoothness bound limits the safe learning rate.",
                source="context",
                acoustic_confidence=0,
                language_confidence=0.82,
                professor_match=0,
            )
        ],
        [],
    )
    assert result.kind == ReconstructionKind.SEMANTIC_RECONSTRUCTION
    assert result.interpretation_level == "meaning"
