"use client";

import type {
  EvidenceReference,
  Exercise,
  Flashcard,
  MasteryState,
  StudyRating,
} from "@note-kb/contracts";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  HelpCircle,
  Plus,
  RotateCcw,
  Trash2,
  Volume2,
} from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";

type FlashcardKind = Flashcard["kind"];

type StudyPanelProps = {
  courseId: string;
  lectureId: string;
  flashcards: Flashcard[];
  exercises: Exercise[];
  mastery: MasteryState[];
  onMasteryUpdated: (updated: MasteryState[]) => void;
  onFlashcardsChange?: (updated: Flashcard[]) => void;
  onCitationClick: (citation: EvidenceReference) => void;
};

export function StudyPanel({
  courseId,
  lectureId,
  flashcards,
  exercises,
  mastery,
  onMasteryUpdated,
  onFlashcardsChange,
  onCitationClick,
}: StudyPanelProps) {
  const formId = useId();
  const [cardIndex, setCardIndex] = useState(0);
  const [revealedCard, setRevealedCard] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [reviewCount, setReviewCount] = useState(0);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const [showAddCard, setShowAddCard] = useState(false);
  const [newFront, setNewFront] = useState("");
  const [newBack, setNewBack] = useState("");
  const [newKind, setNewKind] = useState<FlashcardKind>("atomic");
  const [newConceptId, setNewConceptId] = useState("");
  const [cardError, setCardError] = useState<string | null>(null);
  const [creatingCard, setCreatingCard] = useState(false);
  const [deletingCardId, setDeletingCardId] = useState<string | null>(null);

  const [exerciseAnswers, setExerciseAnswers] = useState<Record<string, string>>({});
  const [revealedHints, setRevealedHints] = useState<Record<string, number>>({});
  const [checkedExercises, setCheckedExercises] = useState<Record<string, boolean>>({});

  const safeCardIndex = flashcards.length > 0 ? cardIndex % flashcards.length : 0;
  const activeCard = flashcards.length > 0 ? flashcards[safeCardIndex]! : null;
  const sortedMastery = [...mastery].sort((a, b) => a.mastery - b.mastery);

  const submitReview = useCallback(
    async (params: {
      itemType: "flashcard" | "exercise";
      itemId: string;
      conceptIds: string[];
      rating: StudyRating;
      usedHint: boolean;
      responseText?: string;
    }) => {
      if (params.conceptIds.length === 0) return;
      setSubmitting(true);
      try {
        const response = await fetch("/api/v1/study/review", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            courseId,
            lectureId,
            ...params,
          }),
        });
        if (response.ok) {
          const json = (await response.json()) as {
            data: { updatedMastery: MasteryState[] };
          };
          onMasteryUpdated(json.data.updatedMastery);
          setNowMs(Date.now());
          setReviewCount((c) => c + 1);
        }
      } finally {
        setSubmitting(false);
      }
    },
    [courseId, lectureId, onMasteryUpdated],
  );

  const handleRateCard = useCallback(
    async (rating: StudyRating) => {
      if (!activeCard) return;
      if (activeCard.conceptId) {
        await submitReview({
          itemType: "flashcard",
          itemId: activeCard.id,
          conceptIds: [activeCard.conceptId],
          rating,
          usedHint: false,
        });
      } else {
        setReviewCount((c) => c + 1);
      }
      setRevealedCard(false);
      setCardIndex((idx) => (flashcards.length > 0 ? (idx + 1) % flashcards.length : 0));
    },
    [activeCard, flashcards.length, submitReview],
  );

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector("dialog[open]")) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }
      if (!activeCard || submitting) return;

      if (e.code === "Space" && tag !== "BUTTON" && tag !== "A" && !revealedCard) {
        e.preventDefault();
        setRevealedCard(true);
        return;
      }

      if (revealedCard) {
        if (e.key === "1") {
          e.preventDefault();
          void handleRateCard("again");
        } else if (e.key === "2") {
          e.preventDefault();
          void handleRateCard("hard");
        } else if (e.key === "3") {
          e.preventDefault();
          void handleRateCard("good");
        } else if (e.key === "4") {
          e.preventDefault();
          void handleRateCard("easy");
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeCard, handleRateCard, revealedCard, submitting]);

  async function handleCreateFlashcard(e: React.FormEvent) {
    e.preventDefault();
    const front = newFront.trim();
    const back = newBack.trim();
    if (!front || !back) {
      setCardError("Enter both a question prompt and an answer.");
      return;
    }

    setCreatingCard(true);
    setCardError(null);
    try {
      const response = await fetch(`/api/v1/courses/${courseId}/flashcards`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lectureId,
          conceptId: newConceptId || null,
          kind: newKind,
          front,
          back,
        }),
      });
      const json = (await response.json()) as { data?: Flashcard; error?: string };
      if (!response.ok || !json.data) {
        setCardError(json.error ?? "Unable to save flashcard.");
        return;
      }
      const next = [...flashcards, json.data];
      onFlashcardsChange?.(next);
      setCardIndex(next.length - 1);
      setRevealedCard(false);
      setNewFront("");
      setNewBack("");
      setShowAddCard(false);
    } finally {
      setCreatingCard(false);
    }
  }

  async function handleDeleteFlashcard(flashcardId: string) {
    setDeletingCardId(flashcardId);
    setCardError(null);
    try {
      const response = await fetch(
        `/api/v1/courses/${courseId}/flashcards?flashcardId=${encodeURIComponent(flashcardId)}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        const json = (await response.json()) as { error?: string };
        setCardError(json.error ?? "Unable to delete flashcard.");
        return;
      }
      const next = flashcards.filter((card) => card.id !== flashcardId);
      onFlashcardsChange?.(next);
      setRevealedCard(false);
      setCardIndex((prev) => (next.length > 0 ? Math.min(prev, next.length - 1) : 0));
    } finally {
      setDeletingCardId(null);
    }
  }

  function stepCard(delta: number) {
    if (flashcards.length <= 1) return;
    setRevealedCard(false);
    setCardIndex((prev) => (prev + delta + flashcards.length) % flashcards.length);
  }

  return (
    <div className="study-layout">
      <div className="study-practice-col">
        <section className="study-card-section">
          <header className="section-title-row">
            <div>
              <h2>Active Recall Flashcards</h2>
              <span className="muted-meta">
                {flashcards.length > 0
                  ? `Card ${safeCardIndex + 1} of ${flashcards.length} · ${reviewCount} reviewed this session · Space reveals, 1 to 4 rates`
                  : "No flashcards created for this lecture yet"}
              </span>
            </div>
            <div className="composer-btns">
              {flashcards.length > 1 && (
                <>
                  <button
                    type="button"
                    className="btn-ghost btn-xs"
                    aria-label="Previous flashcard"
                    onClick={() => stepCard(-1)}
                  >
                    <ChevronLeft size={14} aria-hidden="true" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-xs"
                    aria-label="Next flashcard"
                    onClick={() => stepCard(1)}
                  >
                    <span>Next</span>
                    <ChevronRight size={14} aria-hidden="true" />
                  </button>
                </>
              )}
              <button
                type="button"
                className="btn-secondary btn-xs"
                onClick={() => {
                  setShowAddCard((prev) => {
                    const nextOpen = !prev;
                    if (nextOpen && !newConceptId && mastery[0]?.conceptId) {
                      setNewConceptId(mastery[0].conceptId);
                    }
                    return nextOpen;
                  });
                  setCardError(null);
                }}
              >
                <Plus size={13} aria-hidden="true" />
                <span>{showAddCard ? "Close card form" : "New flashcard"}</span>
              </button>
            </div>
          </header>

          {cardError && (
            <div className="error-banner" role="alert">
              {cardError}
            </div>
          )}

          {showAddCard && (
            <form className="add-block-composer" onSubmit={(e) => void handleCreateFlashcard(e)}>
              <div className="form-row-2">
                <label className="field-label" htmlFor={`${formId}-kind`}>
                  <span>Card kind</span>
                  <select
                    id={`${formId}-kind`}
                    value={newKind}
                    onChange={(e) => setNewKind(e.target.value as FlashcardKind)}
                  >
                    <option value="atomic">Atomic recall</option>
                    <option value="explanation">Concept explanation</option>
                    <option value="formula">Formula derivation</option>
                    <option value="diagram">Architecture / diagram</option>
                    <option value="error_correction">Common pitfall</option>
                  </select>
                </label>

                <label className="field-label" htmlFor={`${formId}-concept`}>
                  <span>Linked concept (optional)</span>
                  <select
                    id={`${formId}-concept`}
                    value={newConceptId}
                    onChange={(e) => setNewConceptId(e.target.value)}
                  >
                    <option value="">General course card</option>
                    {mastery.map((item) => (
                      <option key={item.conceptId} value={item.conceptId}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="field-label" htmlFor={`${formId}-front`}>
                <span>Front prompt</span>
                <textarea
                  id={`${formId}-front`}
                  rows={2}
                  value={newFront}
                  onChange={(e) => setNewFront(e.target.value)}
                  placeholder="Question or concept prompt to recall..."
                  required
                />
              </label>

              <label className="field-label" htmlFor={`${formId}-back`}>
                <span>Back answer</span>
                <textarea
                  id={`${formId}-back`}
                  rows={3}
                  value={newBack}
                  onChange={(e) => setNewBack(e.target.value)}
                  placeholder="Concise grounded explanation or formula..."
                  required
                />
              </label>

              <div className="composer-footer">
                <span className="muted-meta">Saved to this course in your workspace</span>
                <div className="composer-btns">
                  <button
                    type="button"
                    className="btn-ghost btn-xs"
                    onClick={() => setShowAddCard(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary btn-xs" disabled={creatingCard}>
                    {creatingCard ? "Saving..." : "Save flashcard"}
                  </button>
                </div>
              </div>
            </form>
          )}

          {activeCard ? (
            <div className="flashcard-box">
              <div className="flashcard-head">
                <span className="block-kicker">{activeCard.kind.replace(/_/g, " ")}</span>
                <button
                  type="button"
                  className="btn-ghost btn-xs"
                  aria-label="Delete current flashcard"
                  disabled={deletingCardId === activeCard.id}
                  onClick={() => void handleDeleteFlashcard(activeCard.id)}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  <span>{deletingCardId === activeCard.id ? "Deleting..." : "Delete"}</span>
                </button>
              </div>

              <p className="flashcard-front">{activeCard.front}</p>

              {revealedCard ? (
                <div className="flashcard-back-area">
                  <div className="flashcard-answer">{activeCard.back}</div>

                  {activeCard.citations.length > 0 && (
                    <div className="block-citations">
                      {activeCard.citations.map((cite) => (
                        <button
                          key={cite.id}
                          type="button"
                          className="citation-chip"
                          onClick={() => onCitationClick(cite)}
                        >
                          <Volume2 size={12} aria-hidden="true" />
                          <span>{cite.label}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="rating-row" role="group" aria-label="Rate recall">
                    <button
                      type="button"
                      className="rate-btn rate-again"
                      disabled={submitting}
                      onClick={() => void handleRateCard("again")}
                    >
                      <strong>1 · Again</strong>
                      <small>15 min</small>
                    </button>
                    <button
                      type="button"
                      className="rate-btn rate-hard"
                      disabled={submitting}
                      onClick={() => void handleRateCard("hard")}
                    >
                      <strong>2 · Hard</strong>
                      <small>12 hr</small>
                    </button>
                    <button
                      type="button"
                      className="rate-btn rate-good"
                      disabled={submitting}
                      onClick={() => void handleRateCard("good")}
                    >
                      <strong>3 · Good</strong>
                      <small>2 days</small>
                    </button>
                    <button
                      type="button"
                      className="rate-btn rate-easy"
                      disabled={submitting}
                      onClick={() => void handleRateCard("easy")}
                    >
                      <strong>4 · Easy</strong>
                      <small>5+ days</small>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setRevealedCard(true)}
                >
                  <Eye size={14} aria-hidden="true" />
                  <span>Reveal grounded answer</span>
                </button>
              )}
            </div>
          ) : (
            <p className="muted-meta">
              Create your own card above or process a lecture to generate grounded flashcards.
            </p>
          )}
        </section>

        <section className="study-exercises-section">
          <h2>Grounded Synthesis & Diagnosis Exercises</h2>
          {exercises.length === 0 ? (
            <p className="muted-meta">No exercises available for this lecture yet.</p>
          ) : (
            <div className="exercises-stack">
              {exercises.map((ex, idx) => {
                const hintCount = revealedHints[ex.id] ?? 0;
                const isChecked = Boolean(checkedExercises[ex.id]);
                const draftAnswer = exerciseAnswers[ex.id] ?? "";
                const textareaId = `${formId}-ex-${idx}`;

                return (
                  <article key={ex.id} className="exercise-card">
                    <div className="exercise-meta">
                      <span className="block-kicker">
                        {ex.kind.replace(/_/g, " ")} · Difficulty {ex.difficulty}/5
                      </span>
                    </div>
                    <p className="exercise-prompt">{ex.prompt}</p>

                    <label className="field-label" htmlFor={textareaId}>
                      <span>Your reasoning</span>
                      <textarea
                        id={textareaId}
                        rows={3}
                        value={draftAnswer}
                        onChange={(e) =>
                          setExerciseAnswers((prev) => ({ ...prev, [ex.id]: e.target.value }))
                        }
                        placeholder="Write your reasoning before revealing the solution..."
                      />
                    </label>

                    {hintCount > 0 && (
                      <ul className="hint-list">
                        {ex.hints.slice(0, hintCount).map((hint) => (
                          <li key={hint}>{hint}</li>
                        ))}
                      </ul>
                    )}

                    <div className="exercise-actions">
                      {ex.hints.length > hintCount && !isChecked && (
                        <button
                          type="button"
                          className="btn-ghost btn-xs"
                          onClick={() =>
                            setRevealedHints((prev) => ({
                              ...prev,
                              [ex.id]: (prev[ex.id] ?? 0) + 1,
                            }))
                          }
                        >
                          <HelpCircle size={13} aria-hidden="true" />
                          <span>
                            Show hint ({hintCount}/{ex.hints.length})
                          </span>
                        </button>
                      )}

                      {!isChecked ? (
                        <button
                          type="button"
                          className="btn-secondary btn-xs"
                          onClick={() =>
                            setCheckedExercises((prev) => ({ ...prev, [ex.id]: true }))
                          }
                        >
                          <CheckCircle2 size={13} aria-hidden="true" />
                          <span>Compare with grounded solution</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn-ghost btn-xs"
                          onClick={() =>
                            setCheckedExercises((prev) => ({ ...prev, [ex.id]: false }))
                          }
                        >
                          <RotateCcw size={13} aria-hidden="true" />
                          <span>Hide solution</span>
                        </button>
                      )}
                    </div>

                    {isChecked && (
                      <div className="exercise-solution">
                        <strong>Reference solution:</strong>
                        <p>{ex.answer}</p>
                        {ex.evidence.length > 0 && (
                          <div className="block-citations">
                            {ex.evidence.map((cite) => (
                              <button
                                key={cite.id}
                                type="button"
                                className="citation-chip"
                                onClick={() => onCitationClick(cite)}
                              >
                                <Volume2 size={12} aria-hidden="true" />
                                <span>{cite.label}</span>
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="self-grade-row">
                          <span>Log mastery update:</span>
                          <button
                            type="button"
                            className="btn-ghost btn-xs"
                            disabled={submitting}
                            onClick={() =>
                              void submitReview({
                                itemType: "exercise",
                                itemId: ex.id,
                                conceptIds: ex.conceptIds,
                                rating: "again",
                                usedHint: hintCount > 0,
                                responseText: draftAnswer,
                              })
                            }
                          >
                            Missed key idea
                          </button>
                          <button
                            type="button"
                            className="btn-secondary btn-xs"
                            disabled={submitting}
                            onClick={() =>
                              void submitReview({
                                itemType: "exercise",
                                itemId: ex.id,
                                conceptIds: ex.conceptIds,
                                rating: "good",
                                usedHint: hintCount > 0,
                                responseText: draftAnswer,
                              })
                            }
                          >
                            Solved accurately
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <aside className="study-mastery-col">
        <h2>Private Student Mastery</h2>
        <p className="muted-meta">
          Scoped strictly to your workspace. Ordering adapts to prerequisite gaps without altering
          course facts.
        </p>

        <div className="mastery-rows">
          {sortedMastery.length === 0 ? (
            <p className="muted-meta">Concept mastery tracking appears after a lecture is processed.</p>
          ) : (
            sortedMastery.map((item) => {
              const pct = Math.round(item.mastery * 100);
              const isDue =
                pct < 70 ||
                (item.dueAt && nowMs !== null ? Date.parse(item.dueAt) <= nowMs : !item.dueAt);
              return (
                <div key={item.conceptId} className="mastery-item">
                  <div className="mastery-item-top">
                    <strong>{item.label}</strong>
                    <span className={`mastery-pct ${pct < 60 ? "low" : pct < 80 ? "mid" : "high"}`}>
                      {pct}%
                    </span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mastery-item-foot">
                    <span>{isDue ? "Due for review" : "Scheduled"}</span>
                    {item.prerequisiteGapIds.length > 0 && (
                      <span className="prereq-badge">Prereq gap</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
