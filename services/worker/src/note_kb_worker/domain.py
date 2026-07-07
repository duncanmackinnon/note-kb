from __future__ import annotations

from enum import StrEnum
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SpeakerRole(StrEnum):
    PROFESSOR = "professor"
    LIKELY_PROFESSOR = "likely_professor"
    STUDENT = "student"
    UNKNOWN = "unknown"


class TurnKind(StrEnum):
    PROFESSOR_SPEECH = "professor_speech"
    RELEVANT_QUESTION = "relevant_question"
    CLARIFICATION_REQUEST = "clarification_request"
    STUDENT_ANSWER = "student_answer"
    ADMINISTRATIVE_EXCHANGE = "administrative_exchange"
    SIDE_CONVERSATION = "side_conversation"
    NOISE = "noise"
    UNCERTAIN = "uncertain"


class ReconstructionKind(StrEnum):
    RECOVERED_AUDIO = "RECOVERED_AUDIO"
    CORRECTED_ASR = "CORRECTED_ASR"
    SEMANTIC_RECONSTRUCTION = "SEMANTIC_RECONSTRUCTION"
    UNRECOVERABLE = "UNRECOVERABLE"


class EvidenceReference(StrictModel):
    id: str
    source_type: Literal[
        "transcript",
        "audio",
        "video",
        "slide",
        "document",
        "spreadsheet",
        "image",
        "note",
    ]
    source_id: str
    label: str
    start_ms: int | None = Field(default=None, ge=0)
    end_ms: int | None = Field(default=None, ge=0)
    page: int | None = Field(default=None, ge=1)
    slide: int | None = Field(default=None, ge=1)
    range: str | None = None
    quote: str | None = None


class SpeechWord(StrictModel):
    text: str
    start_ms: int = Field(ge=0)
    end_ms: int = Field(gt=0)
    confidence: float | None = Field(default=None, ge=0, le=1)
    speaker_key: str | None = None

    @model_validator(mode="after")
    def validate_time_range(self) -> SpeechWord:
        if self.end_ms <= self.start_ms:
            raise ValueError("end_ms must be greater than start_ms")
        return self


class SpeechSegment(StrictModel):
    external_id: str
    speaker_key: str | None
    start_ms: int = Field(ge=0)
    end_ms: int = Field(gt=0)
    text: str
    confidence: float | None = Field(default=None, ge=0, le=1)
    words: list[SpeechWord] = Field(default_factory=list)
    alternatives: list[str] = Field(default_factory=list)
    overlapped: bool = False
    provider_metadata: dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_time_range(self) -> SpeechSegment:
        if self.end_ms <= self.start_ms:
            raise ValueError("end_ms must be greater than start_ms")
        return self


class SpeechResult(StrictModel):
    provider: str
    model: str
    language: str
    duration_ms: int = Field(gt=0)
    segments: list[SpeechSegment]
    raw_response_ref: str | None = None


class SpeakerFeatures(StrictModel):
    speaker_id: str
    speaking_share: float = Field(ge=0, le=1)
    average_turn_duration_score: float = Field(ge=0, le=1)
    temporal_coverage: float = Field(ge=0, le=1)
    instructional_language: float = Field(ge=0, le=1)
    response_to_question_pattern: float = Field(ge=0, le=1)
    course_terminology_density: float = Field(ge=0, le=1)
    historical_voice_similarity: float = Field(ge=0, le=1)


class ProfessorInference(StrictModel):
    speaker_id: str
    role: SpeakerRole
    score: float = Field(ge=0, le=1)
    accepted: bool
    margin: float = Field(ge=0, le=1)
    components: dict[str, float]


class TranscriptSegment(StrictModel):
    id: str
    speaker_id: str
    speaker_role: SpeakerRole
    turn_kind: TurnKind
    start_ms: int = Field(ge=0)
    end_ms: int = Field(gt=0)
    evidence_text: str
    corrected_text: str
    focused_text: str | None
    confidence: float = Field(ge=0, le=1)
    speaker_confidence: float = Field(ge=0, le=1)
    overlapped: bool
    collapsed_in_focused_view: bool
    evidence: list[EvidenceReference] = Field(default_factory=list)


class ReconstructionCandidate(StrictModel):
    text: str
    source: Literal["original_audio", "enhanced_audio", "separated_stem", "context"]
    acoustic_confidence: float = Field(ge=0, le=1)
    language_confidence: float = Field(ge=0, le=1)
    professor_match: float = Field(ge=0, le=1)

    @property
    def combined_score(self) -> float:
        return (
            0.5 * self.acoustic_confidence
            + 0.3 * self.language_confidence
            + 0.2 * self.professor_match
        )


class ReconstructionResult(StrictModel):
    kind: ReconstructionKind
    best_interpretation: str | None
    interpretation_level: Literal["wording", "meaning", "unknown"]
    alternatives: list[str]
    confidence: float = Field(ge=0, le=1)
    evidence: list[EvidenceReference]


class StageArtifact(StrictModel):
    artifact_type: str
    artifact_id: str
    payload_ref: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class StageResult(StrictModel):
    stage: str
    status: Literal["completed", "skipped", "failed"]
    artifacts: list[StageArtifact] = Field(default_factory=list)
    metrics: dict[str, float] = Field(default_factory=dict)
    error: dict[str, Any] | None = None
