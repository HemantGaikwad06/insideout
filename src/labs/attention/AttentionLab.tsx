import { useMemo, useState } from "react";
import { CodeSyncPane } from "../../components/CodeSyncPane";
import { GuidedStoryBar } from "../../components/GuidedStoryBar";
import { evalSafeExpr } from "../codePatch";
import type { GuidedStep } from "../types";
import {
  ATTENTION_PRESETS,
  runSelfAttention,
  type AttentionPhase,
} from "./engine";
import { ATTENTION_PHASE_LINES, ATTENTION_REFERENCE_SOURCE } from "./reference";

const ATTENTION_STORY: GuidedStep[] = [
  {
    title: "See how 'it' resolves back to 'cat'",
    explanation:
      "Transformers compare every token's Query against earlier Keys. With the Pronoun Link prompt, click 'it' to inspect which earlier word gets the strongest attention weight.",
    actionLabel: "Focus Token 'it'",
  },
  {
    title: "Lower Temperature to sharpen focus",
    explanation:
      "Temperature scales logits before softmax. Dropping temperature from 1.0 to 0.35 concentrates probability onto the strongest match.",
    actionLabel: "Set Temp = 0.35",
  },
  {
    title: "Break It: Drop 1 / sqrt(d_k) scaling",
    explanation:
      "At d_k = 64, unscaled dot products grow huge. Softmax saturates to 100% / 0%, crushing entropy and killing gradients during training.",
    actionLabel: "Inject Scaling Bug",
  },
  {
    title: "Fix It: Restore 1 / sqrt(d_k) scaling",
    explanation:
      "Dividing logits by sqrt(d_k) keeps variance ~1.0 regardless of embedding width, restoring smooth multi-token attention.",
    actionLabel: "Apply Fix",
  },
];

