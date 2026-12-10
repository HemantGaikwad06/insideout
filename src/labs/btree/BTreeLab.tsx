import { useMemo, useState } from "react";
import { CodeSyncPane } from "../../components/CodeSyncPane";
import { GuidedStoryBar } from "../../components/GuidedStoryBar";
import type { GuidedStep } from "../types";
import { buildSeededBTree, type BTreeNode, type SearchTrace } from "./engine";
import { BTREE_PHASE_LINES, BTREE_REFERENCE_SOURCE } from "./reference";

const DEFAULT_KEYS = [10, 20, 5, 6, 12, 30, 7, 17];

const BTREE_STORY: GuidedStep[] = [
  {
    title: "Watch a balanced 2-level index",
    explanation:
      "Every B-Tree node maps directly to a fixed-size disk page (just like SQLite). Click any key to trace the exact page path from root to leaf.",
    actionLabel: "Trace Key 12",
  },
  {
    title: "Switch to SQLite Slotted Page view",
    explanation:
      "On disk there are no tree lines—only flat 4KB pages (0x05 interior, 0x0D leaf) referencing each other by Page ID.",
    actionLabel: "Inspect Disk Pages",
  },
  {
    title: "Break It: Drop Median Promotion",
    explanation:
      "When a page fills up and splits, forgetting to promote the median key breaks child pointer invariants and loses keys from search.",
    actionLabel: "Inject Split Bug",
  },
  {
    title: "Fix It: Promote Median Key",
    explanation:
      "Promoting `median` into the parent keeps child pointers aligned (children = keys + 1) and guarantees O(log N) lookup.",
    actionLabel: "Apply Fix",
  },
];

