import { useMemo, useState } from "react";
import { CodeSyncPane } from "../../components/CodeSyncPane";
import { GuidedStoryBar } from "../../components/GuidedStoryBar";
import { evalSafeExpr } from "../codePatch";
import type { GuidedStep } from "../types";
import { runBpe, simulateKvDecode, type KvPhase } from "./engine";
import { KVCACHE_PHASE_LINES, KVCACHE_REFERENCE_SOURCE } from "./reference";

const KV_STORY: GuidedStep[] = [
  {
    title: "Watch BPE merge frequent character pairs",
    explanation:
      "LLMs don't read raw characters or whole words—Byte-Pair Encoding iteratively merges the most frequent adjacent pairs into subword tokens.",
    actionLabel: "Run 4 BPE Merges",
  },
  {
    title: "Compare Naive O(N²) vs KV-Cache O(N)",
    explanation:
      "Without caching K/V tensors from prior tokens, generating 8 tokens recomputes every earlier token from scratch. KV-Cache saves prior K/V slots.",
    actionLabel: "Decode 8 Tokens",
  },
  {
    title: "Break It: Drop Sequence Position Offset",
    explanation:
      "If cached keys lose their `pos = cache.K.length` offset, every generated token is tagged at position 0—colliding positional attention!",
    actionLabel: "Inject Pos=0 Bug",
  },
  {
    title: "Fix It: Restore Monotonic Position Offset",
    explanation:
      "Tagging each new K/V slot with `pos = cache.K.length` preserves exact token ordering with zero duplicate slots.",
    actionLabel: "Apply Fix",
  },
];