export function AttentionLab({ onSolved }: { onSolved?: () => void }) {
  const [tokenText, setTokenText] = useState(ATTENTION_PRESETS["Pronoun Link"].join(" "));
  const [dk, setDk] = useState(64);
  const [temperature, setTemperature] = useState(1.0);
  const [causalMask, setCausalMask] = useState(true);
  const [dropScaleBug, setDropScaleBug] = useState(false);
  const [scaleOverride, setScaleOverride] = useState<number | undefined>(undefined);
  const [phase, setPhase] = useState<AttentionPhase>("softmax");
  const [selectedQuery, setSelectedQuery] = useState(4);
  const [hoveredKey, setHoveredKey] = useState<number>(1);
  const [storyStep, setStoryStep] = useState(0);

  const runStoryStep = (idx: number) => {
    setStoryStep(idx);
    setScaleOverride(undefined);
    if (idx === 0) {
      setTokenText(ATTENTION_PRESETS["Pronoun Link"].join(" "));
      setDk(64);
      setTemperature(1.0);
      setCausalMask(true);
      setDropScaleBug(false);
      setSelectedQuery(4);
      setHoveredKey(1);
      setPhase("softmax");
    } else if (idx === 1) {
      setTemperature(0.35);
      setDropScaleBug(false);
      setSelectedQuery(4);
      setPhase("softmax");
    } else if (idx === 2) {
      setDk(64);
      setTemperature(1.0);
      setDropScaleBug(true);
      setPhase("scores");
    } else if (idx === 3) {
      setDropScaleBug(false);
      setTemperature(1.0);
      setPhase("output");
      onSolved?.();
    }
  };

  const tokens = useMemo(() => {
    const parsed = tokenText
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 8);
    return parsed.length > 0 ? parsed : ["The", "cat", "sat"];
  }, [tokenText]);

  const safeQueryIdx = Math.min(selectedQuery, tokens.length - 1);
  const safeKeyIdx = Math.min(hoveredKey, tokens.length - 1);

  const result = useMemo(
    () =>
      runSelfAttention({
        tokens,
        dk,
        temperature,
        causalMask,
        dropScaleBug,
        scaleOverride,
      }),
    [tokens, dk, temperature, causalMask, dropScaleBug, scaleOverride],
  );

  const phaseMeta = ATTENTION_PHASE_LINES[phase];
  const entropyThreshold = 0.45;
  const passed = result.meanEntropy >= entropyThreshold;

  const handleApplyUserLine = (editedLine: string): string | null => {
    try {
      const val = Number(evalSafeExpr(editedLine, { dk }));
      if (!Number.isFinite(val) || val <= 0) {
        return "Scale must evaluate to a positive finite number (e.g. `1 / Math.sqrt(dk)`).";
      }
      setScaleOverride(val);
      const isStillBuggy = val > 0.5 && dk >= 16;
      setDropScaleBug(isStillBuggy);
      if (!isStillBuggy) {
        onSolved?.();
      }
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : "Invalid expression";
    }
  };

  const rawDot = result.rawScores[safeQueryIdx]?.[safeKeyIdx] ?? 0;
  const scaledLogit = result.scaledScores[safeQueryIdx]?.[safeKeyIdx] ?? 0;
  const weightVal = result.weights[safeQueryIdx]?.[safeKeyIdx] ?? 0;
  const cellMasked = causalMask && safeKeyIdx > safeQueryIdx;

  const breakFix = {
    broken: dropScaleBug,
    title: "Unscaled Dot-Product Softmax Collapse",
    symptom:
      "Without 1 / sqrt(d_k) scaling, dot products grow with sqrt(d_k) and push softmax into extreme 1.0 / 0.0 saturation—vanishing gradients.",
    hint: "Scaling by 1 / sqrt(d_k) keeps logit variance near 1 so tokens share smooth attention weights.",
    brokenLine: 10,
    brokenCode: "  const scale = 1; // BUG: logits explode as d_k grows",
    fixedCode: "  const scale = 1 / Math.sqrt(dk);",
    passed,
    metricLabel: `mean_entropy=${result.meanEntropy.toFixed(2)} bits (target >= ${entropyThreshold.toFixed(2)}) · scale=${result.scaleFactor.toFixed(3)}`,
  };

  return (
    <div className="lab-stack">
      <GuidedStoryBar
        steps={ATTENTION_STORY}
        currentIndex={storyStep}
        onSelectStep={setStoryStep}
        onRunStepAction={runStoryStep}
      />
      <div className="lab-grid">
      <section className="visual-pane">
        <div className="controls-bar">
          <div className="preset-row">
            {Object.entries(ATTENTION_PRESETS).map(([name, words]) => (
              <button
                key={name}
                type="button"
                className={`chip ${tokenText === words.join(" ") ? "is-selected" : ""}`}
                onClick={() => {
                  setTokenText(words.join(" "));
                  setSelectedQuery(Math.max(0, words.length - 2));
                }}
              >
                {name}
              </button>
            ))}
          </div>

          <div className="input-row">
            <label className="field grow">
              <span>Tokens (max 8)</span>
              <input
                type="text"
                value={tokenText}
                onChange={(e) => setTokenText(e.target.value)}
                placeholder="Type space-separated tokens..."
              />
            </label>

            <label className="field">
              <span>d_k = {dk}</span>
              <input
                type="range"
                min={4}
                max={96}
                step={4}
                value={dk}
                onChange={(e) => setDk(Number(e.target.value))}
              />
            </label>

            <label className="field">
              <span>Temp = {temperature.toFixed(2)}</span>
              <input
                type="range"
                min={0.2}
                max={2.4}
                step={0.1}
                value={temperature}
                onChange={(e) => setTemperature(Number(e.target.value))}
              />
            </label>

            <label className="toggle-field">
              <input
                type="checkbox"
                checked={causalMask}
                onChange={(e) => setCausalMask(e.target.checked)}
              />
              <span>Causal Mask</span>
            </label>
          </div>
        </div>

        <div className="stepper-row" role="tablist" aria-label="Attention pipeline steps">
          {(["project", "scores", "softmax", "output"] as AttentionPhase[]).map((p) => (
            <button
              key={p}
              type="button"
              className={`step-btn ${phase === p ? "is-active" : ""}`}
              onClick={() => setPhase(p)}
            >
              {ATTENTION_PHASE_LINES[p].label}
            </button>
          ))}
        </div>

        <div className="attention-workspace">
          <div className="matrix-card">
            <div className="card-head">
              <h3>
                {phase === "scores"
                  ? "Scaled Logits (Q · Kᵀ / √d_k)"
                  : "Attention Weights α (click a query row)"}
              </h3>
              <span className="muted-sm">
                Query: <strong>"{result.tokens[safeQueryIdx]}"</strong> (entropy{" "}
                {result.rowEntropies[safeQueryIdx]?.toFixed(2)} bits)
              </span>
            </div>

            <div className="matrix-wrap">
              <div
                className="matrix-grid"
                style={{
                  gridTemplateColumns: `88px repeat(${result.tokens.length}, minmax(52px, 1fr))`,
                }}
              >
                <div className="matrix-corner">Q \ K</div>
                {result.tokens.map((tok, j) => (
                  <div key={`col-${j}`} className="matrix-col-head">
                    {tok}
                  </div>
                ))}

                {result.tokens.map((qTok, i) => (
                  <div key={`row-${i}`} className="matrix-row-contents">
                    <button
                      type="button"
                      className={`matrix-row-head ${safeQueryIdx === i ? "is-selected" : ""}`}
                      onClick={() => setSelectedQuery(i)}
                    >
                      {qTok}
                    </button>
                    {result.tokens.map((_, j) => {
                      const masked = causalMask && j > i;
                      const weight = result.weights[i][j];
                      const logit = result.scaledScores[i][j];
                      const displayVal = masked
                        ? "−∞"
                        : phase === "scores"
                          ? logit.toFixed(1)
                          : `${Math.round(weight * 100)}%`;
                      const alpha = masked ? 0.04 : Math.min(0.92, 0.08 + weight * 0.9);
                      return (
                        <div
                          key={`cell-${i}-${j}`}
                          className={`matrix-cell ${safeQueryIdx === i ? "is-focus-row" : ""} ${
                            safeQueryIdx === i && safeKeyIdx === j ? "is-focus-cell" : ""
                          } ${masked ? "is-masked" : ""}`}
                          onMouseEnter={() => {
                            setSelectedQuery(i);
                            setHoveredKey(j);
                          }}
                          onClick={() => {
                            setSelectedQuery(i);
                            setHoveredKey(j);
                          }}
                          style={{
                            backgroundColor: masked
                              ? "rgba(255,255,255,0.03)"
                              : `rgba(56, 189, 248, ${alpha.toFixed(3)})`,
                          }}
                        >
                          {displayVal}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            <div className="formula-strip">
              <span className="formula-label">Live Equation:</span>
              <code>
                Q["{result.tokens[safeQueryIdx]}"]·K["{result.tokens[safeKeyIdx]}"] ={" "}
                {rawDot.toFixed(2)} → × {result.scaleFactor.toFixed(3)} ={" "}
                {scaledLogit.toFixed(2)} →{" "}
                {cellMasked
                  ? "masked (-∞) → 0.0%"
                  : `softmax(/ ${temperature.toFixed(2)}) = ${(weightVal * 100).toFixed(1)}%`}
              </code>
            </div>
          </div>

          <div className="inspector-split">
            <div className="sub-card">
              <h4>Token Focus: "{result.tokens[safeQueryIdx]}" attends to</h4>
              <div className="beam-list">
                {result.tokens.map((kTok, j) => {
                  const w = result.weights[safeQueryIdx][j];
                  const masked = causalMask && j > safeQueryIdx;
                  return (
                    <div key={`beam-${j}`} className="beam-row">
                      <span className="beam-tok">{kTok}</span>
                      <div className="beam-track">
                        <div
                          className="beam-fill"
                          style={{ width: `${Math.round(w * 100)}%` }}
                        />
                      </div>
                      <span className="beam-pct">
                        {masked ? "masked" : `${(w * 100).toFixed(1)}%`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="sub-card">
              <h4>
                {phase === "project"
                  ? `Query Vector Q["${result.tokens[safeQueryIdx]}"] (first 6 dims)`
                  : `Output Context Vector Σ α · V (6 dims)`}
              </h4>
              <div className="vec-bars">
                {(phase === "project"
                  ? result.queries[safeQueryIdx].slice(0, 6)
                  : result.outputs[safeQueryIdx]
                ).map((val, d) => {
                  const mag = Math.min(100, Math.abs(val) * 38);
                  return (
                    <div key={`dim-${d}`} className="vec-row">
                      <span className="vec-dim">d{d}</span>
                      <div className="vec-track">
                        <div
                          className={`vec-fill ${val >= 0 ? "pos" : "neg"}`}
                          style={{ width: `${mag}%` }}
                        />
                      </div>
                      <span className="vec-num">{val.toFixed(2)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      <CodeSyncPane
        filename="self_attention.ts"
        source={ATTENTION_REFERENCE_SOURCE}
        activeLines={phaseMeta.lines}
        stepLabel={phaseMeta.label}
        breakFix={breakFix}
        onToggleBreakFix={() => {
          setScaleOverride(undefined);
          setDropScaleBug((b) => !b);
        }}
        onApplyUserLine={handleApplyUserLine}
        onChallengeSolved={onSolved}
      />
      </div>
    </div>
  );
}
