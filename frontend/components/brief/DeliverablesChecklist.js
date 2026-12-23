"use client";

import { useMemo, useState } from "react";
import StatusBadge from "@/components/common/StatusBadge";
import {
  CheckIcon,
  EditIcon,
  ListChecksIcon,
  PlusCircleIcon,
  TrashIcon,
  XIcon,
} from "@/components/common/Icons";

const ORIGIN_META = {
  user: { label: "User-created", className: "origin-tag--user" },
  ai: { label: "AI-suggested", className: "origin-tag--ai" },
  sample: { label: "Sample Preview", className: "origin-tag--sample" },
};

export default function DeliverablesChecklist({
  items = [],
  onAdd,
  onToggle,
  onEdit,
  onRemove,
}) {
  const [newText, setNewText] = useState("");
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("ALL"); // "ALL" | "ACTIVE" | "COMPLETED"
  const [editingId, setEditingId] = useState(null);
  const [editingText, setEditingText] = useState("");

  const completedCount = items.filter((item) => item.completed).length;
  const totalCount = items.length;
  const progressPct = totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);

  const visibleItems = useMemo(() => {
    if (filter === "ACTIVE") return items.filter((item) => !item.completed);
    if (filter === "COMPLETED") return items.filter((item) => item.completed);
    return items;
  }, [items, filter]);

  const handleAdd = (event) => {
    event.preventDefault();
    const trimmed = newText.trim();
    if (!trimmed) {
      setError("Please describe the deliverable before adding it.");
      return;
    }
    setError("");
    onAdd?.(trimmed);
    setNewText("");
  };

  const startEdit = (item) => {
    setEditingId(item.id);
    setEditingText(item.text);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditingText("");
  };

  const saveEdit = (id) => {
    const trimmed = editingText.trim();
    if (!trimmed) return;
    onEdit?.(id, trimmed);
    setEditingId(null);
    setEditingText("");
  };

  return (
    <section className="card" aria-labelledby="deliverables-heading">
      <div className="card-header">
        <div>
          <div className="req-section__title-row">
            <h2 id="deliverables-heading" className="card-title">
              Deliverables Checklist
            </h2>
            <StatusBadge
              label={`${completedCount} / ${totalCount} done`}
              variant={totalCount > 0 && completedCount === totalCount ? "confirmed" : "neutral"}
              className="status-badge--compact"
            />
          </div>
          <p className="card-subtitle">
            User-created items are clearly distinguished from future AI-suggested items.
          </p>
        </div>

        <span className="progress-pct" aria-label={`Completion percentage: ${progressPct}%`}>
          {progressPct}%
        </span>
      </div>

      <div
        className="progress-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progressPct}
        aria-label="Deliverables completion progress"
      >
        <div className="progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      <form className="inline-add-form" onSubmit={handleAdd}>
        <input
          type="text"
          className="text-input"
          placeholder="Add a deliverable (e.g., Responsive checkout flow)..."
          value={newText}
          onChange={(e) => {
            setNewText(e.target.value);
            if (error) setError("");
          }}
          aria-label="New deliverable"
        />
        <button type="submit" className="btn btn--primary">
          <PlusCircleIcon size={16} />
          <span>Add Deliverable</span>
        </button>
      </form>
      {error && (
        <p className="form-hint form-hint--error" role="alert">
          {error}
        </p>
      )}

      <div className="filter-pills" role="tablist" aria-label="Filter deliverables">
        {[
          { key: "ALL", label: `All (${totalCount})` },
          { key: "ACTIVE", label: `Active (${totalCount - completedCount})` },
          { key: "COMPLETED", label: `Completed (${completedCount})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={filter === tab.key}
            className={`filter-pill ${filter === tab.key ? "is-active" : ""}`}
            onClick={() => setFilter(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {visibleItems.length === 0 ? (
        <div className="bucket-empty">
          <ListChecksIcon size={22} className="bucket-empty__icon" />
          <p className="bucket-empty__title">
            {totalCount === 0 ? "No deliverables added yet." : "No deliverables match this filter."}
          </p>
          <p className="bucket-empty__desc">
            {totalCount === 0
              ? "Add your own deliverables above or load the illustrative sample structure on this page."
              : "Switch filters above to view other deliverables."}
          </p>
        </div>
      ) : (
        <ul className="checklist">
          {visibleItems.map((item) => {
            const origin = ORIGIN_META[item.origin] ?? ORIGIN_META.user;
            const isEditing = editingId === item.id;

            return (
              <li key={item.id} className={`checklist-item ${item.completed ? "is-completed" : ""}`}>
                <label className="checklist-check">
                  <input
                    type="checkbox"
                    checked={item.completed}
                    onChange={() => onToggle?.(item.id)}
                  />
                  <span className="checklist-box" aria-hidden="true">
                    {item.completed && <CheckIcon size={13} />}
                  </span>
                </label>

                <div className="checklist-item__body">
                  {isEditing ? (
                    <div className="checklist-edit-row">
                      <input
                        type="text"
                        className="text-input text-input--sm"
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        aria-label="Edit deliverable text"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            saveEdit(item.id);
                          } else if (e.key === "Escape") {
                            cancelEdit();
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        onClick={() => saveEdit(item.id)}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={cancelEdit}
                        aria-label="Cancel editing"
                      >
                        <XIcon size={15} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="checklist-item__text">{item.text}</span>
                      <span className={`origin-tag ${origin.className}`}>{origin.label}</span>
                    </>
                  )}
                </div>

                {!isEditing && (
                  <div className="checklist-item__actions">
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => startEdit(item)}
                      aria-label={`Edit deliverable: ${item.text}`}
                    >
                      <EditIcon size={15} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn--danger"
                      onClick={() => onRemove?.(item.id)}
                      aria-label={`Delete deliverable: ${item.text}`}
                    >
                      <TrashIcon size={15} />
                    </button>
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
