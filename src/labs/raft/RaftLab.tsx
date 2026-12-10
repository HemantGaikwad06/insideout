import { useEffect, useState } from "react";
import { CodeSyncPane } from "../../components/CodeSyncPane";
import { GuidedStoryBar } from "../../components/GuidedStoryBar";
import { evalSafeExpr } from "../codePatch";
import type { GuidedStep } from "../types";
import {
  createRaftCluster,
  startElection,
  stepRaftCluster,
  submitClientWrite,
  toggleNodeAlive,
  triggerConcurrentElection,
} from "./engine";
import { RAFT_PHASE_LINES, RAFT_REFERENCE_SOURCE } from "./reference";

const RAFT_STORY: GuidedStep[] = [
  {
    title: "Elect a Leader via Majority Quorum (3/5)",
    explanation:
      "Nodes start as Followers. When a timer expires, a Candidate increments its Term and sends RequestVote RPCs to reach a majority.",
    actionLabel: "Start Election on N1",
  },
  {
    title: "Replicate & Commit a Client Write",
    explanation:
      "Only the Leader accepts writes. It broadcasts AppendEntries heartbeats and advances commitIndex once 3/5 nodes acknowledge.",
    actionLabel: "Append 'SET x=42'",
  },
  {
    title: "Break It: Trigger Dual-Leader Split-Brain",
    explanation:
      "If followers forget to track `votedFor` per term, two concurrent candidates can both win 3+ votes in the same term—corrupting consensus!",
    actionLabel: "Inject Double-Vote & Split",
  },
  {
    title: "Fix It: Enforce Single-Vote-Per-Term",
    explanation:
      "Restoring `(votedFor === null || votedFor === candidateId)` ensures at most one leader can ever win a majority in any term.",
    actionLabel: "Apply Fix & Reset",
  },
];

const NODE_COORDS: Record<number, { x: number; y: number }> = {
  1: { x: 250, y: 58 },
  2: { x: 425, y: 175 },
  3: { x: 360, y: 345 },
  4: { x: 140, y: 345 },
  5: { x: 75, y: 175 },
};

