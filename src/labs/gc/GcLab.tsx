import { useState } from "react";
import { CodeSyncPane } from "../../components/CodeSyncPane";
import { GuidedStoryBar } from "../../components/GuidedStoryBar";
import type { GuidedStep } from "../types";
import {
  computeReachableFromRoots,
  createInitialHeap,
  runMarkPhase,
  runSweepPhase,
  toggleRootRef,
} from "./engine";
import { GC_PHASE_LINES, GC_REFERENCE_SOURCE } from "./reference";

const GC_STORY: GuidedStep[] = [
  {
    title: "Notice the unreachable reference cycle (E <-> F)",
    explanation:
      "OrphanNode1 (E) and OrphanNode2 (F) point to each other—simple reference counting fails to free cycles, while Mark-and-Sweep catches them.",
    actionLabel: "Mark from Roots",
  },
  {
    title: "Sweep reclaims only unmarked cyclic garbage",
    explanation:
      "After DFS marks everything reachable from Stack Roots (A, B, C, D), Sweep frees E and F while leaving live objects untouched.",
    actionLabel: "Run Sweep",
  },
  {
    title: "Break It: Sweep Without Scanning Roots",
    explanation:
      "If the Mark phase skips stack roots, every live object stays unmarked—Sweep frees active objects and creates fatal dangling pointers!",
    actionLabel: "Inject Skip-Mark Bug & Sweep",
  },
  {
    title: "Fix It: Restore DFS Root Marking",
    explanation:
      "Running `markFromRoots(roots)` before `sweep(heap)` protects 100% of reachable objects and safely reclaims cycles.",
    actionLabel: "Apply Fix & Reset Heap",
  },
];

