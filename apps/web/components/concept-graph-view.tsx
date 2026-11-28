"use client";

import type {
  Concept,
  ConceptEdge,
  EvidenceReference,
  MasteryState,
} from "@note-kb/contracts";
import { AlertCircle, ArrowRight, Eye, EyeOff, Network, Volume2 } from "lucide-react";
import { useMemo, useState } from "react";

type ConceptGraphViewProps = {
  concepts: Concept[];
  edges: ConceptEdge[];
  mastery: MasteryState[];
  onCitationClick: (citation: EvidenceReference) => void;
};

type PositionedNode = {
  concept: Concept;
  x: number;
  y: number;
  rank: number;
};

const NODE_W = 196;
const NODE_H = 68;
const COL_GAP = 92;
const ROW_GAP = 36;
const PAD_X = 44;
const PAD_Y = 44;

function computeLayeredLayout(concepts: Concept[], edges: ConceptEdge[]) {
  if (concepts.length === 0) {
    return { nodes: [] as PositionedNode[], width: 640, height: 320 };
  }

  const byId = new Map(concepts.map((c) => [c.id, c]));
  const inDegree = new Map(concepts.map((c) => [c.id, 0]));
  const outgoing = new Map<string, string[]>(concepts.map((c) => [c.id, []]));

  for (const edge of edges) {
    if (!byId.has(edge.sourceConceptId) || !byId.has(edge.targetConceptId)) continue;
    inDegree.set(edge.targetConceptId, (inDegree.get(edge.targetConceptId) ?? 0) + 1);
    outgoing.get(edge.sourceConceptId)?.push(edge.targetConceptId);
  }

  // Kahn's longest-path rank assignment with cycle fallback
  const rank = new Map<string, number>();
  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      rank.set(id, 0);
      queue.push(id);
    }
  }

  const remaining = new Map(inDegree);
  while (queue.length > 0) {
    const u = queue.shift()!;
    const r = rank.get(u) ?? 0;
    for (const v of outgoing.get(u) ?? []) {
      rank.set(v, Math.max(rank.get(v) ?? 0, r + 1));
      const nextDeg = (remaining.get(v) ?? 1) - 1;
      remaining.set(v, nextDeg);
      if (nextDeg === 0) queue.push(v);
    }
  }

  for (const c of concepts) {
    if (!rank.has(c.id)) rank.set(c.id, 0);
  }

  const columns = new Map<number, Concept[]>();
  let maxRank = 0;
  for (const c of concepts) {
    const r = rank.get(c.id) ?? 0;
    maxRank = Math.max(maxRank, r);
    const col = columns.get(r) ?? [];
    col.push(c);
    columns.set(r, col);
  }

  const maxRows = Math.max(1, ...[...columns.values()].map((col) => col.length));
  const totalHeight = Math.max(320, PAD_Y * 2 + maxRows * NODE_H + (maxRows - 1) * ROW_GAP);
  const totalWidth = Math.max(
    640,
    PAD_X * 2 + (maxRank + 1) * NODE_W + maxRank * COL_GAP,
  );

  const nodes: PositionedNode[] = [];
  for (let colIdx = 0; colIdx <= maxRank; colIdx += 1) {
    const col = columns.get(colIdx) ?? [];
    const colSpanH = col.length * NODE_H + Math.max(0, col.length - 1) * ROW_GAP;
    const startY = Math.round((totalHeight - colSpanH) / 2);
    col.forEach((concept, rowIdx) => {
      nodes.push({
        concept,
        rank: colIdx,
        x: PAD_X + colIdx * (NODE_W + COL_GAP),
        y: startY + rowIdx * (NODE_H + ROW_GAP),
      });
    });
  }

  return { nodes, width: totalWidth, height: totalHeight };
}