export function RaftLab({ onSolved }: { onSolved?: () => void }) {
  const [cluster, setCluster] = useState(() => createRaftCluster(false));
  const [running, setRunning] = useState(true);
  const [cmdText, setCmdText] = useState("SET x=42");
  const [storyStep, setStoryStep] = useState(0);

  const runStoryStep = (idx: number) => {
    setStoryStep(idx);
    setRunning(true);
    if (idx === 0) {
      setCluster(startElection(createRaftCluster(false), 1));
    } else if (idx === 1) {
      setCluster((c) => submitClientWrite(c, cmdText || "SET x=42"));
    } else if (idx === 2) {
      const broken = createRaftCluster(true);
      setCluster(triggerConcurrentElection(broken));
    } else if (idx === 3) {
      setCluster(startElection(createRaftCluster(false), 1));
      onSolved?.();
    }
  };

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setCluster((prev) => stepRaftCluster(prev));
    }, 320);
    return () => window.clearInterval(id);
  }, [running]);

  const activeLeaders = cluster.nodes.filter((n) => n.alive && n.role === "Leader");
  const phaseMeta = RAFT_PHASE_LINES[cluster.lastPhase];

  const handleApplyUserLine = (editedLine: string): string | null => {
    try {
      const noGrant = Boolean(
        evalSafeExpr(editedLine, {
          node: { term: 2, votedFor: 1 },
          req: { term: 2, candidateId: 3 },
        }),
      );
      const validGrant = Boolean(
        evalSafeExpr(editedLine, {
          node: { term: 2, votedFor: null },
          req: { term: 2, candidateId: 3 },
        }),
      );
      if (!validGrant) {
        return "Must grant vote when `node.votedFor === null` (e.g. `(node.votedFor === null || node.votedFor === req.candidateId)`).";
      }
      setCluster(createRaftCluster(noGrant));
      if (!noGrant) onSolved?.();
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : "Invalid boolean expression";
    }
  };

  const breakFix = {
    broken: cluster.allowDoubleVoteBug,
    title: "Double-Vote Split-Brain in Same Term",
    symptom: cluster.splitBrainDetected
      ? `SPLIT-BRAIN ACTIVE: ${activeLeaders.length} leaders elected simultaneously!`
      : "Followers allow voting for multiple candidates in the same term—click 'Simulate Split Vote' to trigger two concurrent leaders.",
    hint: "Enforcing (votedFor === null || votedFor === candidateId) guarantees at most one leader per term.",
    brokenLine: 18,
    brokenCode: "    true; // BUG: ignores node.votedFor in same term",
    fixedCode: "    (node.votedFor === null || node.votedFor === req.candidateId);",
    passed: !cluster.allowDoubleVoteBug && !cluster.splitBrainDetected,
    metricLabel: `leaders=${activeLeaders.length} (${activeLeaders.map((l) => `${l.name}@T${l.term}`).join(", ") || "none"}) · split_brain=${cluster.splitBrainDetected}`,
  };

  return (
    <div className="lab-stack">
      <GuidedStoryBar
        steps={RAFT_STORY}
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
              onClick={() => setRunning((r) => !r)}
            >
              {running ? "Pause" : "Play"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setCluster((c) => stepRaftCluster(c))}
            >
              Step Tick
            </button>

            <label className="field small">
              <span>Client Write</span>
              <input
                type="text"
                value={cmdText}
                onChange={(e) => setCmdText(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setCluster((c) => submitClientWrite(c, cmdText || "NOP"))}
            >
              Append Log
            </button>

            <button
              type="button"
              className="btn-break"
              onClick={() => setCluster((c) => triggerConcurrentElection(c))}
            >
              Simulate Split Vote
            </button>

            <label className="field">
              <span>Packet Loss = {cluster.packetLossPct}%</span>
              <input
                type="range"
                min={0}
                max={60}
                step={10}
                value={cluster.packetLossPct}
                onChange={(e) => {
                  const pct = Number(e.target.value);
                  setCluster((c) => ({ ...c, packetLossPct: pct }));
                }}
              />
            </label>

            <button
              type="button"
              className="btn-ghost"
              onClick={() => setCluster((c) => createRaftCluster(c.allowDoubleVoteBug))}
            >
              Reset
            </button>
          </div>
        </div>

        <div className="raft-canvas-card">
          <div className="card-head">
            <h3>5-Node Cluster (click a node to crash/revive)</h3>
            <span className="muted-sm">Tick #{cluster.tickCount} · Click "Elect" to force election</span>
          </div>

          <svg viewBox="0 0 500 400" className="raft-svg" role="img" aria-label="Raft cluster topology">
            {/* Mesh links */}
            {cluster.nodes.map((a, idx) =>
              cluster.nodes.slice(idx + 1).map((b) => (
                <line
                  key={`link-${a.id}-${b.id}`}
                  x1={NODE_COORDS[a.id].x}
                  y1={NODE_COORDS[a.id].y}
                  x2={NODE_COORDS[b.id].x}
                  y2={NODE_COORDS[b.id].y}
                  stroke="rgba(148, 163, 184, 0.16)"
                  strokeWidth="1.5"
                />
              )),
            )}

            {/* In-flight RPC packets */}
            {cluster.packets.map((pkt) => {
              const p1 = NODE_COORDS[pkt.from];
              const p2 = NODE_COORDS[pkt.to];
              const x = p1.x + (p2.x - p1.x) * pkt.progress;
              const y = p1.y + (p2.y - p1.y) * pkt.progress;
              const color = pkt.dropped
                ? "#f85149"
                : pkt.kind === "RequestVote" || pkt.kind === "VoteReply"
                  ? "#f59e0b"
                  : "#38bdf8";
              return (
                <g key={pkt.id}>
                  <circle cx={x} cy={y} r={pkt.dropped ? 5 : 6} fill={color} opacity={pkt.dropped ? 0.55 : 0.95} />
                </g>
              );
            })}

            {/* Server nodes */}
            {cluster.nodes.map((node) => {
              const pos = NODE_COORDS[node.id];
              const stroke = !node.alive
                ? "#475569"
                : node.role === "Leader"
                  ? "#3fb950"
                  : node.role === "Candidate"
                    ? "#f59e0b"
                    : "#38bdf8";
              const fill = !node.alive ? "#0f172a" : "#161b22";
              return (
                <g
                  key={node.id}
                  className="raft-node-g"
                  onClick={() => setCluster((c) => toggleNodeAlive(c, node.id))}
                >
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={38}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={node.role === "Leader" && node.alive ? 4 : 2.5}
                    strokeDasharray={node.alive ? undefined : "5 4"}
                  />
                  <text x={pos.x} y={pos.y - 8} textAnchor="middle" fill="#e6edf3" fontSize="14" fontWeight="700">
                    {node.name} {node.alive ? "" : "(OFF)"}
                  </text>
                  <text x={pos.x} y={pos.y + 9} textAnchor="middle" fill={stroke} fontSize="11" fontWeight="600">
                    {node.alive ? node.role : "Crashed"}
                  </text>
                  <text x={pos.x} y={pos.y + 24} textAnchor="middle" fill="#8b949e" fontSize="10">
                    T{node.term} · log:{node.log.length} · c:{node.commitIndex + 1}
                  </text>
                </g>
              );
            })}
          </svg>

          <div className="node-actions-row">
            {cluster.nodes.map((node) => (
              <div key={`ctrl-${node.id}`} className="node-mini-card">
                <span className="node-mini-title">
                  {node.name} ({node.alive ? node.role : "Dead"})
                </span>
                <div className="node-mini-btns">
                  <button
                    type="button"
                    className="btn-xs"
                    disabled={!node.alive}
                    onClick={() => setCluster((c) => startElection(c, node.id))}
                  >
                    Elect
                  </button>
                  <button
                    type="button"
                    className="btn-xs"
                    onClick={() => setCluster((c) => toggleNodeAlive(c, node.id))}
                  >
                    {node.alive ? "Kill" : "Revive"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="sub-card">
          <h4>Cluster Event Log</h4>
          <ul className="event-log">
            {cluster.events.map((ev, i) => (
              <li key={i}>{ev}</li>
            ))}
          </ul>
        </div>
      </section>

      <CodeSyncPane
        filename="raft_consensus.ts"
        source={RAFT_REFERENCE_SOURCE}
        activeLines={phaseMeta.lines}
        stepLabel={phaseMeta.label}
        breakFix={breakFix}
        onToggleBreakFix={() =>
          setCluster((c) => createRaftCluster(!c.allowDoubleVoteBug))
        }
        onApplyUserLine={handleApplyUserLine}
        onChallengeSolved={onSolved}
      />
      </div>
    </div>
  );
}
