import { useMemo, useState } from "react";
import { CodeSyncPane } from "../../components/CodeSyncPane";
import { GuidedStoryBar } from "../../components/GuidedStoryBar";
import { evalSafeExpr } from "../codePatch";
import type { GuidedStep } from "../types";
import { benchmarkHnsw, getLayerEdges, HNSW_POINTS, searchHnsw, type HnswPhase } from "./engine";
import { HNSW_PHASE_LINES, HNSW_REFERENCE_SOURCE } from "./reference";

const HNSW_STORY: GuidedStep[] = [
  {
    title: "Skip-list highways across vector space",
    explanation:
      "Instead of scanning all 16 vectors, HNSW starts at sparse Layer 2 highways and zooms down into dense Layer 0—cutting distance checks sharply.",
    actionLabel: "Query (60, 58)",
  },
  {
    title: "Click anywhere on the 2D vector canvas",
    explanation:
      "Move the query point near (52, 62) to watch the upper-layer highway descend through V4 before scanning Layer 0.",
    actionLabel: "Query Tricky Point (52, 62)",
  },
  {
    title: "Break It: Restrict Beam to efSearch = 1",
    explanation:
      "At (52, 62), shrinking beam width to 1 traps Layer 0 search in a local minimum (V4 instead of true nearest neighbor V12)!",
    actionLabel: "Inject efSearch = 1 Bug",
  },
  {
    title: "Fix It: Expand Beam (efSearch = 5)",
    explanation:
      "Keeping a wider priority queue (`efSearch = 5`) explores adjacent bridges and recovers 100% Recall@1 while still skipping over half the vectors.",
    actionLabel: "Apply Fix",
  },
];

