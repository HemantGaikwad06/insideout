import { ArrowRight, Sparkles } from "lucide-react";
import type { GuidedStep } from "../labs/types";

interface GuidedStoryBarProps {
  steps: GuidedStep[];
  currentIndex: number;
  onSelectStep: (index: number) => void;
  onRunStepAction: (index: number) => void;
}

export function GuidedStoryBar({
  steps,
  currentIndex,
  onSelectStep,
  onRunStepAction,
}: GuidedStoryBarProps) {
  const step = steps[currentIndex] ?? steps[0];
  const hasNext = currentIndex < steps.length - 1;

  return (
    <div className="story-bar" aria-label="Guided interactive walkthrough">
      <div className="story-top">
        <div className="story-badge">
          <Sparkles size={14} />
          <span>
            Guided Walkthrough · Step {currentIndex + 1}/{steps.length}
          </span>
        </div>
        <div className="story-dots">
          {steps.map((s, idx) => (
            <button
              key={s.title}
              type="button"
              className={`story-dot-btn ${idx === currentIndex ? "is-active" : idx < currentIndex ? "is-done" : ""}`}
              onClick={() => {
                onSelectStep(idx);
                onRunStepAction(idx);
              }}
              title={`Step ${idx + 1}: ${s.title}`}
            >
              {idx + 1}
            </button>
          ))}
        </div>
      </div>

      <div className="story-body">
        <div>
          <strong className="story-title">{step.title}</strong>
          <p className="story-desc">{step.explanation}</p>
        </div>
        <div className="story-actions">
          <button
            type="button"
            className="btn-primary"
            onClick={() => onRunStepAction(currentIndex)}
          >
            {step.actionLabel}
          </button>
          {hasNext && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                const next = currentIndex + 1;
                onSelectStep(next);
                onRunStepAction(next);
              }}
            >
              Next <ArrowRight size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
