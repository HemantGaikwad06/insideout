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
      "Attaching a branch ref (`git switch -c rescue`) anchors the dangling commit back into the reachable DAG.",
    actionLabel: "Attach 'rescue' Branch",
  },
];

export function GitLab({ onSolved }: { onSolved?: () => void }) {
  const [repo, setRepo] = useState(() => createGitRepo());
  const [appCode, setAppCode] = useState(repo.workingFiles["app.ts"]);
  const [commitMsg, setCommitMsg] = useState("update version");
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

  const runStoryStep = (idx: number) => {
    setStoryStep(idx);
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
                  setRepo(fresh);
                }}
              >
                Reset
              </button>
            </div>
          </div>

          <div className="sub-card">
            <div className="card-head">
              <h4>Commit DAG &amp; Branch Refs</h4>
              <span className="muted-sm">
                HEAD → <strong>{repo.headRef ? `${repo.headRef} (${repo.headCommit})` : `DETACHED @ ${repo.headCommit}`}</strong>
              </span>
            </div>
            <div className="dag-list">
              {commits.map((c) => {
                const isDangling = dangling.includes(c.hash);
                const pointingBranches = Object.entries(repo.branches)
                  .filter(([, h]) => h === c.hash)
                  .map(([b]) => b);
                return (
                  <div
                    key={c.hash}
                    className={`dag-node ${isDangling ? "is-dangling" : ""} ${
                      c.hash === repo.headCommit ? "is-head" : ""
                    }`}
                  >
                    <div className="dag-node-top">
                      <code>{c.hash}</code>
                      <span>{c.summary}</span>
                      {pointingBranches.map((b) => (
                        <span key={b} className="tag-pill accent">
                          {b}
                        </span>
                      ))}
                      {isDangling && <span className="status-fail">DANGLING</span>}
                    </div>
                    <div className="muted-sm">
                      tree <code>{c.treeHash}</code> · parent{" "}
                      <code>{c.parents?.join(", ") || "root"}</code>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="sub-card" style={{ marginTop: 12 }}>
            <h4>Content-Addressed Blob Store ({blobs.length} unique blobs across {commits.length} commits)</h4>
            <div className="pill-wrap">
              {blobs.map((b) => (
                <span key={b.hash} className="mini-pill">
                  blob {b.hash}: {b.summary}
                </span>
              ))}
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
          onChallengeSolved={onSolved}
        />
      </div>
    </div>
  );
}
