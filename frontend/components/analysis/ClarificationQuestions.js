"use client";

import { useMemo, useState } from "react";
import CopyButton from "@/components/common/CopyButton";
import StatusBadge from "@/components/common/StatusBadge";
import {
  EditIcon,
  MessageSquareIcon,
  PlusCircleIcon,
  TrashIcon,
  XIcon,
} from "@/components/common/Icons";

const PRIORITY_META = {
  HIGH: { label: "High Priority", variant: "missing" },
  MEDIUM: { label: "Medium Priority", variant: "unclear" },
  LOW: { label: "Low Priority", variant: "neutral" },
};

const FILTERS = [
  { key: "ALL", label: "All Priorities" },
  { key: "HIGH", label: "High Priority" },
  { key: "MEDIUM", label: "Medium Priority" },
  { key: "LOW", label: "Low Priority" },
];

export default function ClarificationQuestions({
  aiQuestions = [],
  sampleQuestions = [],
  customQuestions = [],
  isSampleMode = false,
  onAddQuestion,
  onEditQuestion,
  onRemoveQuestion,
  onCopyResult,
}) {
  const [filter, setFilter] = useState("ALL");
  const [questionText, setQuestionText] = useState("");
  const [priority, setPriority] = useState("HIGH");
  const [formError, setFormError] = useState("");

  const [editingId, setEditingId] = useState(null);
  const [editingOrigin, setEditingOrigin] = useState("user");
  const [editingText, setEditingText] = useState("");
  const [editingPriority, setEditingPriority] = useState("HIGH");

  const combined = useMemo(() => {
    const base = isSampleMode
      ? sampleQuestions.map((item) => ({ ...item, origin: "sample" }))
      : aiQuestions.map((item) => ({ ...item, origin: "ai" }));
    const custom = customQuestions.map((item) => ({ ...item, origin: "user" }));
    return [...base, ...custom];
  }, [isSampleMode, sampleQuestions, aiQuestions, customQuestions]);

  const filtered = useMemo(() => {
    if (filter === "ALL") return combined;
    return combined.filter((item) => item.priority === filter);
  }, [combined, filter]);

  const allCopyText = useMemo(() => {
    if (filtered.length === 0) return "";
    const header = isSampleMode
      ? "Client Clarification Questions (includes illustrative sample preview — not live AI output)\n\n"
      : "Client Clarification Questions\n\n";
    const lines = filtered.map(
      (item, index) =>
        `${index + 1}. [${PRIORITY_META[item.priority]?.label ?? item.priority}] ${item.question}`
    );
    return header + lines.join("\n");
  }, [filtered, isSampleMode]);

  const handleAdd = (event) => {
    event.preventDefault();
    const trimmed = questionText.trim();
    if (trimmed.length < 5) {
      setFormError("Please enter a clear question (at least 5 characters).");
      return;
    }
    setFormError("");
    onAddQuestion?.({ question: trimmed, priority });
    setQuestionText("");
  };

  const startEdit = (item) => {
    setEditingId(item.id);
    setEditingOrigin(item.origin);
    setEditingText(item.question);
    setEditingPriority(item.priority);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditingText("");
  };

  const saveEdit = () => {
    const trimmed = editingText.trim();
    if (trimmed.length < 5) return;
    onEditQuestion?.({
      id: editingId,
      origin: editingOrigin,
      question: trimmed,
      priority: editingPriority,
    });
    setEditingId(null);
    setEditingText("");
  };

  return (
    <section className="card" aria-labelledby="clarification-heading">
      <div className="card-header">
        <div>
          <div className="req-section__title-row">
            <h2 id="clarification-heading" className="card-title">
              Client Clarification Questions
            </h2>
            <StatusBadge
              label={`${combined.length}`}
              variant="accent"
              className="status-badge--compact"
            />
          </div>
          <p className="card-subtitle">
            Prioritised follow-up questions to send to the client. Edit, copy, add, or remove
            questions freely—no client answers are ever fabricated.
          </p>
        </div>

        <CopyButton
          text={allCopyText}
          label="Copy All"
          copiedLabel="Copied All"
          onResult={onCopyResult}
        />
      </div>

      <div className="filter-pills" role="tablist" aria-label="Filter clarification questions by priority">
        {FILTERS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={filter === item.key}
            className={`filter-pill ${filter === item.key ? "is-active" : ""}`}
            onClick={() => setFilter(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <form className="inline-add-form" onSubmit={handleAdd}>
        <input
          type="text"
          className="text-input"
          placeholder="Add your own clarification question for the client..."
          value={questionText}
          onChange={(e) => {
            setQuestionText(e.target.value);
            if (formError) setFormError("");
          }}
          aria-label="New clarification question"
        />
        <select
          className="select-input"
          value={priority}
          onChange={(e) => setPriority(e.target.value)}
          aria-label="Question priority"
        >
          <option value="HIGH">High Priority</option>
          <option value="MEDIUM">Medium Priority</option>
          <option value="LOW">Low Priority</option>
        </select>
        <button type="submit" className="btn btn--secondary">
          <PlusCircleIcon size={16} />
          <span>Add Question</span>
        </button>
      </form>
      {formError && (
        <p className="form-hint form-hint--error" role="alert">
          {formError}
        </p>
      )}

      {filtered.length === 0 ? (
        <div className="bucket-empty">
          <MessageSquareIcon size={22} className="bucket-empty__icon" />
          <p className="bucket-empty__title">No clarification questions yet.</p>
          <p className="bucket-empty__desc">
            Analyse a project request with AI on the New Request page, add your own question
            above, or toggle Sample Preview to view illustrative questions.
          </p>
        </div>
      ) : (
        <ul className="question-list">
          {filtered.map((item) => {
            const meta = PRIORITY_META[item.priority] ?? PRIORITY_META.MEDIUM;
            const isEditable = item.origin === "ai" || item.origin === "user";
            const isEditing = editingId === item.id;
            const originClass =
              item.origin === "sample"
                ? "origin-tag--sample"
                : item.origin === "ai"
                  ? "origin-tag--ai"
                  : "origin-tag--user";
            const originLabel =
              item.origin === "sample"
                ? "Sample Preview"
                : item.origin === "ai"
                  ? "AI-suggested"
                  : "User-created";

            return (
              <li key={item.id} className="question-item">
                <div className="question-item__content">
                  <div className="question-item__meta">
                    <StatusBadge
                      label={meta.label}
                      variant={meta.variant}
                      className="status-badge--compact"
                    />
                    <span className={`origin-tag ${originClass}`}>{originLabel}</span>
                  </div>

                  {isEditing ? (
                    <div className="checklist-edit-row">
                      <input
                        type="text"
                        className="text-input text-input--sm"
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        aria-label="Edit clarification question"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            saveEdit();
                          } else if (e.key === "Escape") {
                            cancelEdit();
                          }
                        }}
                      />
                      <select
                        className="select-input select-input--sm"
                        value={editingPriority}
                        onChange={(e) => setEditingPriority(e.target.value)}
                        aria-label="Edit question priority"
                      >
                        <option value="HIGH">High Priority</option>
                        <option value="MEDIUM">Medium Priority</option>
                        <option value="LOW">Low Priority</option>
                      </select>
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        onClick={saveEdit}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={cancelEdit}
                        aria-label="Cancel editing question"
                      >
                        <XIcon size={15} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <p className="question-item__text">&ldquo;{item.question}&rdquo;</p>
                      {item.rationale && <p className="question-item__rationale">{item.rationale}</p>}
                    </>
                  )}
                </div>

                {!isEditing && (
                  <div className="question-item__actions">
                    <CopyButton text={item.question} label="Copy" onResult={onCopyResult} />
                    {isEditable && (
                      <>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => startEdit(item)}
                          aria-label={`Edit question: ${item.question}`}
                        >
                          <EditIcon size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn--danger"
                          onClick={() => onRemoveQuestion?.(item.id, item.origin)}
                          aria-label={`Remove question: ${item.question}`}
                        >
                          <TrashIcon size={15} />
                        </button>
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