export function KvCacheLab({ onSolved }: { onSolved?: () => void }) {
  const [text, setText] = useState("low lower lowest slower slowest");
  const [maxMerges, setMaxMerges] = useState(4);
  const [promptLen, setPromptLen] = useState(4);
  const [genTokens, setGenTokens] = useState(8);
  const [dropPosBug, setDropPosBug] = useState(false);
  const [customPosLine, setCustomPosLine] = useState<string | null>(null);
  const [phase, setPhase] = useState<KvPhase>("cache");
  const [storyStep, setStoryStep] = useState(0);

  const bpe = useMemo(() => runBpe(text, maxMerges), [text, maxMerges]);
  const decodeSteps = useMemo(() => {
    const fn = customPosLine
      ? (len: number) => Number(evalSafeExpr(customPosLine, { cache: { K: { length: len } } }))
      : undefined;
    return simulateKvDecode(promptLen, genTokens, dropPosBug, fn);
  }, [promptLen, genTokens, dropPosBug, customPosLine]);
  const latest = decodeSteps[decodeSteps.length - 1];
  const speedup = latest ? (latest.naiveOps / Math.max(1, latest.cachedOps)).toFixed(1) : "1.0";
  const collisions = latest?.positionCollisions ?? 0;

  const runStoryStep = (idx: number) => {
    setStoryStep(idx);
    setCustomPosLine(null);
    if (idx === 0) {
      setMaxMerges(4);
      setDropPosBug(false);
      setPhase("tokenize");
    } else if (idx === 1) {
      setGenTokens(8);
      setDropPosBug(false);
      setPhase("decode");
    } else if (idx === 2) {
      setDropPosBug(true);
      setPhase("prefill");
    } else if (idx === 3) {
      setDropPosBug(false);
      setPhase("cache");
      onSolved?.();
    }
  };

  const phaseMeta = KVCACHE_PHASE_LINES[phase];

  const handleApplyUserLine = (editedLine: string): string | null => {
    try {
      const test0 = Number(evalSafeExpr(editedLine, { cache: { K: { length: 4 } } }));
      const test1 = Number(evalSafeExpr(editedLine, { cache: { K: { length: 5 } } }));
      if (!Number.isFinite(test0) || !Number.isFinite(test1)) {
        return "Expression must evaluate to a numeric sequence position (e.g. `cache.K.length`).";
      }
      setCustomPosLine(editedLine);
      const collides = test0 === test1;
      setDropPosBug(collides);
      if (!collides) onSolved?.();
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : "Invalid expression";
    }
  };

  const breakFix = {
    broken: dropPosBug || collisions > 0,
    title: "KV-Cache Positional Offset Collision",
    symptom: `All ${genTokens} generated tokens collided (${collisions} collisions) — attention cannot tell token order apart.`,
    hint: "Using `pos = cache.K.length` assigns every cached K/V entry a unique monotonic sequence index.",
    brokenLine: 19,
    brokenCode: "  const pos = 0; // BUG: overwrites sequence position for every cached token",
    fixedCode: "  const pos = cache.K.length;",
    passed: !dropPosBug && collisions === 0,
    metricLabel: `speedup=${speedup}x · collisions=${collisions} · cached_slots=${latest?.cachedSlots.length ?? 0}`,
  };

  return (
    <div className="lab-stack">
      <GuidedStoryBar
        steps={KV_STORY}
        currentIndex={storyStep}
        onSelectStep={setStoryStep}
        onRunStepAction={runStoryStep}
      />

      <div className="lab-grid">
        <section className="visual-pane">
          <div className="controls-bar">
            <div className="input-row">
              <label className="field grow">
                <span>BPE Training Text</span>
                <input
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </label>

              <label className="field">
                <span>BPE Merges = {maxMerges}</span>
                <input
                  type="range"
                  min={0}
                  max={8}
                  value={maxMerges}
                  onChange={(e) => {
                    setPhase("tokenize");
                    setMaxMerges(Number(e.target.value));
                  }}
                />
              </label>

              <label className="field">
                <span>Prompt = {promptLen}</span>
                <input
                  type="range"
                  min={2}
                  max={8}
                  value={promptLen}
                  onChange={(e) => {
                    setPhase("decode");
                    setPromptLen(Number(e.target.value));
                  }}
                />
              </label>

              <label className="field">
                <span>Generated = {genTokens}</span>
                <input
                  type="range"
                  min={2}
                  max={12}
                  value={genTokens}
                  onChange={(e) => {
                    setPhase("decode");
                    setGenTokens(Number(e.target.value));
                  }}
                />
              </label>
            </div>
          </div>

          <div className="sub-card">
            <div className="card-head">
              <h4>BPE Subword Vocabulary ({bpe.initialTokens.length} chars → {bpe.finalTokens.length} tokens)</h4>
              <span className="muted-sm">{bpe.merges.length} merges applied</span>
            </div>
            <div className="pill-wrap">
              {bpe.finalTokens.map((tok, i) => (
                <span key={`${tok}-${i}`} className="mini-pill">
                  {tok}
                </span>
              ))}
            </div>
            {bpe.merges.length > 0 && (
              <div className="merge-list">
                {bpe.merges.map((m, idx) => (
                  <span key={idx} className="muted-sm">
                    #{idx + 1}: <code>{m.pair}</code> → <strong>{m.merged}</strong>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="inspector-split">
            <div className="sub-card">
              <h4>Compute Cost: Naive O(N²) vs KV-Cache O(N)</h4>
              <div className="beam-list">
                <div className="beam-row">
                  <span className="beam-tok">Naive</span>
                  <div className="beam-track">
                    <div className="beam-fill" style={{ width: "100%", background: "var(--red)" }} />
                  </div>
                  <span className="beam-pct">{latest?.naiveOps ?? 0} ops</span>
                </div>
                <div className="beam-row">
                  <span className="beam-tok">KV-Cache</span>
                  <div className="beam-track">
                    <div
                      className="beam-fill"
                      style={{
                        width: `${Math.round(((latest?.cachedOps ?? 1) / Math.max(1, latest?.naiveOps ?? 1)) * 100)}%`,
                        background: "var(--green)",
                      }}
                    />
                  </div>
                  <span className="beam-pct">{latest?.cachedOps ?? 0} ops</span>
                </div>
              </div>
              <p className="muted-sm" style={{ marginTop: 8 }}>
                KV-Cache performs <strong>{speedup}x fewer</strong> attention ops at {promptLen + genTokens} total context length.
              </p>
            </div>

            <div className="sub-card">
              <h4>KV-Cache Sequence Slots ({collisions} collisions)</h4>
              <div className="pill-wrap">
                {latest?.cachedSlots.map((slot, idx) => {
                  const isCollision = idx >= promptLen && slot.pos === 0;
                  return (
                    <span
                      key={idx}
                      className={`mini-pill ${isCollision ? "pill-danger" : ""}`}
                    >
                      [{slot.pos}] {slot.token}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        <CodeSyncPane
          filename="kv_cache.ts"
          source={KVCACHE_REFERENCE_SOURCE}
          activeLines={phaseMeta.lines}
          stepLabel={phaseMeta.label}
          breakFix={breakFix}
          onToggleBreakFix={() => {
            setCustomPosLine(null);
            setDropPosBug((b) => !b);
          }}
          onApplyUserLine={handleApplyUserLine}
          onChallengeSolved={onSolved}
        />
      </div>
    </div>
  );
}
