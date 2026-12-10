import { useMemo, useState } from "react";
import { CodeSyncPane } from "../../components/CodeSyncPane";
import { GuidedStoryBar } from "../../components/GuidedStoryBar";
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
      "With `key = item.id`, React/VDOM mounts 1 new DOM node for 'Urgent Fix' and shifts the existing nodes cleanly—every note stays on its owner.",
    actionLabel: "Prepend 'Urgent Fix'",
  },
  {
    title: "Break It: Switch to key = index",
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

  const phaseMeta = VDOM_PHASE_LINES[phase];

  const breakFix = {
    broken: useIndexKeyBug,
    title: "Array-Index Key State Corruption (key={idx})",
    symptom:
      result.stateMismatches > 0
        ? `STATE CORRUPTED on ${result.stateMismatches} row(s): shifted items inherited the wrong DOM input state!`
        : "Using key={idx} — click 'Prepend Item' or 'Reverse' to watch state bind to the wrong rows!",
    hint: "Using stable `item.id` lets the reconciler move existing DOM nodes without mixing up local component state.",
    brokenLine: 11,
    brokenCode: "    const key = String(idx); // BUG: binds state to array slot, not item",
    fixedCode: "    const key = item.id;",
    passed: !useIndexKeyBug && result.stateMismatches === 0,
    metricLabel: `creates=${result.domCreates} · moves=${result.domMoves} · state_mismatches=${result.stateMismatches}`,
  };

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

          <div className="inspector-split" style={{ marginTop: 0 }}>
            <div className="sub-card">
              <h4>Before (Initial Mounted DOM)</h4>
              <div className="dag-list" style={{ marginTop: 8 }}>
                {INITIAL_ITEMS.map((item, i) => (
                  <div key={item.id} className="dag-node">
                    <div className="dag-node-top">
                      <code>key={useIndexKeyBug ? i : item.id}</code>
                      <strong>{item.title}</strong>
                    </div>
                    <div className="muted-sm">input state: "{item.draftNote}"</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="sub-card">
              <h4>After Reconciliation ({result.stateMismatches} mismatches)</h4>
              <div className="dag-list" style={{ marginTop: 8 }}>
                {result.rows.map((row) => (
                  <div
                    key={`${row.index}-${row.renderedTitle}`}
                    className={`dag-node ${row.corrupted ? "is-dangling" : "is-head"}`}
                  >
                    <div className="dag-node-top">
                      <code>key={row.domKey}</code>
                      <strong>{row.renderedTitle}</strong>
                      <span className="tag-pill">{row.op}</span>
                      {row.corrupted && <span className="status-fail">WRONG STATE</span>}
                    </div>
                    <div className="muted-sm">
                      DOM bound note: <strong>"{row.boundDraftNote}"</strong>
                      {row.corrupted ? ` (expected "${row.expectedDraftNote}")` : ""}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <CodeSyncPane
          filename="vdom_reconcile.ts"
          source={VDOM_REFERENCE_SOURCE}
          activeLines={phaseMeta.lines}
          stepLabel={phaseMeta.label}
          breakFix={breakFix}
          onToggleBreakFix={() => setUseIndexKeyBug((b) => !b)}
          onChallengeSolved={onSolved}
        />
      </div>
    </div>
  );
}
