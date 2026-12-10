import { useMemo, useState } from "react";
import { CodeSyncPane } from "../../components/CodeSyncPane";
import { GuidedStoryBar } from "../../components/GuidedStoryBar";
import { evalSafeExpr } from "../codePatch";
import type { GuidedStep } from "../types";
import { reconcileList, type TodoItem, type VdomPhase } from "./engine";
import { VDOM_PHASE_LINES, VDOM_REFERENCE_SOURCE } from "./reference";

const INITIAL_ITEMS: TodoItem[] = [
  { id: "t1", title: "Design API", draftNote: "use REST v2" },
  { id: "t2", title: "Write tests", draftNote: "cover edge cases" },
  { id: "t3", title: "Ship release", draftNote: "tag v0.2.0" },
];

const VDOM_STORY: GuidedStep[] = [
  {
    title: "Each row owns local DOM state (like an <input>)",
    explanation:
      "Before reordering, 'Design API' holds note 'use REST v2' and 'Write tests' holds 'cover edge cases'.",
    actionLabel: "Reset List",
  },
  {
    title: "Prepend a new item at index 0 with stable keys",
    explanation:
      "With `key = item.id`, VDOM mounts 1 new DOM node for 'Urgent Fix' and shifts existing nodes cleanly—every note stays on its owner.",
    actionLabel: "Prepend 'Urgent Fix'",
  },
  {
    title: "Break It: Switch to key = String(idx)",
    explanation:
      "Using array index as key makes index 0 ('Urgent Fix') steal DOM node #0's old input state ('use REST v2')—corrupting every shifted row!",
    actionLabel: "Inject key={idx} Bug",
  },
  {
    title: "Fix It: Restore key = item.id",
    explanation:
      "Keying by stable `item.id` aligns DOM nodes by identity instead of position—0 state mismatches!",
    actionLabel: "Apply Fix",
  },
];

