import { useMemo, useState } from "react";
import { CodeSyncPane } from "../../components/CodeSyncPane";
import { GuidedStoryBar } from "../../components/GuidedStoryBar";
import { evalSafeExpr } from "../codePatch";
import type { GuidedStep } from "../types";
import { simulateTcpAimd, type TcpPhase } from "./engine";
import { TCP_PHASE_LINES, TCP_REFERENCE_SOURCE } from "./reference";

const TCP_STORY: GuidedStep[] = [
  {
    title: "3-Way Handshake establishes sequence sync",
    explanation:
      "Before sending data, client & server exchange SYN -> SYN-ACK -> ACK in 1.5 RTTs so both sides agree on initial sequence numbers.",
    actionLabel: "Show Handshake",
  },
  {
    title: "Sawtooth AIMD probes link capacity safely",
    explanation:
      "cwnd doubles during Slow Start, grows +1/RTT in Congestion Avoidance, and cuts in half whenever a packet drops—forming TCP's classic sawtooth.",
    actionLabel: "Run Healthy Sawtooth",
  },
  {
    title: "Break It: Ignore Congestion Loss",
    explanation:
      "If TCP forgets Multiplicative Decrease (`cwnd = cwnd / 2`) on loss, cwnd keeps climbing past link capacity—causing chronic packet drops!",
    actionLabel: "Inject No-Backoff Bug",
  },
  {
    title: "Fix It: Restore cwnd / 2 Backoff",
    explanation:
      "Halving `cwnd` on loss clears queue overflow immediately and keeps total packet drops low.",
    actionLabel: "Apply Fix",
  },
];

