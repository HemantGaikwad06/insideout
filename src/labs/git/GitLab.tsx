import { useMemo, useState } from "react";
import { CodeSyncPane } from "../../components/CodeSyncPane";
import { GuidedStoryBar } from "../../components/GuidedStoryBar";
import type { GuidedStep } from "../types";
import {
  attachBranchToHead,
  commitWorkingTree,
  createGitRepo,
  detachHead,
  findDanglingCommits,
} from "./engine";
import { GIT_PHASE_LINES, GIT_REFERENCE_SOURCE } from "./reference";

const GIT_STORY: GuidedStep[] = [
  {
    title: "Edit one file — watch Git deduplicate unchanged blobs",
    explanation:
      "Git doesn't store diffs on disk; each commit points to a Tree of content-hashed Blobs. Changing only `app.ts` reuses `README.md`'s exact blob hash!",
    actionLabel: "Commit Edit on main",
  },
  {
    title: "Create a feature branch pointer (just a 7-byte file)",
    explanation:
      "A Git branch isn't a copy of your folder—it's literally a movable pointer to one commit hash.",
    actionLabel: "Switch to feat branch",
  },
  {
    title: "Break It: Commit on Detached HEAD",
    explanation:
      "If HEAD points directly to a commit (`headRef = null`) instead of a branch, new commits have no branch tracking them—if you switch away, GC drops them!",
    actionLabel: "Detach HEAD & Commit",
  },
  {
    title: "Fix It: Rescue Commit with a Branch Pointer",
    explanation:
      "Attaching a branch ref (`if (headRef !== null) refs[headRef] = commitHash;`) anchors commits into the reachable DAG.",
    actionLabel: "Attach 'rescue' Branch",
  },
];

