from __future__ import annotations

from pydantic import Field

from note_kb_worker.domain import StrictModel, TurnKind


class SpeakerSummary(StrictModel):
    speaker_id: str
    speaking_ms: int = Field(ge=0)
    speaking_share: float = Field(ge=0, le=1)
    turn_count: int = Field(ge=0)
    first_ms: int = Field(ge=0)
    last_ms: int = Field(ge=0)


class DiarizationSummary(StrictModel):
    source: str
    speakers: list[SpeakerSummary]


class SegmentClassification(StrictModel):
    external_id: str
    turn_kind: TurnKind
    confidence: float = Field(ge=0, le=1)


class ClassifiedTranscript(StrictModel):
    segments: list[SegmentClassification]


class SegmentCorrection(StrictModel):
    external_id: str
    corrected_text: str
    confidence: float = Field(ge=0, le=1)


class CorrectedTranscript(StrictModel):
    segments: list[SegmentCorrection]


class NoteSection(StrictModel):
    heading: str
    bullets: list[str]


class LectureNotes(StrictModel):
    title: str
    summary: str
    sections: list[NoteSection]


class Flashcard(StrictModel):
    front: str
    back: str


class StudyQuestion(StrictModel):
    question: str
    answer: str


class StudyMaterials(StrictModel):
    flashcards: list[Flashcard]
    questions: list[StudyQuestion]


class ClipEntry(StrictModel):
    external_id: str
    start_ms: int = Field(ge=0)
    end_ms: int = Field(gt=0)
    label: str
    path: str | None = None


class ClipManifest(StrictModel):
    clips: list[ClipEntry]
