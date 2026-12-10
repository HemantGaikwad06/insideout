import { useMemo, useState } from "react";
import { CodeSyncPane } from "../../components/CodeSyncPane";
import {
  ATTENTION_PRESETS,
  runSelfAttention,
  type AttentionPhase,
} from "./engine";
import { ATTENTION_PHASE_LINES, ATTENTION_REFERENCE_SOURCE } from "./reference";

export function AttentionLab() {
  const [tokenText, setTokenText] = useState(ATTENTION_PRESETS["Pronoun Link"].join(" "));
  const [dk, setDk] = useState(64);
  const [temperature, setTemperature] = useState(1.0);
  const [causalMask, setCausalMask] = useState(true);
  const [dropScaleBug, setDropScaleBug] = useState(false);
  const [phase, setPhase] = useState<AttentionPhase>("softmax");
  const [selectedQuery, setSelectedQuery] = useState(4);

  const tokens = useMemo(() => {
    const parsed = tokenText
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 8);
    return parsed.length > 0 ? parsed : ["The", "cat", "sat"];
  }, [tokenText]);

  const safeQueryIdx = Math.min(selectedQuery, tokens.length - 1);

  const result = useMemo(
    () =>
      runSelfAttention({
        tokens,
        dk,
        temperature,
        causalMask,
        dropScaleBug,
      }),
    [tokens, dk, temperature, causalMask, dropScaleBug],
  );

  const phaseMeta = ATTENTION_PHASE_LINES[phase];
  const entropyThreshold = 0.45;
  const passed = !dropScaleBug && result.meanEntropy >= entropyThreshold;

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
                            masked ? "is-masked" : ""
                          }`}
                          style={{
                            backgroundColor: masked
                              ? "rgba(255,255,255,0.03)"
                              : `rgba(56, 189, 248, ${alpha.toFixed(3)})`,
                          }}
                          title={`Q[${qTok}] -> K[${result.tokens[j]}]: raw=${result.rawScores[i][j].toFixed(2)}, scaled=${logit.toFixed(2)}, weight=${(weight * 100).toFixed(1)}%`}
                        >
                          {displayVal}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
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
        onToggleBreakFix={() => setDropScaleBug((b) => !b)}
      />
    </div>
  );
}