export function GitLab({ onSolved }: { onSolved?: () => void }) {
  const [repo, setRepo] = useState(() => createGitRepo());
  const [appCode, setAppCode] = useState(repo.workingFiles["app.ts"]);
  const [commitMsg, setCommitMsg] = useState("update version");
  const [selectedCommit, setSelectedCommit] = useState<string | null>(null);
  const [storyStep, setStoryStep] = useState(0);

  const dangling = useMemo(() => findDanglingCommits(repo), [repo]);
  const commits = useMemo(
    () => Object.values(repo.objects).filter((o) => o.type === "commit"),
    [repo.objects],
  );
  const blobs = useMemo(
    () => Object.values(repo.objects).filter((o) => o.type === "blob"),
    [repo.objects],
  );

  const inspectedHash = selectedCommit && repo.objects[selectedCommit] ? selectedCommit : repo.headCommit;
  const inspectedCommit = repo.objects[inspectedHash];
  const inspectedTree = inspectedCommit?.treeHash ? repo.objects[inspectedCommit.treeHash] : undefined;

  const runStoryStep = (idx: number) => {
    setStoryStep(idx);
    setSelectedCommit(null);
    if (idx === 0) {
      const base = createGitRepo();
      base.workingFiles["app.ts"] = "export const version = 2;";
      setAppCode("export const version = 2;");
      setRepo(commitWorkingTree(base, "bump version to 2"));
    } else if (idx === 1) {
      setRepo((r) => attachBranchToHead(r, "feat"));
    } else if (idx === 2) {
      setRepo((r) => {
        const detached = detachHead(r);
        detached.workingFiles["app.ts"] = "export const version = 3; // detached!";
        setAppCode("export const version = 3; // detached!");
        return commitWorkingTree(detached, "orphaned work");
      });
    } else if (idx === 3) {
      setRepo((r) => attachBranchToHead(r, "rescue"));
      onSolved?.();
    }
  };

  const phaseMeta = GIT_PHASE_LINES[repo.lastPhase];
  const isBroken = repo.headRef === null || dangling.length > 0;

  const handleApplyUserLine = (editedLine: string): string | null => {
    const trimmed = editedLine.trim();
    if (trimmed.startsWith("//")) {
      setRepo((r) => detachHead(r));
      return null;
    }
    if (/if\s*\(\s*headRef\s*!==\s*null\s*\)\s*refs\[headRef\]\s*=\s*commitHash/.test(trimmed)) {
      setRepo((r) => attachBranchToHead(r, "rescue"));
      onSolved?.();
      return null;
    }
    return "Expected `if (headRef !== null) refs[headRef] = commitHash;` to update the active branch ref.";
  };

  const breakFix = {
    broken: isBroken,
    title: "Detached HEAD & Unreachable Commit",
    symptom:
      dangling.length > 0
        ? `Dangling commit(s) [${dangling.join(", ")}] have no branch pointer—Git garbage collection will prune them!`
        : "HEAD is detached (no branch ref)—any new commit will become unreachable!",
    hint: "When HEAD points to a branch ref, every commit automatically advances that branch in the DAG.",
    brokenLine: 23,
    brokenCode: "  // BUG: headRef is null (DETACHED HEAD) — branch ref not updated",
    fixedCode: "  if (headRef !== null) refs[headRef] = commitHash;",
    passed: !isBroken,
    metricLabel: `HEAD=${repo.headRef ?? "DETACHED"} -> ${repo.headCommit} · dangling=${dangling.length} · objects=${Object.keys(repo.objects).length}`,
  };

  const svgWidth = Math.max(480, commits.length * 135 + 40);

  return (
    <div className="lab-stack">
      <GuidedStoryBar
        steps={GIT_STORY}
        currentIndex={storyStep}
        onSelectStep={setStoryStep}
        onRunStepAction={runStoryStep}
      />

      <div className="lab-grid">
        <section className="visual-pane">
          <div className="controls-bar">
            <div className="input-row">
              <label className="field grow">
                <span>Working File: app.ts</span>
                <input
                  type="text"
                  value={appCode}
                  onChange={(e) => setAppCode(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Commit Message</span>
                <input
                  type="text"
                  value={commitMsg}
                  onChange={(e) => setCommitMsg(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setRepo((r) => {
                    const updated = structuredClone(r);
                    updated.workingFiles["app.ts"] = appCode;
                    return commitWorkingTree(updated, commitMsg || "edit");
                  });
                }}
              >
                Commit
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  const fresh = createGitRepo();
                  setAppCode(fresh.workingFiles["app.ts"]);
                  setSelectedCommit(null);
                  setRepo(fresh);
                }}
              >
                Reset
              </button>
            </div>
          </div>

          <div className="raft-canvas-card" style={{ marginBottom: 12 }}>
            <div className="card-head">
              <h3>Commit DAG (click any commit node to inspect Tree &amp; Blobs)</h3>
              <span className="muted-sm">
                HEAD → <strong>{repo.headRef ? `${repo.headRef} (${repo.headCommit})` : `DETACHED @ ${repo.headCommit}`}</strong>
              </span>
            </div>

            <div className="matrix-wrap">
              <svg viewBox={`0 0 ${svgWidth} 190`} className="git-dag-svg">
                <defs>
                  <marker id="git-arrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                    <polygon points="0 0, 8 3, 0 6" fill="#64748b" />
                  </marker>
                </defs>

                {commits.map((c, idx) => {
                  const cx = 70 + idx * 130;
                  const cy = dangling.includes(c.hash) ? 132 : 84;
                  return (c.parents ?? []).map((pHash) => {
                    const pIdx = commits.findIndex((x) => x.hash === pHash);
                    if (pIdx === -1) return null;
                    const px = 70 + pIdx * 130;
                    const py = dangling.includes(pHash) ? 132 : 84;
                    return (
                      <line
                        key={`${c.hash}->${pHash}`}
                        x1={cx - 22}
                        y1={cy}
                        x2={px + 25}
                        y2={py}
                        stroke="#64748b"
                        strokeWidth="2"
                        markerEnd="url(#git-arrow)"
                      />
                    );
                  });
                })}

                {commits.map((c, idx) => {
                  const cx = 70 + idx * 130;
                  const isDangling = dangling.includes(c.hash);
                  const cy = isDangling ? 132 : 84;
                  const isHead = c.hash === repo.headCommit;
                  const isInspected = c.hash === inspectedHash;
                  const branchTags = Object.entries(repo.branches)
                    .filter(([, h]) => h === c.hash)
                    .map(([b]) => b);

                  const stroke = isDangling ? "#f85149" : isHead ? "#38bdf8" : "#3fb950";
                  return (
                    <g
                      key={c.hash}
                      style={{ cursor: "pointer" }}
                      onClick={() => setSelectedCommit(c.hash)}
                    >
                      {branchTags.map((b, bi) => (
                        <g key={b} transform={`translate(${cx - 26}, ${cy - 48 - bi * 20})`}>
                          <rect width="52" height="16" rx="4" fill="#171f2e" stroke="#38bdf8" />
                          <text x="26" y="11" textAnchor="middle" fill="#38bdf8" fontSize="9.5" fontWeight="700">
                            {b}
                          </text>
                        </g>
                      ))}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={22}
                        fill="#0b0f17"
                        stroke={stroke}
                        strokeWidth={isInspected ? 3.5 : 2.2}
                        strokeDasharray={isDangling ? "4 3" : undefined}
                      />
                      <text x={cx} y={cy + 3} textAnchor="middle" fill="#e6edf3" fontSize="10.5" fontWeight="700">
                        {c.hash}
                      </text>
                      <text x={cx} y={cy + 36} textAnchor="middle" fill="#8b9bb4" fontSize="9.5">
                        {c.summary.slice(0, 16)}
                      </text>
                      {isHead && (
                        <text x={cx} y={cy + 49} textAnchor="middle" fill="#38bdf8" fontSize="9" fontWeight="700">
                          {repo.headRef ? "HEAD" : "DETACHED"}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          <div className="inspector-split">
            <div className="sub-card">
              <h4>Inspected Commit <code>{inspectedHash}</code></h4>
              <p className="muted-sm" style={{ marginTop: 6 }}>
                Tree: <code>{inspectedCommit?.treeHash}</code>
              </p>
              <div className="pill-wrap">
                {inspectedTree?.entries &&
                  Object.entries(inspectedTree.entries).map(([fname, bhash]) => (
                    <span key={fname} className="mini-pill">
                      {fname} → {bhash}
                    </span>
                  ))}
              </div>
            </div>

            <div className="sub-card">
              <h4>Blob Deduplication ({blobs.length} unique blobs / {commits.length} commits)</h4>
              <div className="pill-wrap">
                {blobs.map((b) => (
                  <span key={b.hash} className="mini-pill">
                    {b.hash}: {b.summary}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        <CodeSyncPane
          filename="git_dag.ts"
          source={GIT_REFERENCE_SOURCE}
          activeLines={phaseMeta.lines}
          stepLabel={phaseMeta.label}
          breakFix={breakFix}
          onToggleBreakFix={() =>
            setRepo((r) => (isBroken ? attachBranchToHead(r, "rescue") : detachHead(r)))
          }
          onApplyUserLine={handleApplyUserLine}
          onChallengeSolved={onSolved}
        />
      </div>
    </div>
  );
}
