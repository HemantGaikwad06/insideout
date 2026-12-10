import { AlertTriangle, CheckCircle2, Wrench } from "lucide-react";
import type { BreakFixState } from "../labs/types";

interface CodeSyncPaneProps {
  filename: string;
  source: string;
  activeLines: number[];
  stepLabel: string;
  breakFix: BreakFixState;
  onToggleBreakFix: () => void;
  onChallengeSolved?: () => void;
}

export function CodeSyncPane({
  filename,
  source,
  activeLines,
  stepLabel,
  breakFix,
  onToggleBreakFix,
  onChallengeSolved,
}: CodeSyncPaneProps) {
  const lines = source.split("\n");
  const activeSet = new Set(activeLines);

  return (
    <aside className="code-pane" aria-label="Synchronized reference implementation">
      <div className="code-pane-header">
        <div className="code-pane-title">
          <span className="dot dot-cyan" />
          <code>{filename}</code>
          <span className="loc-pill">{lines.length} lines · 0 deps</span>
        </div>
        <span className="step-pill">{stepLabel}</span>
      </div>

      <div className={`breakfix-card ${breakFix.broken ? "is-broken" : "is-fixed"}`}>
        <div className="breakfix-top">
          <div className="breakfix-heading">
            {breakFix.broken ? (
              <AlertTriangle size={16} className="icon-danger" />
            ) : (
              <CheckCircle2 size={16} className="icon-ok" />
            )}
            <strong>Break &amp; Fix: {breakFix.title}</strong>
          </div>
          <button
            type="button"
            className={`btn-sm ${breakFix.broken ? "btn-fix" : "btn-break"}`}
            onClick={() => {
              if (breakFix.broken) {
                onChallengeSolved?.();
              }
              onToggleBreakFix();
            }}
          >
            <Wrench size={13} />
            {breakFix.broken ? "Apply Fix" : "Inject Bug"}
          </button>
        </div>
        <p className="breakfix-symptom">{breakFix.broken ? breakFix.symptom : breakFix.hint}</p>
        <div className="breakfix-status">
          <span className={breakFix.passed ? "status-pass" : "status-fail"}>
            {breakFix.passed ? "PASS" : "FAIL"}
          </span>
          <code>{breakFix.metricLabel}</code>
        </div>
      </div>

      <div className="code-scroll">
        <pre className="code-pre">
          {lines.map((rawLine, idx) => {
            const lineNum = idx + 1;
            const isBrokenLine = lineNum === breakFix.brokenLine;
            const displayLine = isBrokenLine
              ? breakFix.broken
                ? breakFix.brokenCode
                : breakFix.fixedCode
              : rawLine;
            const isActive = activeSet.has(lineNum);

            return (
              <div
                key={lineNum}
                className={[
                  "code-line",
                  isActive ? "is-active" : "",
                  isBrokenLine && breakFix.broken ? "is-bug" : "",
                  isBrokenLine && !breakFix.broken ? "is-patched" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span className="line-no">{lineNum}</span>
                <span className="line-code">{displayLine || " "}</span>
              </div>
            );
          })}
        </pre>
      </div>
    </aside>
  );
}
