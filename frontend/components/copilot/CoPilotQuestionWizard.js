"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CornerDownLeft, HelpCircle } from "lucide-react";
import { parseNumberedOptionInput } from "@/lib/copilotApi";

/**
 * Step-by-step numbered clarification wizard (1/N -> 2/N -> ... -> N/N).
 * Supports clicking numbered options, pressing 1-9 keys, typing option number(s)
 * like "1" or "1, 3", entering a custom "Other" answer, skipping, and navigating
 * back/forward with arrows before updating the project plan in a single batch.
 */
export default function CoPilotQuestionWizard({
  questions = [],
  activeIndex = 0,
  draftAnswers = {},
  busy = false,
  onIndexChange,
  onRecordDraft,
  onFinishBatch,
  onSkipAllRemaining = null,
}) {
  const [minimized, setMinimized] = useState(false);
  const [otherText, setOtherText] = useState("");
  const [selectedIndices, setSelectedIndices] = useState([]);
  const [localError, setLocalError] = useState("");
  const otherInputRef = useRef(null);

  const total = questions.length;
  const safeIndex = Math.max(0, Math.min(activeIndex, Math.max(0, total - 1)));
  const current = questions[safeIndex] || null;
  const options = useMemo(
    () => (Array.isArray(current?.suggested_answers) ? current.suggested_answers : []),
    [current]
  );

  // Sync local selection whenever user navigates between questions.
  useEffect(() => {
    if (!current) return;
    setLocalError("");
    const existing = draftAnswers[current.id]?.answer ?? current.answer ?? "";
    if (!existing) {
      setSelectedIndices([]);
      setOtherText("");
      return;
    }
    const parts = existing.split(";").map((s) => s.trim()).filter(Boolean);
    const matched = [];
    for (const part of parts) {
      const idx = options.findIndex((opt) => opt.toLowerCase() === part.toLowerCase());
      if (idx >= 0) matched.push(idx + 1);
    }
    if (matched.length === parts.length && matched.length > 0) {
      setSelectedIndices(matched);
      setOtherText("");
    } else {
      setSelectedIndices([]);
      setOtherText(existing);
    }
  }, [current, options, draftAnswers]);

  const pendingDraftCount = useMemo(
    () =>
      questions.filter((q) => {
        const d = draftAnswers[q.id];
        if (d) return d.status === "ANSWERED" && Boolean(String(d.answer || "").trim());
        return false;
      }).length,
    [questions, draftAnswers]
  );

  const commitAndAdvance = (status, answerText) => {
    if (!current) return;
    const nextDrafts = {
      ...draftAnswers,
      [current.id]: {
        question_id: current.id,
        status,
        answer: status === "ANSWERED" ? String(answerText || "").trim() : "",
      },
    };
    onRecordDraft(nextDrafts);
    setLocalError("");

    // Find next unanswered question; if all answered/skipped, submit batch cleanly!
    const isResolved = (q) => {
      const d = nextDrafts[q.id];
      if (d) return true;
      return q.status === "ANSWERED" || q.status === "SKIPPED";
    };
    let nextIdx = -1;
    for (let i = safeIndex + 1; i < total; i += 1) {
      if (!isResolved(questions[i])) {
        nextIdx = i;
        break;
      }
    }
    if (nextIdx === -1) {
      for (let i = 0; i < safeIndex; i += 1) {
        if (!isResolved(questions[i])) {
          nextIdx = i;
          break;
        }
      }
    }
    if (nextIdx >= 0) {
      onIndexChange(nextIdx);
    } else {
      onFinishBatch(nextDrafts);
    }
  };

  const handleContinue = () => {
    if (!current || busy) return;
    if (otherText.trim()) {
      const parsed = parseNumberedOptionInput(otherText, options);
      if (parsed.kind === "skip") {
        commitAndAdvance("SKIPPED", "");
        return;
      }
      if (parsed.kind === "other") {
        setOtherText("");
        otherInputRef.current?.focus();
        return;
      }
      commitAndAdvance("ANSWERED", parsed.answer);
      return;
    }
    if (selectedIndices.length > 0) {
      const labels = selectedIndices
        .sort((a, b) => a - b)
        .map((n) => options[n - 1])
        .filter(Boolean);
      commitAndAdvance("ANSWERED", labels.join("; "));
      return;
    }
    setLocalError(`Select an option (1–${options.length}), enter a number or custom answer, or click Skip.`);
  };

  const handleOptionClick = (oneBasedIdx) => {
    if (busy) return;
    setLocalError("");
    setOtherText("");
    setSelectedIndices((prev) =>
      prev.includes(oneBasedIdx) ? prev.filter((n) => n !== oneBasedIdx) : [oneBasedIdx]
    );
  };

  // Number keys 1..N+1 work directly when focus isn't inside an input/textarea.
  useEffect(() => {
    if (minimized || !current || busy) return undefined;
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase() || "";
      if (tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[1-9]$/.test(e.key)) {
        const num = Number.parseInt(e.key, 10);
        if (num >= 1 && num <= options.length) {
          e.preventDefault();
          setOtherText("");
          setLocalError("");
          setSelectedIndices([num]);
        } else if (num === options.length + 1) {
          e.preventDefault();
          otherInputRef.current?.focus();
        }
      } else if (e.key === "Enter" && selectedIndices.length > 0) {
        e.preventDefault();
        handleContinue();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (!current) return null;

  const isLastUnresolved =
    questions.filter((q) => {
      if (q.id === current.id) return false;
      const d = draftAnswers[q.id];
      return !(d || q.status === "ANSWERED" || q.status === "SKIPPED");
    }).length === 0;

  return (
    <div className="cp-wizard" role="region" aria-label="Step-by-step clarification questions">
      <div className="cp-wizard__head">
        <div className="cp-wizard__title-wrap">
          <HelpCircle size={16} className="cp-wizard__qicon" aria-hidden="true" />
          <div>
            <strong className="cp-wizard__question">{current.question}</strong>
            {!minimized && current.why_it_matters && (
              <p className="cp-micro" style={{ marginTop: "0.18rem" }}>
                {current.related_area} · {current.priority}
                {current.optional ? " · Optional" : ""} — {current.why_it_matters}
              </p>
            )}
          </div>
        </div>

        <div className="cp-wizard__nav">
          <button
            type="button"
            className="cp-wizard__icon-btn"
            aria-label="Previous question"
            disabled={safeIndex === 0 || busy}
            onClick={() => onIndexChange(safeIndex - 1)}
          >
            <ChevronLeft size={15} />
          </button>
          <span className="cp-wizard__counter" aria-live="polite">
            {safeIndex + 1}/{total}
          </span>
          <button
            type="button"
            className="cp-wizard__icon-btn"
            aria-label="Next question"
            disabled={safeIndex >= total - 1 || busy}
            onClick={() => onIndexChange(safeIndex + 1)}
          >
            <ChevronRight size={15} />
          </button>
          <button
            type="button"
            className="cp-wizard__icon-btn"
            aria-label={minimized ? "Expand question" : "Collapse question"}
            onClick={() => setMinimized((m) => !m)}
          >
            {minimized ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        </div>
      </div>

      {!minimized && (
        <div className="cp-wizard__body">
          <div className="cp-wizard__options" role="group" aria-label="Answer options">
            {options.map((opt, idx) => {
              const num = idx + 1;
              const isSelected = selectedIndices.includes(num);
              return (
                <button
                  key={`${current.id}-${num}`}
                  type="button"
                  className={`cp-wizard__opt ${isSelected ? "is-selected" : ""}`}
                  aria-pressed={isSelected}
                  disabled={busy}
                  onClick={() => handleOptionClick(num)}
                >
                  <span className="cp-wizard__num">{num}</span>
                  <span className="cp-wizard__opt-text">
                    {idx === 0 && <em className="cp-wizard__rec">(Recommended) </em>}
                    {opt}
                  </span>
                </button>
              );
            })}

            <div className={`cp-wizard__opt cp-wizard__opt--other ${otherText.trim() ? "is-selected" : ""}`}>
              <span className="cp-wizard__num">{options.length + 1}</span>
              <input
                ref={otherInputRef}
                type="text"
                className="cp-wizard__other-input"
                placeholder="Other (write your answer or enter option number e.g. 1 or 1, 2)"
                value={otherText}
                disabled={busy}
                onChange={(e) => {
                  setOtherText(e.target.value);
                  if (e.target.value.trim()) setSelectedIndices([]);
                  if (localError) setLocalError("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleContinue();
                  }
                }}
                aria-label="Enter option number or custom answer"
              />
            </div>
          </div>

          {localError && <p className="cp-wizard__error" role="alert">{localError}</p>}

          <div className="cp-wizard__footer">
            <span className="cp-micro">
              Tap or press <strong>1–{options.length + 1}</strong> ·{" "}
              {pendingDraftCount > 0 ? `${pendingDraftCount} answered so far` : "Multi-select via e.g. 1, 2"}
            </span>
            <div className="cp-inline-actions">
              {pendingDraftCount > 0 && !isLastUnresolved && (
                <button
                  type="button"
                  className="cp-btn cp-btn--secondary cp-btn--sm"
                  disabled={busy}
                  onClick={() => onFinishBatch(draftAnswers)}
                >
                  Apply Now
                </button>
              )}
              <button
                type="button"
                className="cp-btn cp-btn--ghost cp-btn--sm"
                disabled={busy}
                onClick={() => commitAndAdvance("SKIPPED", "")}
              >
                Skip
              </button>
              {onSkipAllRemaining && total > 1 && !isLastUnresolved && (
                <button
                  type="button"
                  className="cp-btn cp-btn--ghost cp-btn--sm"
                  disabled={busy}
                  onClick={onSkipAllRemaining}
                >
                  Skip All
                </button>
              )}
              <button
                type="button"
                className="cp-btn cp-wizard__continue cp-btn--sm"
                disabled={busy}
                onClick={handleContinue}
              >
                <span>{busy ? "Updating…" : isLastUnresolved ? "Finish & Update" : "Continue"}</span>
                <CornerDownLeft size={13} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
