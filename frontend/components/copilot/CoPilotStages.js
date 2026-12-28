"use client";

import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from "lucide-react";

/**
 * Genuine 7-stage processing progress display driven strictly by real
 * Server-Sent Events emitted from POST /api/v1/copilot/analyze/stream.
 */
export default function CoPilotStages({ stages = [], error = "", onRetry = null }) {
  const completedCount = stages.filter((s) => s.status === "completed").length;

  return (
    <div className="cp-stages" role="status" aria-live="polite" aria-label="AI analysis progress">
      <div className="cp-stages__head">
        <div>
          <span className="cp-eyebrow">LIVE PROCESSING PIPELINE</span>
          <h3 className="cp-panel-title">
            {error
              ? "Analysis paused — action required"
              : completedCount === stages.length
                ? "All 7 stages completed"
                : "Analysing your project idea…"}
          </h3>
        </div>
        <span className="cp-mono-pill">
          {completedCount} / {stages.length} STAGES
        </span>
      </div>

      <div className="cp-progress-track" aria-hidden="true">
        <div
          className="cp-progress-fill"
          style={{ width: `${Math.round((completedCount / Math.max(1, stages.length)) * 100)}%` }}
        />
      </div>

      <ol className="cp-stage-list">
        {stages.map((stage) => (
          <li key={stage.id} className={`cp-stage-row is-${stage.status}`}>
            <span className="cp-stage-icon" aria-hidden="true">
              {stage.status === "completed" ? (
                <CheckCircle2 size={16} />
              ) : stage.status === "in_progress" ? (
                <Loader2 size={16} className="cp-spin" />
              ) : stage.status === "error" ? (
                <AlertTriangle size={16} />
              ) : (
                <span className="cp-stage-dot" />
              )}
            </span>
            <div className="cp-stage-body">
              <div className="cp-stage-title-row">
                <span className="cp-stage-num">{stage.number}</span>
                <strong>{stage.title}</strong>
                <span className="cp-stage-state">
                  {stage.status === "completed"
                    ? "Completed"
                    : stage.status === "in_progress"
                      ? "Processing"
                      : stage.status === "error"
                        ? "Failed"
                        : "Waiting"}
                </span>
              </div>
              <p className="cp-stage-msg">{stage.message || stage.description}</p>
            </div>
          </li>
        ))}
      </ol>

      {error && (
        <div className="cp-alert cp-alert--error" role="alert">
          <AlertTriangle size={16} />
          <span>{error}</span>
          {onRetry && (
            <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={onRetry}>
              <RefreshCw size={13} />
              <span>Retry Analysis</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
