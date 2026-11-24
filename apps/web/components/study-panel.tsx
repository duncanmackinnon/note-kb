"use client";

import type {
  EvidenceReference,
  Exercise,
  Flashcard,
  MasteryState,
  StudyRating,
} from "@note-kb/contracts";
import { CheckCircle2, Eye, HelpCircle, RotateCcw, Volume2 } from "lucide-react";
import { useState } from "react";

type StudyPanelProps = {
  courseId: string;
  lectureId: string;
  flashcards: Flashcard[];
  exercises: Exercise[];
  mastery: MasteryState[];
  onMasteryUpdated: (updated: MasteryState[]) => void;
  onCitationClick: (citation: EvidenceReference) => void;
};

export function StudyPanel({
  courseId,
  lectureId,
  flashcards,
  exercises,
  mastery,
  onMasteryUpdated,
  onCitationClick,
}: StudyPanelProps) {
  const [cardIndex, setCardIndex] = useState(0);
  const [revealedCard, setRevealedCard] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [reviewCount, setReviewCount] = useState(0);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const [exerciseAnswers, setExerciseAnswers] = useState<Record<string, string>>({});
  const [revealedHints, setRevealedHints] = useState<Record<string, number>>({});
  const [checkedExercises, setCheckedExercises] = useState<Record<string, boolean>>({});

  const activeCard = flashcards.length > 0 ? flashcards[cardIndex % flashcards.length]! : null;
  const sortedMastery = [...mastery].sort((a, b) => a.mastery - b.mastery);

  async function submitReview(params: {
    itemType: "flashcard" | "exercise";
    itemId: string;
    conceptIds: string[];
    rating: StudyRating;
    usedHint: boolean;
    responseText?: string;
  }) {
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
  }

  async function handleRateCard(rating: StudyRating) {
    if (!activeCard) return;
    if (activeCard.conceptId) {
      await submitReview({
        itemType: "flashcard",
        itemId: activeCard.id,
        conceptIds: [activeCard.conceptId],
        rating,
        usedHint: false,
      });
    }
    setRevealedCard(false);
    setCardIndex((idx) => idx + 1);
  }

  return (
    <div className="study-layout">
      <div className="study-practice-col">
        <section className="study-card-section">
          <header className="section-title-row">
            <div>
              <h3>Active Recall Flashcards</h3>
              <span className="muted-meta">
                {flashcards.length > 0
                  ? `Card ${(cardIndex % flashcards.length) + 1} of ${flashcards.length} · ${reviewCount} reviewed this session`
                  : "No flashcards generated yet"}
              </span>
            </div>
          </header>

          {activeCard ? (
            <div className="flashcard-box">
              <span className="block-kicker">{activeCard.kind.replace(/_/g, " ")}</span>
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
                          <Volume2 size={12} />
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
                      <strong>Again</strong>
                      <small>15 min</small>
                    </button>
                    <button
                      type="button"
                      className="rate-btn rate-hard"
                      disabled={submitting}
                      onClick={() => void handleRateCard("hard")}
                    >
                      <strong>Hard</strong>
                      <small>12 hr</small>
                    </button>
                    <button
                      type="button"
                      className="rate-btn rate-good"
                      disabled={submitting}
                      onClick={() => void handleRateCard("good")}
                    >
                      <strong>Good</strong>
                      <small>2 days</small>
                    </button>
                    <button
                      type="button"
                      className="rate-btn rate-easy"
                      disabled={submitting}
                      onClick={() => void handleRateCard("easy")}
                    >
                      <strong>Easy</strong>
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
                  <Eye size={14} />
                  Reveal grounded answer
                </button>
              )}
            </div>
          ) : (
            <p className="muted-meta">Process a lecture to generate grounded flashcards.</p>
          )}
        </section>

        <section className="study-exercises-section">
          <h3>Grounded Synthesis & Diagnosis Exercises</h3>
          {exercises.length === 0 ? (
            <p className="muted-meta">No exercises available for this lecture yet.</p>
          ) : (
            <div className="exercises-stack">
              {exercises.map((ex) => {
                const hintCount = revealedHints[ex.id] ?? 0;
                const isChecked = Boolean(checkedExercises[ex.id]);
                const draftAnswer = exerciseAnswers[ex.id] ?? "";

                return (
                  <article key={ex.id} className="exercise-card">
                    <div className="exercise-meta">
                      <span className="block-kicker">
                        {ex.kind.replace(/_/g, " ")} · Difficulty {ex.difficulty}/5
                      </span>
                    </div>
                    <p className="exercise-prompt">{ex.prompt}</p>

                    <textarea
                      rows={3}
                      value={draftAnswer}
                      onChange={(e) =>
                        setExerciseAnswers((prev) => ({ ...prev, [ex.id]: e.target.value }))
                      }
                      placeholder="Write your reasoning before revealing the solution…"
                    />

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
                          <HelpCircle size={13} />
                          Show hint ({hintCount}/{ex.hints.length})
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
                          <CheckCircle2 size={13} />
                          Compare with grounded solution
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn-ghost btn-xs"
                          onClick={() =>
                            setCheckedExercises((prev) => ({ ...prev, [ex.id]: false }))
                          }
                        >
                          <RotateCcw size={13} />
                          Hide solution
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
                                <Volume2 size={12} />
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
        <h3>Private Student Mastery</h3>
        <p className="muted-meta">
          Scoped strictly to your workspace. Ordering adapts to prerequisite gaps without altering
          course facts.
        </p>

        <div className="mastery-rows">
          {sortedMastery.map((item) => {
            const pct = Math.round(item.mastery * 100);
            const isDue =
              pct < 70 || (item.dueAt && nowMs !== null ? Date.parse(item.dueAt) <= nowMs : !item.dueAt);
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
          })}
        </div>
      </aside>
    </div>
  );
}
