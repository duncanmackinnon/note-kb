from __future__ import annotations

import subprocess
from collections import defaultdict
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, TypeVar

import orjson
import structlog
from pydantic import BaseModel

from note_kb_worker.domain import (
    EvidenceReference,
    ProfessorInference,
    ReconstructionCandidate,
    SpeakerFeatures,
    SpeechResult,
    StageArtifact,
    StageResult,
    TurnKind,
)
from note_kb_worker.intelligence import adjudicate_reconstruction, infer_professor
from note_kb_worker.media import MediaToolUnavailable, cut_clip, inspect_media, normalize_audio
from note_kb_worker.pipeline_artifacts import (
    ClassifiedTranscript,
    ClipEntry,
    ClipManifest,
    CorrectedTranscript,
    DiarizationSummary,
    Flashcard,
    LectureNotes,
    NoteSection,
    SegmentClassification,
    SegmentCorrection,
    SpeakerSummary,
    StudyMaterials,
    StudyQuestion,
)
from note_kb_worker.providers.base import ProviderRegistry
from note_kb_worker.settings import Settings

logger = structlog.get_logger()
ArtifactModel = TypeVar("ArtifactModel", bound=BaseModel)

LECTURE_STAGES = (
    "validate_sources",
    "normalize_media",
    "transcribe",
    "diarize",
    "infer_professor",
    "align_multimodal_timeline",
    "classify_turns",
    "recover_interruptions",
    "correct_transcript",
    "update_course_model",
    "generate_notes",
    "generate_study_materials",
    "generate_clips",
    "publish",
    "cleanup_raw_media",
)


@dataclass(frozen=True, slots=True)
class LectureJob:
    lecture_id: str
    source_path: Path
    work_dir: Path
    language: str | None = "en"
    vocabulary: tuple[str, ...] = ()


StageHandler = Callable[[LectureJob], Awaitable[StageResult]]