export function ConceptGraphView({
  concepts,
  edges,
  mastery,
  onCitationClick,
}: ConceptGraphViewProps) {
  const [showMasteryOverlay, setShowMasteryOverlay] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(concepts[0]?.id ?? null);

  const masteryById = useMemo(
    () => new Map(mastery.map((m) => [m.conceptId, m])),
    [mastery],
  );

  const layout = useMemo(() => computeLayeredLayout(concepts, edges), [concepts, edges]);
  const nodeById = useMemo(
    () => new Map(layout.nodes.map((n) => [n.concept.id, n])),
    [layout.nodes],
  );

  const selectedNode = (selectedId ? nodeById.get(selectedId) : null) ?? layout.nodes[0] ?? null;
  const selectedMastery = selectedNode
    ? masteryById.get(selectedNode.concept.id)
    : undefined;

  if (concepts.length === 0) {
    return (
      <div className="empty-panel-state">
        <Network size={28} aria-hidden="true" />
        <h2>Course concept graph is empty</h2>
        <p>Process a lecture in this course to extract concepts and prerequisite relationships.</p>
      </div>
    );
  }

  const incomingEdges = selectedNode
    ? edges.filter((e) => e.targetConceptId === selectedNode.concept.id)
    : [];
  const outgoingEdges = selectedNode
    ? edges.filter((e) => e.sourceConceptId === selectedNode.concept.id)
    : [];

  return (
    <div className="graph-workspace">
      <div className="graph-main">
        <header className="graph-toolbar">
          <div>
            <strong>Course Knowledge Graph</strong>
            <span className="muted-meta">
              {" "}
              · {concepts.length} concepts · {edges.length} directed relations
            </span>
          </div>
          <button
            type="button"
            className="btn-secondary btn-xs"
            onClick={() => setShowMasteryOverlay((v) => !v)}
          >
            {showMasteryOverlay ? (
              <EyeOff size={13} aria-hidden="true" />
            ) : (
              <Eye size={13} aria-hidden="true" />
            )}
            <span>
              {showMasteryOverlay ? "Hide private mastery overlay" : "Show private mastery overlay"}
            </span>
          </button>
        </header>

        <div className="graph-svg-scroll">
          <svg
            width={layout.width}
            height={layout.height}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            role="region"
            aria-label="Course prerequisite and concept graph"
          >
            <defs>
              <marker
                id="graph-arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--ink-muted)" />
              </marker>
            </defs>

            {edges.map((edge) => {
              const src = nodeById.get(edge.sourceConceptId);
              const dst = nodeById.get(edge.targetConceptId);
              if (!src || !dst) return null;

              const x1 = src.x + NODE_W;
              const y1 = src.y + NODE_H / 2;
              const x2 = dst.x;
              const y2 = dst.y + NODE_H / 2;
              const midX = (x1 + x2) / 2;
              const isRelated =
                selectedNode?.concept.id === edge.sourceConceptId ||
                selectedNode?.concept.id === edge.targetConceptId;

              return (
                <g key={edge.id}>
                  <path
                    d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                    className={`graph-edge-path ${isRelated ? "is-related" : ""}`}
                    strokeWidth={isRelated ? 2.2 : 1.4}
                    markerEnd="url(#graph-arrow)"
                  />
                  <text
                    x={midX}
                    y={(y1 + y2) / 2 - 6}
                    textAnchor="middle"
                    className="graph-edge-label"
                  >
                    {edge.kind.replace(/_/g, " ").toLowerCase()}
                  </text>
                </g>
              );
            })}

            {layout.nodes.map(({ concept, x, y }) => {
              const state = masteryById.get(concept.id);
              const score = state?.mastery ?? concept.mastery ?? 0.5;
              const pct = Math.round(score * 100);
              const isSelected = selectedNode?.concept.id === concept.id;

              let baseRectClass = "graph-node-rect-default";
              if (showMasteryOverlay && (state || concept.mastery !== undefined)) {
                if (pct >= 80) {
                  baseRectClass = "graph-node-rect-high";
                } else if (pct >= 60) {
                  baseRectClass = "graph-node-rect-mid";
                } else {
                  baseRectClass = "graph-node-rect-low";
                }
              }

              return (
                <g
                  key={concept.id}
                  transform={`translate(${x}, ${y})`}
                  className="graph-node-group"
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-label={`${concept.label}, ${concept.kind.replace(/_/g, " ")}`}
                  onClick={() => setSelectedId(concept.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedId(concept.id);
                    }
                  }}
                >
                  <rect
                    width={NODE_W}
                    height={NODE_H}
                    rx={8}
                    className={`${baseRectClass} ${isSelected ? "graph-node-rect-selected" : ""}`}
                    strokeWidth={isSelected ? 2.4 : 1.5}
                  />
                  <text x={12} y={24} className="graph-node-kind">
                    {concept.kind.replace(/_/g, " ")}
                  </text>
                  <text x={12} y={44} className="graph-node-title">
                    {concept.label.length > 23
                      ? `${concept.label.slice(0, 22)}...`
                      : concept.label}
                  </text>
                  {showMasteryOverlay && (
                    <text x={NODE_W - 12} y={24} textAnchor="end" className="graph-node-score">
                      {pct}%
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {selectedNode && (
        <aside className="graph-inspector">
          <span className="block-kicker">{selectedNode.concept.kind.replace(/_/g, " ")}</span>
          <h2>{selectedNode.concept.label}</h2>
          <p>{selectedNode.concept.description}</p>

          {showMasteryOverlay && selectedMastery && (
            <div className="inspector-mastery-card">
              <div className="mastery-bar-header">
                <span>Private mastery</span>
                <strong>{Math.round(selectedMastery.mastery * 100)}%</strong>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${Math.round(selectedMastery.mastery * 100)}%` }}
                />
              </div>
              {selectedMastery.prerequisiteGapIds.length > 0 && (
                <p className="prereq-gap-alert">
                  <AlertCircle size={13} aria-hidden="true" />
                  <span>
                    Prerequisite gap:{" "}
                    {selectedMastery.prerequisiteGapIds
                      .map((id) => nodeById.get(id)?.concept.label ?? id)
                      .join(", ")}
                  </span>
                </p>
              )}
              {selectedMastery.commonErrors.length > 0 && (
                <div className="common-errors-note">
                  <strong>Tracked error pattern:</strong>
                  <ul>
                    {selectedMastery.commonErrors.map((err) => (
                      <li key={err}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {incomingEdges.length > 0 && (
            <div className="inspector-section">
              <h3>Incoming relations</h3>
              <ul>
                {incomingEdges.map((edge) => {
                  const src = nodeById.get(edge.sourceConceptId)?.concept;
                  return (
                    <li key={edge.id}>
                      <button
                        type="button"
                        className="link-inline"
                        onClick={() => setSelectedId(edge.sourceConceptId)}
                      >
                        {src?.label ?? edge.sourceConceptId}
                      </button>{" "}
                      <small>({edge.kind.replace(/_/g, " ").toLowerCase()})</small>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {outgoingEdges.length > 0 && (
            <div className="inspector-section">
              <h3>Unlocks and Outgoing</h3>
              <ul>
                {outgoingEdges.map((edge) => {
                  const dst = nodeById.get(edge.targetConceptId)?.concept;
                  return (
                    <li key={edge.id}>
                      <small>{edge.kind.replace(/_/g, " ").toLowerCase()}</small>{" "}
                      <ArrowRight size={12} aria-hidden="true" style={{ verticalAlign: "middle" }} />{" "}
                      <button
                        type="button"
                        className="link-inline"
                        onClick={() => setSelectedId(edge.targetConceptId)}
                      >
                        {dst?.label ?? edge.targetConceptId}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {selectedNode.concept.evidence.length > 0 && (
            <div className="inspector-section">
              <h3>Source moments</h3>
              <div className="inspector-citations">
                {selectedNode.concept.evidence.map((cite) => (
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
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