export function VdomLab({ onSolved }: { onSolved?: () => void }) {
  const [nextItems, setNextItems] = useState<TodoItem[]>(() => [
    { id: "t0", title: "Urgent Fix", draftNote: "empty" },
    ...INITIAL_ITEMS,
  ]);
  const [useIndexKeyBug, setUseIndexKeyBug] = useState(false);
  const [phase, setPhase] = useState<VdomPhase>("reconcile");
  const [storyStep, setStoryStep] = useState(1);

  const result = useMemo(
    () => reconcileList(INITIAL_ITEMS, nextItems, useIndexKeyBug),
    [nextItems, useIndexKeyBug],
  );

  const runStoryStep = (idx: number) => {
    setStoryStep(idx);
    if (idx === 0) {
      setUseIndexKeyBug(false);
      setNextItems(INITIAL_ITEMS);
      setPhase("oldTree");
    } else if (idx === 1) {
      setUseIndexKeyBug(false);
      setNextItems([
        { id: "t0", title: "Urgent Fix", draftNote: "empty" },
        ...INITIAL_ITEMS,
      ]);
      setPhase("reconcile");
    } else if (idx === 2) {
      setNextItems([
        { id: "t0", title: "Urgent Fix", draftNote: "empty" },
        ...INITIAL_ITEMS,
      ]);
      setUseIndexKeyBug(true);
      setPhase("keyMap");
    } else if (idx === 3) {
      setUseIndexKeyBug(false);
      setPhase("commit");
      onSolved?.();
    }
  };

  const handleApplyUserLine = (editedLine: string): string | null => {
    try {
      const k1 = String(evalSafeExpr(editedLine, { item: { id: "t1" }, idx: 0 }));
      const k2 = String(evalSafeExpr(editedLine, { item: { id: "t1" }, idx: 1 }));
      const usesIdx = k1 !== k2;
      setUseIndexKeyBug(usesIdx);
      if (!usesIdx && k1 === "t1") {
        onSolved?.();
      }
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : "Invalid key expression";
    }
  };

  const phaseMeta = VDOM_PHASE_LINES[phase];

  const breakFix = {
    broken: useIndexKeyBug,
    title: "Array-Index Key State Corruption (key={idx})",
    symptom:
      result.stateMismatches > 0
        ? `STATE CORRUPTED on ${result.stateMismatches} row(s): shifted items inherited the wrong DOM input state!`
        : "Using key={idx} — click 'Prepend Row' or 'Reverse Order' to watch state bind to the wrong rows!",
    hint: "Using stable `item.id` lets the reconciler move existing DOM nodes without mixing up local component state.",
    brokenLine: 11,
    brokenCode: "    const key = String(idx); // BUG: binds state to slot, not identity",
    fixedCode: "    const key = item.id;",
    passed: !useIndexKeyBug && result.stateMismatches === 0,
    metricLabel: `creates=${result.domCreates} · moves=${result.domMoves} · state_mismatches=${result.stateMismatches}`,
  };

  const maxRows = Math.max(INITIAL_ITEMS.length, result.rows.length);
  const svgH = maxRows * 64 + 34;

  return (
    <div className="lab-stack">
      <GuidedStoryBar
        steps={VDOM_STORY}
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
                onClick={() =>
                  setNextItems([
                    { id: `t-${Date.now() % 100}`, title: "New Task", draftNote: "fresh" },
                    ...nextItems,
                  ])
                }
              >
                Prepend Row
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setNextItems([...nextItems].reverse())}
              >
                Reverse Order
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setNextItems(nextItems.filter((_, i) => i !== 1))}
              >
                Remove 2nd Row
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setNextItems(INITIAL_ITEMS)}
              >
                Reset
              </button>
            </div>
          </div>

          <div className="raft-canvas-card">
            <div className="card-head">
              <h3>DOM Identity Mapping (Before → After Reconciliation)</h3>
              <span className="muted-sm">
                Mismatches: <strong>{result.stateMismatches}</strong> · Creates: {result.domCreates} · Moves: {result.domMoves}
              </span>
            </div>

            <svg viewBox={`0 0 560 ${svgH}`} className="vdom-svg">
              <text x="16" y="18" fill="#8b9bb4" fontSize="11" fontWeight="700">
                BEFORE (Mounted DOM)
              </text>
              <text x="346" y="18" fill="#8b9bb4" fontSize="11" fontWeight="700">
                AFTER (Reconciled DOM)
              </text>

              {/* Mapping Bezier curves */}
              {result.rows.map((row) => {
                const prevIdx = INITIAL_ITEMS.findIndex(
                  (it, i) => (useIndexKeyBug ? String(i) : it.id) === row.domKey,
                );
                if (prevIdx === -1) return null;
                const y1 = 56 + prevIdx * 64;
                const y2 = 56 + row.index * 64;
                const stroke = row.corrupted ? "#f85149" : row.op === "MOVE" ? "#38bdf8" : "#3fb950";
                return (
                  <path
                    key={`curve-${row.index}-${row.domKey}`}
                    d={`M 216 ${y1} C 280 ${y1}, 280 ${y2}, 344 ${y2}`}
                    fill="none"
                    stroke={stroke}
                    strokeWidth="2.2"
                  />
                );
              })}

              {/* Before nodes */}
              {INITIAL_ITEMS.map((item, i) => {
                const y = 32 + i * 64;
                const k = useIndexKeyBug ? String(i) : item.id;
                return (
                  <g key={`before-${item.id}`} transform={`translate(16, ${y})`}>
                    <rect width="200" height="48" rx="8" fill="#121824" stroke="#253044" />
                    <text x="10" y="19" fill="#e6edf3" fontSize="11.5" fontWeight="700">
                      [{k}] {item.title}
                    </text>
                    <text x="10" y="36" fill="#8b9bb4" fontSize="10">
                      state: "{item.draftNote}"
                    </text>
                  </g>
                );
              })}

              {/* After nodes */}
              {result.rows.map((row) => {
                const y = 32 + row.index * 64;
                const stroke = row.corrupted ? "#f85149" : row.op === "CREATE" ? "#f59e0b" : "#3fb950";
                return (
                  <g key={`after-${row.index}-${row.renderedTitle}`} transform={`translate(344, ${y})`}>
                    <rect width="200" height="48" rx="8" fill="#121824" stroke={stroke} strokeWidth="1.8" />
                    <text x="10" y="19" fill="#e6edf3" fontSize="11.5" fontWeight="700">
                      [{row.domKey}] {row.renderedTitle}
                    </text>
                    <text x="10" y="36" fill={row.corrupted ? "#ff938b" : "#8b9bb4"} fontSize="10">
                      {row.op} · "{row.boundDraftNote}"
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        <CodeSyncPane
          filename="vdom_reconcile.ts"
          source={VDOM_REFERENCE_SOURCE}
          activeLines={phaseMeta.lines}
          stepLabel={phaseMeta.label}
          breakFix={breakFix}
          onToggleBreakFix={() => setUseIndexKeyBug((b) => !b)}
          onApplyUserLine={handleApplyUserLine}
          onChallengeSolved={onSolved}
        />
      </div>
    </div>
  );
}