export function GcLab({ onSolved }: { onSolved?: () => void }) {
  const [heap, setHeap] = useState(() => createInitialHeap(false));
  const [storyStep, setStoryStep] = useState(0);

  const reachable = computeReachableFromRoots(heap);
  const phaseMeta = GC_PHASE_LINES[heap.lastPhase];

  const runStoryStep = (idx: number) => {
    setStoryStep(idx);
    if (idx === 0) {
      setHeap(runMarkPhase(createInitialHeap(false)));
    } else if (idx === 1) {
      setHeap(runSweepPhase(runMarkPhase(createInitialHeap(false))));
    } else if (idx === 2) {
      const broken = createInitialHeap(true);
      setHeap(runSweepPhase(runMarkPhase(broken)));
    } else if (idx === 3) {
      setHeap(runSweepPhase(runMarkPhase(createInitialHeap(false))));
      onSolved?.();
    }
  };

  const handleApplyUserLine = (editedLine: string): string | null => {
    const trimmed = editedLine.trim();
    if (trimmed.startsWith("//") || trimmed.length === 0) {
      setHeap(runSweepPhase(runMarkPhase(createInitialHeap(true))));
      return null;
    }
    if (/^markFromRoots\s*\(\s*roots\s*\)\s*;?$/.test(trimmed)) {
      setHeap(runSweepPhase(runMarkPhase(createInitialHeap(false))));
      onSolved?.();
      return null;
    }
    return "Call `markFromRoots(roots);` before `sweep(heap)` to scan live stack roots.";
  };

  const breakFix = {
    broken: heap.skipMarkBug || heap.liveObjectsCorrupted > 0,
    title: "Premature Sweep (Use-After-Free Corruption)",
    symptom:
      heap.liveObjectsCorrupted > 0
        ? `HEAP CORRUPTED: Freed ${heap.liveObjectsCorrupted} live reachable object(s)!`
        : "markFromRoots() is skipped—running Sweep will destroy live objects!",
    hint: "DFS marking from stack roots protects all live reachable graphs while collecting unreachable cycles.",
    brokenLine: 28,
    brokenCode: "  // BUG: skipped markFromRoots(roots);",
    fixedCode: "  markFromRoots(roots);",
    passed: !heap.skipMarkBug && heap.liveObjectsCorrupted === 0,
    metricLabel: `reclaimed=${heap.reclaimedCount} · live_corrupted=${heap.liveObjectsCorrupted}`,
  };

  return (
    <div className="lab-stack">
      <GuidedStoryBar
        steps={GC_STORY}
        currentIndex={storyStep}
        onSelectStep={setStoryStep}
        onRunStepAction={runStoryStep}
      />

      <div className="lab-grid">
        <section className="visual-pane">
          <div className="controls-bar">
            <div className="input-row">
              <button
                type="button"
                className="btn-primary"
                onClick={() => setHeap((h) => runMarkPhase(h))}
              >
                1. Mark from Roots
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setHeap((h) => runSweepPhase(h))}
              >
                2. Sweep Unmarked
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setHeap((h) => createInitialHeap(h.skipMarkBug))}
              >
                Reset Heap
              </button>
              <span className="muted-sm">Click Root badges (A / B) to attach or drop references</span>
            </div>
          </div>

          <div className="raft-canvas-card">
            <div className="card-head">
              <h3>Object Heap Graph (Roots: {heap.roots.join(", ") || "none"})</h3>
              <div className="pill-wrap" style={{ marginTop: 0 }}>
                {["A", "B"].map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={`chip ${heap.roots.includes(r) ? "is-selected" : ""}`}
                    onClick={() => setHeap((h) => toggleRootRef(h, r))}
                  >
                    Root → {r}
                  </button>
                ))}
              </div>
            </div>

            <svg viewBox="0 0 470 385" className="raft-svg">
              {/* Root box */}
              <rect x={155} y={14} width={170} height={36} rx={8} fill="#171f2e" stroke="#38bdf8" />
              <text x={240} y={37} textAnchor="middle" fill="#e6edf3" fontSize="13" fontWeight="700">
                Stack Roots ({heap.roots.join(", ") || "empty"})
              </text>

              {heap.roots.map((rid) => {
                const target = heap.objects[rid];
                if (!target) return null;
                return (
                  <line
                    key={`root-${rid}`}
                    x1={240}
                    y1={50}
                    x2={target.x}
                    y2={target.y - 26}
                    stroke="#38bdf8"
                    strokeWidth="2"
                  />
                );
              })}

              {/* Object references */}
              {Object.values(heap.objects).map((obj) =>
                obj.refs.map((cid) => {
                  const child = heap.objects[cid];
                  if (!child || obj.freed) return null;
                  return (
                    <line
                      key={`${obj.id}->${cid}`}
                      x1={obj.x}
                      y1={obj.y}
                      x2={child.x}
                      y2={child.y}
                      stroke="rgba(148,163,184,0.45)"
                      strokeWidth="1.6"
                      strokeDasharray={reachable.has(obj.id) ? undefined : "4 4"}
                    />
                  );
                }),
              )}

              {/* Heap object nodes */}
              {Object.values(heap.objects).map((obj) => {
                const stroke = obj.freed
                  ? "#f85149"
                  : obj.marked
                    ? "#3fb950"
                    : reachable.has(obj.id)
                      ? "#38bdf8"
                      : "#f59e0b";
                return (
                  <g key={obj.id} opacity={obj.freed ? 0.35 : 1}>
                    <rect
                      x={obj.x - 54}
                      y={obj.y - 24}
                      width={108}
                      height={48}
                      rx={9}
                      fill="#0b0f17"
                      stroke={stroke}
                      strokeWidth={2.2}
                    />
                    <text x={obj.x} y={obj.y - 4} textAnchor="middle" fill="#e6edf3" fontSize="12" fontWeight="700">
                      {obj.id}: {obj.label}
                    </text>
                    <text x={obj.x} y={obj.y + 14} textAnchor="middle" fill={stroke} fontSize="10">
                      {obj.freed ? "FREED" : obj.marked ? "marked" : reachable.has(obj.id) ? "live" : "unreachable"}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        <CodeSyncPane
          filename="mark_sweep_gc.ts"
          source={GC_REFERENCE_SOURCE}
          activeLines={phaseMeta.lines}
          stepLabel={phaseMeta.label}
          breakFix={breakFix}
          onToggleBreakFix={() => setHeap((h) => createInitialHeap(!h.skipMarkBug))}
          onApplyUserLine={handleApplyUserLine}
          onChallengeSolved={onSolved}
        />
      </div>
    </div>
  );
}
