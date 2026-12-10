import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Play, RotateCcw, Wrench } from "lucide-react";
import type { BreakFixState } from "../labs/types";

interface CodeSyncPaneProps {
  filename: string;
  source: string;
  activeLines: number[];
  stepLabel: string;
  breakFix: BreakFixState;
  onToggleBreakFix: () => void;
  onApplyUserLine?: (editedLine: string) => string | null;
  onChallengeSolved?: () => void;
}

export function CodeSyncPane({
  filename,
  source,
  activeLines,
  stepLabel,
  breakFix,
  onToggleBreakFix,
  onApplyUserLine,
  onChallengeSolved,
}: CodeSyncPaneProps) {
  const lines = source.split("\n");
  const activeSet = new Set(activeLines);
  const currentTargetLine = breakFix.broken ? breakFix.brokenCode : breakFix.fixedCode;
  const [draftLine, setDraftLine] = useState(currentTargetLine);
  const [parseError, setParseError] = useState<string | null>(null);

  useEffect(() => {
    setDraftLine(currentTargetLine);
    setParseError(null);
  }, [currentTargetLine, filename]);

  const handleRunEdit = () => {
    if (!onApplyUserLine) return;
    const err = onApplyUserLine(draftLine);
    setParseError(err);
    if (!err && breakFix.broken) {
      // Wait for parent state re-render; check happens inside parent when solved
    }
  };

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

      <div className={`breakfix-card ${breakFix.broken || !breakFix.passed ? "is-broken" : "is-fixed"}`}>
        <div className="breakfix-top">
          <div className="breakfix-heading">
            {breakFix.broken || !breakFix.passed ? (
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
              setParseError(null);
              if (breakFix.broken) {
                onChallengeSolved?.();
              }
              onToggleBreakFix();
            }}
          >
            <Wrench size={13} />
            {breakFix.broken ? "Auto-Fix" : "Inject Bug"}
          </button>
        </div>

        <p className="breakfix-symptom">
          {breakFix.broken || !breakFix.passed ? breakFix.symptom : breakFix.hint}
        </p>

        {onApplyUserLine && (
          <div className="live-edit-hint">
            <span>
              Edit line <code>{breakFix.brokenLine}</code> directly below and press{" "}
              <kbd>Enter</kbd> or click <strong>Run Line</strong>:
            </span>
          </div>
        )}

        {parseError && <div className="parse-err">{parseError}</div>}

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
            const isActive = activeSet.has(lineNum);

            if (isBrokenLine && onApplyUserLine) {
              return (
                <div
                  key={lineNum}
                  className={[
                    "code-line code-line-editable",
                    isActive ? "is-active" : "",
                    breakFix.broken || !breakFix.passed ? "is-bug" : "is-patched",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <span className="line-no">{lineNum}</span>
                  <input
                    type="text"
                    className="inline-code-input"
                    value={draftLine}
                    aria-label={`Edit line ${lineNum}`}
                    onChange={(e) => setDraftLine(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleRunEdit();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn-run-line"
                    onClick={handleRunEdit}
                    title="Execute this edited line in live simulation"
                  >
                    <Play size={11} /> Run Line
                  </button>
                  {draftLine !== currentTargetLine && (
                    <button
                      type="button"
                      className="btn-reset-line"
                      onClick={() => {
                        setDraftLine(currentTargetLine);
                        setParseError(null);
                      }}
                      title="Revert line edit"
                    >
                      <RotateCcw size={11} />
                    </button>
                  )}
                </div>
              );
            }

            const displayLine = isBrokenLine
              ? breakFix.broken
                ? breakFix.brokenCode
                : breakFix.fixedCode
              : rawLine;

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