class LecturePipeline:
    def __init__(self, settings: Settings, providers: ProviderRegistry) -> None:
        self.settings = settings
        self.providers = providers
        self._handlers: dict[str, StageHandler] = {
            "validate_sources": self._validate_sources,
            "normalize_media": self._normalize_media,
            "transcribe": self._transcribe,
            "diarize": self._diarize,
            "infer_professor": self._infer_professor,
            "align_multimodal_timeline": self._align_multimodal_timeline,
            "classify_turns": self._classify_turns,
            "recover_interruptions": self._recover_interruptions,
            "correct_transcript": self._correct_transcript,
            "update_course_model": self._update_course_model,
            "generate_notes": self._generate_notes,
            "generate_study_materials": self._generate_study_materials,
            "generate_clips": self._generate_clips,
            "publish": self._publish,
            "cleanup_raw_media": self._cleanup_raw_media,
        }

    async def execute(self, job: LectureJob) -> list[StageResult]:
        job.work_dir.mkdir(parents=True, exist_ok=True)
        results: list[StageResult] = []
        for stage in LECTURE_STAGES:
            result = await self.execute_stage(job, stage)
            results.append(result)
            await logger.ainfo(
                "lecture_stage_finished",
                lecture_id=job.lecture_id,
                stage=stage,
                status=result.status,
            )
            if result.status == "failed":
                break
        return results

    async def execute_stage(self, job: LectureJob, stage: str) -> StageResult:
        if stage not in LECTURE_STAGES:
            raise ValueError(f"Unknown lecture stage: {stage}")
        job.work_dir.mkdir(parents=True, exist_ok=True)
        try:
            return await self._handlers[stage](job)
        except Exception as exc:
            await logger.aerror(
                "lecture_stage_failed",
                lecture_id=job.lecture_id,
                stage=stage,
                error_type=type(exc).__name__,
                error_message=str(exc),
            )
            return StageResult(
                stage=stage,
                status="failed",
                error={"type": type(exc).__name__, "message": str(exc)},
            )

    async def _validate_sources(self, job: LectureJob) -> StageResult:
        if not job.source_path.is_file():
            raise FileNotFoundError(job.source_path)
        try:
            metadata = inspect_media(job.source_path)
        except MediaToolUnavailable as exc:
            metadata = {
                "source": str(job.source_path),
                "media_tool_unavailable": str(exc),
                "policy": "Continuing with the original uploaded file.",
            }
        except Exception:
            if not self.settings.demo_mode:
                raise
            metadata = {"demo": True, "source": str(job.source_path)}
        path = self._write_json(job, "media-inspection.json", metadata)
        return self._completed(
            "validate_sources",
            "media_inspection",
            job,
            path,
            metadata={"source": str(job.source_path)},
        )

    async def _normalize_media(self, job: LectureJob) -> StageResult:
        destination = job.work_dir / "normalized.wav"
        try:
            normalize_audio(job.source_path, destination)
        except MediaToolUnavailable as exc:
            return StageResult(
                stage="normalize_media",
                status="skipped",
                metrics={"media_tool_unavailable": 1},
                error={"type": type(exc).__name__, "message": str(exc)},
            )
        except Exception as exc:
            if self.settings.demo_mode:
                return StageResult(
                    stage="normalize_media",
                    status="skipped",
                    metrics={"demo_mode": 1},
                    error={"type": type(exc).__name__, "message": str(exc)},
                )
            raise
        return self._completed("normalize_media", "normalized_audio", job, destination)

    async def _transcribe(self, job: LectureJob) -> StageResult:
        provider = self.providers.create("speech", self.settings.speech_primary_provider)
        source = job.work_dir / "normalized.wav"
        if not source.exists():
            source = job.source_path
        result = await provider.transcribe(
            source,
            language=job.language,
            vocabulary=job.vocabulary,
            diarize=True,
        )
        path = self._write_model(job, "transcript.raw.json", result)
        return self._completed(
            "transcribe",
            "raw_transcript",
            job,
            path,
            metadata={
                "provider": result.provider,
                "model": result.model,
                "segments": len(result.segments),
            },
            metrics={"duration_ms": float(result.duration_ms)},
        )

    async def _diarize(self, job: LectureJob) -> StageResult:
        transcript = self._read_model(job, "transcript.raw.json", SpeechResult)
        grouped: dict[str, list[tuple[int, int]]] = defaultdict(list)
        for segment in transcript.segments:
            grouped[segment.speaker_key or "UNKNOWN"].append(
                (segment.start_ms, segment.end_ms)
            )
        total_speaking_ms = sum(
            end_ms - start_ms for turns in grouped.values() for start_ms, end_ms in turns
        )
        speakers = [
            SpeakerSummary(
                speaker_id=speaker_id,
                speaking_ms=sum(end_ms - start_ms for start_ms, end_ms in turns),
                speaking_share=(
                    sum(end_ms - start_ms for start_ms, end_ms in turns)
                    / max(total_speaking_ms, 1)
                ),
                turn_count=len(turns),
                first_ms=min(start_ms for start_ms, _ in turns),
                last_ms=max(end_ms for _, end_ms in turns),
            )
            for speaker_id, turns in sorted(grouped.items())
        ]
        summary = DiarizationSummary(
            source=f"{transcript.provider}:{transcript.model}",
            speakers=speakers,
        )
        path = self._write_model(job, "diarization.json", summary)
        return self._completed(
            "diarize",
            "speaker_diarization",
            job,
            path,
            metadata={"speaker_count": len(speakers), "source": summary.source},
        )

    async def _infer_professor(self, job: LectureJob) -> StageResult:
        transcript = self._read_model(job, "transcript.raw.json", SpeechResult)
        diarization = self._read_model(
            job,
            "diarization.json",
            DiarizationSummary,
        )
        max_average_turn = max(
            (
                speaker.speaking_ms / max(speaker.turn_count, 1)
                for speaker in diarization.speakers
            ),
            default=1,
        )
        vocabulary = {term.lower() for term in job.vocabulary}
        features: list[SpeakerFeatures] = []
        for speaker in diarization.speakers:
            speaker_segments = [
                segment
                for segment in transcript.segments
                if (segment.speaker_key or "UNKNOWN") == speaker.speaker_id
            ]
            words = " ".join(segment.text for segment in speaker_segments).lower().split()
            terminology_hits = sum(
                1 for word in words if word.strip(".,:;!?()[]") in vocabulary
            )
            question_responses = sum(
                1
                for index, segment in enumerate(transcript.segments[1:], start=1)
                if (segment.speaker_key or "UNKNOWN") == speaker.speaker_id
                and transcript.segments[index - 1].text.rstrip().endswith("?")
            )
            features.append(
                SpeakerFeatures(
                    speaker_id=speaker.speaker_id,
                    speaking_share=speaker.speaking_share,
                    average_turn_duration_score=min(
                        (speaker.speaking_ms / max(speaker.turn_count, 1))
                        / max(max_average_turn, 1),
                        1,
                    ),
                    temporal_coverage=min(
                        (speaker.last_ms - speaker.first_ms)
                        / max(transcript.duration_ms, 1),
                        1,
                    ),
                    instructional_language=self._instructional_language_score(
                        " ".join(segment.text for segment in speaker_segments)
                    ),
                    response_to_question_pattern=min(
                        question_responses / max(speaker.turn_count, 1),
                        1,
                    ),
                    course_terminology_density=min(
                        terminology_hits / max(len(words), 1) * 10,
                        1,
                    ),
                    historical_voice_similarity=0,
                )
            )
        inference = infer_professor(features)
        if inference is None:
            raise RuntimeError("No speakers were available for professor inference")
        path = self._write_model(job, "professor-inference.json", inference)
        features_path = self._write_json(
            job,
            "speaker-features.json",
            [feature.model_dump(mode="json") for feature in features],
        )
        return StageResult(
            stage="infer_professor",
            status="completed",
            artifacts=[
                self._artifact("professor_inference", job, path),
                self._artifact("speaker_features", job, features_path),
            ],
            metrics={"score": inference.score, "margin": inference.margin},
        )

    async def _align_multimodal_timeline(self, job: LectureJob) -> StageResult:
        transcript = self._read_model(job, "transcript.raw.json", SpeechResult)
        timeline = {
            "duration_ms": transcript.duration_ms,
            "audio": {
                "source": str(job.source_path),
                "offset_ms": 0,
            },
            "visual_sources": [],
        }
        path = self._write_json(job, "timeline.json", timeline)
        return self._completed(
            "align_multimodal_timeline",
            "multimodal_timeline",
            job,
            path,
            metrics={"visual_source_count": 0},
        )

    async def _classify_turns(self, job: LectureJob) -> StageResult:
        transcript = self._read_model(job, "transcript.raw.json", SpeechResult)
        professor = self._read_model(
            job,
            "professor-inference.json",
            ProfessorInference,
        )
        provider = self.providers.create(
            "language",
            self.settings.llm_economy_provider,
        )
        if provider.name == "demo":
            classification = self._classify_deterministically(transcript, professor)
        else:
            classification = await provider.generate_structured(
                task="classify_lecture_turns",
                instructions=(
                    "Classify every supplied transcript segment. Preserve each external_id "
                    "exactly. Use professor_speech for instructional speech, relevant_question "
                    "or clarification_request for on-topic questions, student_answer for "
                    "on-topic answers, administrative_exchange for logistics, side_conversation "
                    "for unrelated speech, noise for non-speech, and uncertain when evidence is "
                    "insufficient. Return one classification per segment."
                ),
                context={
                    "professor_speaker_id": professor.speaker_id,
                    "segments": [
                        {
                            "external_id": segment.external_id,
                            "speaker_id": segment.speaker_key,
                            "text": segment.text,
                        }
                        for segment in transcript.segments
                    ],
                },
                output_model=ClassifiedTranscript,
            )
            self._require_complete_ids(
                [segment.external_id for segment in transcript.segments],
                [segment.external_id for segment in classification.segments],
                "turn classifications",
            )
        path = self._write_model(job, "turn-classifications.json", classification)
        return self._completed(
            "classify_turns",
            "turn_classification",
            job,
            path,
            metadata={"provider": provider.name},
        )

    async def _recover_interruptions(self, job: LectureJob) -> StageResult:
        transcript = self._read_model(job, "transcript.raw.json", SpeechResult)
        candidates: list[dict[str, Any]] = []
        for idx, segment in enumerate(transcript.segments):
            is_obscured = segment.overlapped or (
                segment.confidence is not None and segment.confidence < 0.65
            )
            if not is_obscured:
                continue

            evidence = [
                EvidenceReference(
                    id=f"ev-{segment.external_id}",
                    source_type="transcript",
                    source_id=segment.external_id,
                    label=f"Obscured segment ({segment.start_ms}-{segment.end_ms} ms)",
                    start_ms=segment.start_ms,
                    end_ms=segment.end_ms,
                    quote=segment.text[:160] if segment.text else None,
                )
            ]
            recon_candidates: list[ReconstructionCandidate] = []
            base_conf = float(segment.confidence if segment.confidence is not None else 0.45)
            for alt in segment.alternatives[:3]:
                if alt.strip():
                    recon_candidates.append(
                        ReconstructionCandidate(
                            text=alt.strip(),
                            source="original_audio",
                            acoustic_confidence=min(1.0, base_conf + 0.1),
                            language_confidence=0.72,
                            professor_match=0.65,
                        )
                    )

            prev_text = transcript.segments[idx - 1].text if idx > 0 else ""
            next_text = (
                transcript.segments[idx + 1].text
                if idx + 1 < len(transcript.segments)
                else ""
            )
            surrounding = " ".join(
                part.strip() for part in (prev_text, next_text) if part.strip()
            )
            if surrounding:
                recon_candidates.append(
                    ReconstructionCandidate(
                        text=(
                            "Contextual meaning anchored by surrounding lecture thread: "
                            f"{surrounding[:180]}"
                        ),
                        source="context",
                        acoustic_confidence=min(0.4, base_conf),
                        language_confidence=0.68,
                        professor_match=0.7,
                    )
                )

            adjudicated = adjudicate_reconstruction(recon_candidates, evidence)
            candidates.append(
                {
                    "external_id": segment.external_id,
                    "reason": "overlap" if segment.overlapped else "low_asr_confidence",
                    "start_ms": segment.start_ms,
                    "end_ms": segment.end_ms,
                    "status": (
                        "unrecoverable"
                        if adjudicated.kind.value == "UNRECOVERABLE"
                        else "adjudicated"
                    ),
                    "reconstruction": adjudicated.model_dump(mode="json"),
                }
            )

        path = self._write_json(
            job,
            "interruption-recovery.json",
            {
                "candidates": candidates,
                "policy": "No wording is reconstructed without acoustic evidence.",
            },
        )
        return self._completed(
            "recover_interruptions",
            "interruption_recovery",
            job,
            path,
            metrics={"candidate_count": float(len(candidates))},
        )

    async def _correct_transcript(self, job: LectureJob) -> StageResult:
        transcript = self._read_model(job, "transcript.raw.json", SpeechResult)
        provider = self.providers.create(
            "language",
            self.settings.llm_adjudication_provider,
        )
        if provider.name == "demo":
            corrected = CorrectedTranscript(
                segments=[
                    SegmentCorrection(
                        external_id=segment.external_id,
                        corrected_text=segment.text,
                        confidence=segment.confidence or 0.8,
                    )
                    for segment in transcript.segments
                ]
            )
        else:
            corrected = await provider.generate_structured(
                task="correct_lecture_transcript",
                instructions=(
                    "Correct obvious transcription errors using only the supplied text, "
                    "vocabulary, and nearby context. Do not add facts or reconstruct missing "
                    "wording. Preserve every external_id and return one result per segment. "
                    "Lower confidence when the wording remains uncertain."
                ),
                context={
                    "vocabulary": list(job.vocabulary),
                    "segments": [
                        {
                            "external_id": segment.external_id,
                            "text": segment.text,
                            "confidence": segment.confidence,
                            "alternatives": segment.alternatives,
                        }
                        for segment in transcript.segments
                    ],
                },
                output_model=CorrectedTranscript,
            )
            self._require_complete_ids(
                [segment.external_id for segment in transcript.segments],
                [segment.external_id for segment in corrected.segments],
                "corrected transcript segments",
            )
        path = self._write_model(job, "transcript.corrected.json", corrected)
        return self._completed(
            "correct_transcript",
            "corrected_transcript",
            job,
            path,
            metadata={"provider": provider.name},
        )

    async def _update_course_model(self, job: LectureJob) -> StageResult:
        corrected = self._read_model(
            job,
            "transcript.corrected.json",
            CorrectedTranscript,
        )
        provider = self.providers.create(
            "embedding",
            self.settings.embedding_provider,
        )
        texts = [segment.corrected_text for segment in corrected.segments]
        vectors = await provider.embed(texts)
        if len(vectors) != len(corrected.segments):
            raise RuntimeError("Embedding provider returned the wrong number of vectors")
        entries = [
            {
                "external_id": segment.external_id,
                "text": segment.corrected_text,
                "embedding": vector,
            }
            for segment, vector in zip(corrected.segments, vectors, strict=True)
        ]
        path = self._write_json(
            job,
            "course-model-embeddings.json",
            {
                "provider": provider.name,
                "dimensions": provider.dimensions,
                "entries": entries,
            },
        )
        return self._completed(
            "update_course_model",
            "course_model_embeddings",
            job,
            path,
            metadata={
                "provider": provider.name,
                "dimensions": provider.dimensions,
                "entry_count": len(entries),
            },
        )

    async def _generate_notes(self, job: LectureJob) -> StageResult:
        corrected = self._read_model(
            job,
            "transcript.corrected.json",
            CorrectedTranscript,
        )
        provider = self.providers.create(
            "language",
            self.settings.llm_synthesis_provider,
        )
        if provider.name == "demo":
            notes = LectureNotes(
                title=f"Lecture {job.lecture_id}",
                summary=" ".join(
                    segment.corrected_text for segment in corrected.segments
                ),
                sections=[
                    NoteSection(
                        heading="Key ideas",
                        bullets=[
                            segment.corrected_text
                            for segment in corrected.segments[:5]
                        ],
                    )
                ],
            )
        else:
            notes = await provider.generate_structured(
                task="generate_lecture_notes",
                instructions=(
                    "Create concise, factual lecture notes grounded only in the corrected "
                    "transcript. Organize related ideas into sections. Do not invent examples, "
                    "claims, or citations."
                ),
                context={
                    "segments": [
                        {
                            "external_id": segment.external_id,
                            "text": segment.corrected_text,
                        }
                        for segment in corrected.segments
                    ]
                },
                output_model=LectureNotes,
            )
        path = self._write_model(job, "notes.json", notes)
        return self._completed(
            "generate_notes",
            "lecture_notes",
            job,
            path,
            metadata={"provider": provider.name},
        )

    async def _generate_study_materials(self, job: LectureJob) -> StageResult:
        notes = self._read_model(job, "notes.json", LectureNotes)
        provider = self.providers.create(
            "language",
            self.settings.llm_synthesis_provider,
        )
        if provider.name == "demo":
            first_bullet = next(
                (
                    bullet
                    for section in notes.sections
                    for bullet in section.bullets
                ),
                notes.summary,
            )
            materials = StudyMaterials(
                flashcards=[
                    Flashcard(front="What is the lecture's key idea?", back=first_bullet)
                ],
                questions=[
                    StudyQuestion(
                        question="Summarize the lecture.",
                        answer=notes.summary,
                    )
                ],
            )
        else:
            materials = await provider.generate_structured(
                task="generate_study_materials",
                instructions=(
                    "Create useful flashcards and short-answer questions from these notes. "
                    "Every answer must be directly supported by the supplied notes."
                ),
                context=notes.model_dump(mode="json"),
                output_model=StudyMaterials,
            )
        path = self._write_model(job, "study-materials.json", materials)
        return self._completed(
            "generate_study_materials",
            "study_materials",
            job,
            path,
            metadata={"provider": provider.name},
        )

    async def _generate_clips(self, job: LectureJob) -> StageResult:
        transcript = self._read_model(job, "transcript.raw.json", SpeechResult)
        classifications = self._read_model(
            job,
            "turn-classifications.json",
            ClassifiedTranscript,
        )
        kinds = {
            segment.external_id: segment.turn_kind
            for segment in classifications.segments
        }
        candidates = [
            segment
            for segment in transcript.segments
            if kinds.get(segment.external_id)
            in {TurnKind.PROFESSOR_SPEECH, TurnKind.RELEVANT_QUESTION}
        ][:3]
        source = job.work_dir / "normalized.wav"
        if not source.exists():
            source = job.source_path
        clips: list[ClipEntry] = []
        try:
            for index, segment in enumerate(candidates):
                destination = job.work_dir / "clips" / f"clip-{index + 1}.opus"
                cut_clip(
                    source,
                    destination,
                    start_ms=segment.start_ms,
                    end_ms=segment.end_ms,
                )
                clips.append(
                    ClipEntry(
                        external_id=segment.external_id,
                        start_ms=segment.start_ms,
                        end_ms=segment.end_ms,
                        label=segment.text[:120],
                        path=str(destination),
                    )
                )
        except (MediaToolUnavailable, subprocess.CalledProcessError) as exc:
            manifest = ClipManifest(
                clips=[
                    ClipEntry(
                        external_id=segment.external_id,
                        start_ms=segment.start_ms,
                        end_ms=segment.end_ms,
                        label=segment.text[:120],
                    )
                    for segment in candidates
                ]
            )
            path = self._write_model(job, "clips.json", manifest)
            return StageResult(
                stage="generate_clips",
                status="skipped",
                artifacts=[self._artifact("clip_manifest", job, path)],
                metrics={"ffmpeg_required": 1},
                error={"type": type(exc).__name__, "message": str(exc)},
            )
        manifest = ClipManifest(clips=clips)
        path = self._write_model(job, "clips.json", manifest)
        return self._completed(
            "generate_clips",
            "clip_manifest",
            job,
            path,
            metrics={"clip_count": float(len(clips))},
        )

    async def _publish(self, job: LectureJob) -> StageResult:
        artifact_names = (
            "transcript.raw.json",
            "diarization.json",
            "professor-inference.json",
            "turn-classifications.json",
            "transcript.corrected.json",
            "course-model-embeddings.json",
            "notes.json",
            "study-materials.json",
            "clips.json",
        )
        missing = [name for name in artifact_names if not (job.work_dir / name).exists()]
        if missing:
            raise RuntimeError(f"Cannot publish; missing artifacts: {', '.join(missing)}")
        path = self._write_json(
            job,
            "published.json",
            {
                "lecture_id": job.lecture_id,
                "published_at": datetime.now(UTC).isoformat(),
                "artifacts": {
                    name: str(job.work_dir / name) for name in artifact_names
                },
            },
        )
        return self._completed("publish", "published_lecture", job, path)

    async def _cleanup_raw_media(self, job: LectureJob) -> StageResult:
        cleanup_after = datetime.now(UTC) + timedelta(
            hours=self.settings.raw_audio_retention_hours
        )
        path = self._write_json(
            job,
            "cleanup-policy.json",
            {
                "source": str(job.source_path),
                "cleanup_after": cleanup_after.isoformat(),
                "retention_hours": self.settings.raw_audio_retention_hours,
                "status": "scheduled",
            },
        )
        return self._completed("cleanup_raw_media", "cleanup_policy", job, path)

    def _classify_deterministically(
        self,
        transcript: SpeechResult,
        professor: ProfessorInference,
    ) -> ClassifiedTranscript:
        classifications: list[SegmentClassification] = []
        for segment in transcript.segments:
            text = segment.text.strip().lower()
            if not text:
                kind = TurnKind.NOISE
            elif any(
                phrase in text
                for phrase in ("office hours", "due date", "assignment is due", "exam date")
            ):
                kind = TurnKind.ADMINISTRATIVE_EXCHANGE
            elif text.endswith("?"):
                kind = TurnKind.RELEVANT_QUESTION
            elif (segment.speaker_key or "UNKNOWN") == professor.speaker_id:
                kind = TurnKind.PROFESSOR_SPEECH
            else:
                kind = TurnKind.STUDENT_ANSWER
            classifications.append(
                SegmentClassification(
                    external_id=segment.external_id,
                    turn_kind=kind,
                    confidence=0.75,
                )
            )
        return ClassifiedTranscript(segments=classifications)

    def _instructional_language_score(self, text: str) -> float:
        lowered = text.lower()
        signals = (
            "because",
            "therefore",
            "for example",
            "means",
            "definition",
            "theorem",
            "notice that",
            "we can",
            "consider",
        )
        hits = sum(1 for signal in signals if signal in lowered)
        return min(0.35 + hits * 0.12, 1)

    def _require_complete_ids(
        self,
        expected: list[str],
        actual: list[str],
        label: str,
    ) -> None:
        if len(actual) != len(set(actual)) or set(actual) != set(expected):
            raise RuntimeError(f"Provider returned incomplete or duplicate {label}")

    def _artifact(
        self,
        artifact_type: str,
        job: LectureJob,
        path: Path,
        *,
        metadata: dict[str, Any] | None = None,
    ) -> StageArtifact:
        return StageArtifact(
            artifact_type=artifact_type,
            artifact_id=f"{job.lecture_id}:{artifact_type}",
            payload_ref=str(path),
            metadata=metadata or {},
        )

    def _completed(
        self,
        stage: str,
        artifact_type: str,
        job: LectureJob,
        path: Path,
        *,
        metadata: dict[str, Any] | None = None,
        metrics: dict[str, float] | None = None,
    ) -> StageResult:
        return StageResult(
            stage=stage,
            status="completed",
            artifacts=[
                self._artifact(
                    artifact_type,
                    job,
                    path,
                    metadata=metadata,
                )
            ],
            metrics=metrics or {},
        )

    def _write_model(self, job: LectureJob, name: str, model: BaseModel) -> Path:
        return self._write_json(job, name, model.model_dump(mode="json"))

    def _write_json(self, job: LectureJob, name: str, value: Any) -> Path:
        path = job.work_dir / name
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(f"{path.suffix}.tmp")
        temporary.write_bytes(orjson.dumps(value, option=orjson.OPT_INDENT_2))
        temporary.replace(path)
        return path

    def _read_model(
        self,
        job: LectureJob,
        name: str,
        model: type[ArtifactModel],
    ) -> ArtifactModel:
        path = job.work_dir / name
        return model.model_validate_json(path.read_bytes())