export function TcpLab({ onSolved }: { onSolved?: () => void }) {
  const [capacity, setCapacity] = useState(16);
  const [rtts, setRtts] = useState(20);
  const [noDecreaseBug, setNoDecreaseBug] = useState(false);
  const [customBackoffExpr, setCustomBackoffExpr] = useState<string | null>(null);
  const [phase, setPhase] = useState<TcpPhase>("avoidance");
  const [storyStep, setStoryStep] = useState(0);

  const sim = useMemo(() => {
    const fn = customBackoffExpr
      ? (cwnd: number, ssthresh: number) =>
          Number(evalSafeExpr(customBackoffExpr, { state: { cwnd, ssthresh } }))
      : undefined;
    return simulateTcpAimd(capacity, rtts, noDecreaseBug, fn);
  }, [capacity, rtts, noDecreaseBug, customBackoffExpr]);

  const runStoryStep = (idx: number) => {
    setStoryStep(idx);
    setCustomBackoffExpr(null);
    if (idx === 0) {
      setNoDecreaseBug(false);
      setPhase("handshake");
    } else if (idx === 1) {
      setNoDecreaseBug(false);
      setCapacity(16);
      setRtts(20);
      setPhase("avoidance");
    } else if (idx === 2) {
      setNoDecreaseBug(true);
      setPhase("loss");
    } else if (idx === 3) {
      setNoDecreaseBug(false);
      setPhase("loss");
      onSolved?.();
    }
  };

  const handleApplyUserLine = (editedLine: string): string | null => {
    try {
      const clean = editedLine.replace(/^\s*state\.cwnd\s*=\s*/, "");
      const testCwnd = Number(evalSafeExpr(clean, { state: { cwnd: 20, ssthresh: 10 } }));
      if (!Number.isFinite(testCwnd) || testCwnd < 1) {
        return "Expression must compute a valid positive cwnd (e.g. `state.ssthresh` or `Math.floor(state.cwnd / 2)`).";
      }
      setCustomBackoffExpr(clean);
      const stillBroken = testCwnd >= 18;
      setNoDecreaseBug(stillBroken);
      if (!stillBroken) onSolved?.();
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : "Invalid expression";
    }
  };

  const phaseMeta = TCP_PHASE_LINES[phase];
  const maxY = Math.max(capacity + 6, sim.maxCwnd + 2);
  const passed = sim.totalDropped <= 15;

  const breakFix = {
    broken: noDecreaseBug,
    title: "Missing Multiplicative Decrease (Congestion Collapse)",
    symptom: `Without cwnd halving on loss, router queues stay permanently saturated (${sim.totalDropped} dropped packets!).`,
    hint: "Cutting cwnd in half on loss drains bottleneck queues and shares bandwidth fairly.",
    brokenLine: 12,
    brokenCode: "    state.cwnd += 1; // BUG: keeps growing past link bottleneck!",
    fixedCode: "    state.cwnd = state.ssthresh;",
    passed,
    metricLabel: `capacity=${capacity} · max_cwnd=${sim.maxCwnd} · total_drops=${sim.totalDropped}`,
  };

  return (
    <div className="lab-stack">
      <GuidedStoryBar
        steps={TCP_STORY}
        currentIndex={storyStep}
        onSelectStep={setStoryStep}
        onRunStepAction={runStoryStep}
      />

      <div className="lab-grid">
        <section className="visual-pane">
          <div className="controls-bar">
            <div className="input-row">
              <label className="field">
                <span>Link Capacity = {capacity} pkts/RTT</span>
                <input
                  type="range"
                  min={8}
                  max={28}
                  value={capacity}
                  onChange={(e) => setCapacity(Number(e.target.value))}
                />
              </label>

              <label className="field">
                <span>RTT Rounds = {rtts}</span>
                <input
                  type="range"
                  min={10}
                  max={30}
                  value={rtts}
                  onChange={(e) => setRtts(Number(e.target.value))}
                />
              </label>
            </div>
          </div>

          <div className="sub-card" style={{ marginBottom: 12 }}>
            <div className="card-head">
              <h4>3-Way Handshake</h4>
              <span className="status-pass">ESTABLISHED</span>
            </div>
            <div className="pill-wrap">
              <span className="mini-pill">1. Client → SYN (seq=100)</span>
              <span className="mini-pill">2. Server → SYN-ACK (ack=101)</span>
              <span className="mini-pill">3. Client → ACK (seq=101)</span>
            </div>
          </div>

          <div className="raft-canvas-card">
            <div className="card-head">
              <h3>Congestion Window (cwnd) vs Bottleneck Capacity</h3>
              <span className="muted-sm">Total Drops: <strong>{sim.totalDropped}</strong></span>
            </div>

            <svg viewBox="0 0 520 220" className="tcp-svg">
              {/* Bottleneck line */}
              {(() => {
                const capY = 195 - (capacity / maxY) * 170;
                return (
                  <>
                    <line x1={35} y1={capY} x2={505} y2={capY} stroke="#f59e0b" strokeDasharray="4 4" strokeWidth="1.3" />
                    <text x={40} y={capY - 5} fill="#f59e0b" fontSize="10">
                      Link Capacity ({capacity})
                    </text>
                  </>
                );
              })()}

              {/* cwnd polyline */}
              <polyline
                fill="none"
                stroke={noDecreaseBug ? "#f85149" : "#38bdf8"}
                strokeWidth="2.4"
                points={sim.rounds
                  .map((r, idx) => {
                    const x = 40 + (idx / Math.max(1, sim.rounds.length - 1)) * 455;
                    const y = 195 - (r.cwnd / maxY) * 170;
                    return `${x},${y}`;
                  })
                  .join(" ")}
              />

              {sim.rounds.map((r, idx) => {
                const x = 40 + (idx / Math.max(1, sim.rounds.length - 1)) * 455;
                const y = 195 - (r.cwnd / maxY) * 170;
                return (
                  <circle
                    key={r.rtt}
                    cx={x}
                    cy={y}
                    r={r.dropped > 0 ? 4.2 : 2.6}
                    fill={r.dropped > 0 ? "#f85149" : "#38bdf8"}
                  />
                );
              })}
            </svg>
          </div>
        </section>

        <CodeSyncPane
          filename="tcp_aimd.ts"
          source={TCP_REFERENCE_SOURCE}
          activeLines={phaseMeta.lines}
          stepLabel={phaseMeta.label}
          breakFix={breakFix}
          onToggleBreakFix={() => {
            setCustomBackoffExpr(null);
            setNoDecreaseBug((b) => !b);
          }}
          onApplyUserLine={handleApplyUserLine}
          onChallengeSolved={onSolved}
        />
      </div>
    </div>
  );
}