export function HnswLab({ onSolved }: { onSolved?: () => void }) {
  const [query, setQuery] = useState({ x: 52, y: 62 });
  const [efSearch, setEfSearch] = useState(5);
  const [greedyBug, setGreedyBug] = useState(false);
  const [activeLayer, setActiveLayer] = useState<number>(0);
  const [phase, setPhase] = useState<HnswPhase>("beam");
  const [storyStep, setStoryStep] = useState(0);

  const res = useMemo(
    () => searchHnsw(query.x, query.y, efSearch, greedyBug),
    [query, efSearch, greedyBug],
  );
  const bench = useMemo(
    () => benchmarkHnsw(efSearch, greedyBug),
    [efSearch, greedyBug],
  );

  const edges = useMemo(() => getLayerEdges(activeLayer), [activeLayer]);
  const visitedSet = new Set(res.visitedIds);

  const runStoryStep = (idx: number) => {
    setStoryStep(idx);
    if (idx === 0) {
      setQuery({ x: 60, y: 58 });
      setEfSearch(5);
      setGreedyBug(false);
      setActiveLayer(0);
      setPhase("topLayer");
    } else if (idx === 1) {
      setQuery({ x: 52, y: 62 });
      setEfSearch(5);
      setGreedyBug(false);
      setPhase("descend");
    } else if (idx === 2) {
      setQuery({ x: 52, y: 62 });
      setGreedyBug(true);
      setPhase("beam");
    } else if (idx === 3) {
      setGreedyBug(false);
      setEfSearch(5);
      setPhase("result");
      onSolved?.();
    }
  };

  const phaseMeta = HNSW_PHASE_LINES[phase];

  const handleApplyUserLine = (editedLine: string): string | null => {
    try {
      const val = Math.round(Number(evalSafeExpr(editedLine, { efSearch })));
      if (!Number.isFinite(val) || val < 1 || val > 16) {
        return "Beam width must be an integer between 1 and 16 (e.g. `Math.max(1, efSearch)`).";
      }
      setEfSearch(val);
      setGreedyBug(val <= 1);
      if (val >= 4) onSolved?.();
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : "Invalid expression";
    }
  };

  const breakFix = {
    broken: greedyBug,
    title: "Greedy Local-Minimum Trap (efSearch = 1)",
    symptom: res.exactMatch
      ? "efSearch=1 forced a narrow greedy walk—move query to (52, 62) to observe a Recall@1 miss!"
      : `Recall@1 MISS: HNSW returned ${HNSW_POINTS[res.bestId].label} instead of true nearest ${HNSW_POINTS[res.exactBestId].label}!`,
    hint: "Setting efSearch >= 4 keeps multiple candidate paths alive in Layer 0 so search escapes local minima.",
    brokenLine: 20,
    brokenCode: "  const beam = 1; // BUG: single-beam greedy walk traps in local minima",
    fixedCode: "  const beam = Math.max(1, efSearch);",
    passed: !greedyBug && res.exactMatch,
    metricLabel: `25-query Recall@1=${bench.recallAt1Pct}% · avg_evals=${bench.avgEvals}/${HNSW_POINTS.length} (${bench.speedup}x) · ef=${res.efUsed}`,
  };

  return (
    <div className="lab-stack">
      <GuidedStoryBar
        steps={HNSW_STORY}
        currentIndex={storyStep}
        onSelectStep={setStoryStep}
        onRunStepAction={runStoryStep}
      />

      <div className="lab-grid">
        <section className="visual-pane">
          <div className="controls-bar">
            <div className="input-row">
              <div className="stepper-row" style={{ marginBottom: 0 }}>
                {[2, 1, 0].map((l) => (
                  <button
                    key={l}
                    type="button"
                    className={`step-btn ${activeLayer === l ? "is-active" : ""}`}
                    onClick={() => setActiveLayer(l)}
                  >
                    Layer {l} {l === 2 ? "(Highways)" : l === 0 ? "(Dense)" : "(Mid)"}
                  </button>
                ))}
              </div>

              <label className="field">
                <span>efSearch = {efSearch}</span>
                <input
                  type="range"
                  min={1}
                  max={8}
                  value={efSearch}
                  onChange={(e) => setEfSearch(Number(e.target.value))}
                />
              </label>

              <span className="muted-sm">
                Query: ({query.x}, {query.y}) · Distance evals:{" "}
                <strong>
                  {res.distanceEvals}/{HNSW_POINTS.length}
                </strong>
              </span>
            </div>
          </div>

          <div className="raft-canvas-card">
            <div className="card-head">
              <h3>Click anywhere in 2D space to move Query vector Q</h3>
              <span className="muted-sm">
                Returned: <strong>{HNSW_POINTS[res.bestId].label}</strong>{" "}
                {res.exactMatch ? "(Exact Match)" : `(Missed ${HNSW_POINTS[res.exactBestId].label})`}
              </span>
            </div>

            <svg
              viewBox="0 0 100 100"
              className="hnsw-svg"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
                const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
                setQuery({ x: Math.max(4, Math.min(96, x)), y: Math.max(4, Math.min(96, y)) });
              }}
            >
              {edges.map(([u, v], idx) => (
                <line
                  key={`e-${idx}`}
                  x1={HNSW_POINTS[u].x}
                  y1={HNSW_POINTS[u].y}
                  x2={HNSW_POINTS[v].x}
                  y2={HNSW_POINTS[v].y}
                  stroke="rgba(148, 163, 184, 0.25)"
                  strokeWidth="0.5"
                />
              ))}

              {res.pathEdges.map((pe, idx) => (
                <line
                  key={`pe-${idx}`}
                  x1={HNSW_POINTS[pe.from].x}
                  y1={HNSW_POINTS[pe.from].y}
                  x2={HNSW_POINTS[pe.to].x}
                  y2={HNSW_POINTS[pe.to].y}
                  stroke={pe.layer === 0 ? "#38bdf8" : "#f59e0b"}
                  strokeWidth="1.2"
                />
              ))}

              {HNSW_POINTS.map((p) => {
                const visibleOnLayer = p.maxLayer >= activeLayer;
                const isBest = p.id === res.bestId;
                const isExact = p.id === res.exactBestId;
                const visited = visitedSet.has(p.id);
                const fill = isBest
                  ? "#3fb950"
                  : isExact && !res.exactMatch
                    ? "#f85149"
                    : visited
                      ? "#38bdf8"
                      : "#334155";
                return (
                  <g key={p.id} opacity={visibleOnLayer ? 1 : 0.25}>
                    <circle cx={p.x} cy={p.y} r={isBest || isExact ? 2.8 : 2.1} fill={fill} />
                    <text x={p.x + 2.6} y={p.y + 1} fill="#cbd5e1" fontSize="3.1">
                      {p.label}
                    </text>
                  </g>
                );
              })}

              {/* Query marker */}
              <circle cx={query.x} cy={query.y} r={2.8} fill="none" stroke="#f43f5e" strokeWidth="1.1" />
              <text x={query.x + 3} y={query.y - 2} fill="#fb7185" fontSize="3.5" fontWeight="700">
                Q
              </text>
            </svg>
          </div>
        </section>

        <CodeSyncPane
          filename="hnsw_search.ts"
          source={HNSW_REFERENCE_SOURCE}
          activeLines={phaseMeta.lines}
          stepLabel={phaseMeta.label}
          breakFix={breakFix}
          onToggleBreakFix={() => setGreedyBug((b) => !b)}
          onApplyUserLine={handleApplyUserLine}
          onChallengeSolved={onSolved}
        />
      </div>
    </div>
  );
}