export function BTreeLab({ onSolved }: { onSolved?: () => void }) {
  const [maxKeys, setMaxKeys] = useState(3);
  const [keys, setKeys] = useState<number[]>(DEFAULT_KEYS);
  const [inputKey, setInputKey] = useState("25");
  const [searchKey, setSearchKey] = useState("12");
  const [dropMedianBug, setDropMedianBug] = useState(false);
  const [trace, setTrace] = useState<SearchTrace | null>(null);
  const [viewMode, setViewMode] = useState<"tree" | "pages">("tree");
  const [storyStep, setStoryStep] = useState(0);

  const tree = useMemo(
    () => buildSeededBTree(maxKeys, dropMedianBug, keys),
    [maxKeys, dropMedianBug, keys],
  );

  const validation = useMemo(() => tree.validate(), [tree]);
  const levels = useMemo(() => collectLevels(tree.root), [tree]);
  const pages = useMemo(() => tree.allPages(), [tree]);

  const activePhase = trace ? "search" : tree.lastPhase;
  const phaseMeta = BTREE_PHASE_LINES[activePhase];
  const highlightedPages = new Set(trace ? trace.visitedPages : tree.lastTouchedPages);

  const handleInsert = () => {
    const val = Number.parseInt(inputKey, 10);
    if (Number.isNaN(val)) return;
    setTrace(null);
    setKeys((prev) => (prev.includes(val) ? prev : [...prev, val]));
    setInputKey(String(val + 4));
  };

  const handleSearch = () => {
    const val = Number.parseInt(searchKey, 10);
    if (Number.isNaN(val)) return;
    const copy = tree.clone();
    const res = copy.search(val);
    setTrace(res);
  };

  const handleApplyUserLine = (editedLine: string): string | null => {
    const trimmed = editedLine.trim();
    if (trimmed.startsWith("//") || trimmed.length === 0) {
      setTrace(null);
      setDropMedianBug(true);
      return null;
    }
    if (/parent\.keys\.splice\s*\(\s*idx\s*,\s*0\s*,\s*median\s*\)/.test(trimmed)) {
      setTrace(null);
      setDropMedianBug(false);
      onSolved?.();
      return null;
    }
    return "Expected `parent.keys.splice(idx, 0, median);` to promote the median separator key.";
  };

  const breakFix = {
    broken: dropMedianBug,
    title: "Dropped Median Promotion on Page Split",
    symptom:
      validation.issues[0] ??
      "Splitting a full page without promoting its median key orphans separator keys and breaks child pointer invariants.",
    hint: "Promoting the median key into the parent keeps child pointers balanced (children == keys + 1) and all keys searchable.",
    brokenLine: 24,
    brokenCode: "  // BUG: forgot parent.keys.splice(idx, 0, median);",
    fixedCode: "  parent.keys.splice(idx, 0, median);",
    passed: validation.valid,
    metricLabel: validation.valid
      ? `${validation.totalKeys} keys indexed across ${validation.pageCount} pages · all invariants OK`
      : `${validation.issues.length} invariant failure(s): ${validation.issues[0]}`,
  };

  const runStoryStep = (idx: number) => {
    setStoryStep(idx);
    if (idx === 0) {
      setDropMedianBug(false);
      setKeys(DEFAULT_KEYS);
      setViewMode("tree");
      const seeded = buildSeededBTree(maxKeys, false, DEFAULT_KEYS);
      setSearchKey("12");
      setTrace(seeded.search(12));
    } else if (idx === 1) {
      setDropMedianBug(false);
      setViewMode("pages");
    } else if (idx === 2) {
      setTrace(null);
      setViewMode("tree");
      setDropMedianBug(true);
    } else if (idx === 3) {
      setDropMedianBug(false);
      setTrace(null);
      onSolved?.();
    }
  };

  return (
    <div className="lab-stack">
      <GuidedStoryBar
        steps={BTREE_STORY}
        currentIndex={storyStep}
        onSelectStep={setStoryStep}
        onRunStepAction={runStoryStep}
      />
      <div className="lab-grid">
      <section className="visual-pane">
        <div className="controls-bar">
          <div className="input-row">
            <label className="field small">
              <span>Insert Key</span>
              <input
                type="number"
                value={inputKey}
                onChange={(e) => setInputKey(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleInsert()}
              />
            </label>
            <button type="button" className="btn-primary" onClick={handleInsert}>
              Insert
            </button>

            <label className="field small">
              <span>Search Key</span>
              <input
                type="number"
                value={searchKey}
                onChange={(e) => setSearchKey(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              />
            </label>
            <button type="button" className="btn-secondary" onClick={handleSearch}>
              Trace Search
            </button>

            <label className="field">
              <span>Max Keys / Page = {maxKeys}</span>
              <input
                type="range"
                min={2}
                max={5}
                value={maxKeys}
                onChange={(e) => {
                  setTrace(null);
                  setMaxKeys(Number(e.target.value));
                }}
              />
            </label>

            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                setTrace(null);
                setKeys(DEFAULT_KEYS);
              }}
            >
              Reset
            </button>
          </div>
        </div>

        <div className="stepper-row">
          <button
            type="button"
            className={`step-btn ${viewMode === "tree" ? "is-active" : ""}`}
            onClick={() => setViewMode("tree")}
          >
            Tree Hierarchy
          </button>
          <button
            type="button"
            className={`step-btn ${viewMode === "pages" ? "is-active" : ""}`}
            onClick={() => setViewMode("pages")}
          >
            SQLite Slotted Pages ({pages.length})
          </button>
          {trace && (
            <span className={`trace-badge ${trace.found ? "found" : "missed"}`}>
              Search({trace.target}): {trace.found ? "FOUND" : "NOT FOUND"} via pages{" "}
              {trace.visitedPages.map((p) => `#${p}`).join(" → ")}
            </span>
          )}
        </div>

        {viewMode === "tree" ? (
          <div className="btree-canvas">
            {levels.map((levelNodes, depth) => (
              <div key={`lvl-${depth}`} className="btree-level">
                <span className="depth-label">Depth {depth}</span>
                <div className="btree-row">
                  {levelNodes.map((node) => {
                    const active = highlightedPages.has(node.pageId);
                    const overflow = node.keys.length > maxKeys;
                    return (
                      <div
                        key={node.pageId}
                        className={[
                          "btree-node",
                          active ? "is-highlighted" : "",
                          overflow ? "is-error" : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        <div className="node-meta">
                          <span>Page #{node.pageId}</span>
                          <span>{node.leaf ? "leaf" : `${node.children.length} ptrs`}</span>
                        </div>
                        <div className="node-keys">
                          {node.keys.length === 0 ? (
                            <span className="empty-key">empty</span>
                          ) : (
                            node.keys.map((k, idx) => (
                              <button
                                key={`${node.pageId}-${k}-${idx}`}
                                type="button"
                                className={`key-cell ${
                                  trace?.target === k && trace.found ? "is-found" : ""
                                }`}
                                onClick={() => {
                                  setSearchKey(String(k));
                                  const copy = tree.clone();
                                  setTrace(copy.search(k));
                                }}
                                title="Click to trace B-Tree search for this key"
                              >
                                {k}
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="pages-grid">
            {pages.map((p) => (
              <div
                key={p.pageId}
                className={`disk-page ${highlightedPages.has(p.pageId) ? "is-highlighted" : ""}`}
              >
                <div className="disk-page-hdr">
                  <strong>Page #{p.pageId}</strong>
                  <span>{p.leaf ? "0x0D Leaf" : "0x05 Interior"}</span>
                </div>
                <div className="disk-slots">
                  <div>
                    <span className="muted-sm">Keys:</span> [{p.keys.join(", ")}]
                  </div>
                  {!p.leaf && (
                    <div>
                      <span className="muted-sm">Child Pages:</span>{" "}
                      {p.children.map((c) => `#${c.pageId}`).join(", ")}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="sub-card">
          <h4>Insertion Order ({keys.length} keys)</h4>
          <div className="pill-wrap">
            {keys.map((k) => (
              <span key={k} className="mini-pill">
                {k}
              </span>
            ))}
          </div>
        </div>
      </section>

      <CodeSyncPane
        filename="btree_index.ts"
        source={BTREE_REFERENCE_SOURCE}
        activeLines={phaseMeta.lines}
        stepLabel={phaseMeta.label}
        breakFix={breakFix}
        onToggleBreakFix={() => {
          setTrace(null);
          setDropMedianBug((b) => !b);
        }}
        onApplyUserLine={handleApplyUserLine}
        onChallengeSolved={onSolved}
      />
      </div>
    </div>
  );
}

function collectLevels(root: BTreeNode): BTreeNode[][] {
  const levels: BTreeNode[][] = [];
  let current: BTreeNode[] = [root];
  while (current.length > 0) {
    levels.push(current);
    const next: BTreeNode[] = [];
    for (const node of current) {
      next.push(...node.children);
    }
    current = next;
  }
  return levels;
}
