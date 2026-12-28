"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, Copy, Search, Star } from "lucide-react";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import { listSelections } from "@/lib/api";
import { listReviews, submitProjectReview } from "@/lib/collabApi";

const RATING_LABELS = {
  1: "Needs Improvement",
  2: "Fair",
  3: "Good",
  4: "Strong",
  5: "Exceptional",
};

const CLIENT_CATEGORIES = [
  { key: "quality", label: "Quality of Work" },
  { key: "communication", label: "Communication" },
  { key: "timeliness", label: "Timeliness" },
  { key: "brief_alignment", label: "Brief Alignment" },
];

const FREELANCER_CATEGORIES = [
  { key: "brief_clarity", label: "Clarity of Brief" },
  { key: "communication", label: "Communication" },
  { key: "responsiveness", label: "Responsiveness" },
  { key: "fairness", label: "Fairness & Scope" },
];

function StarPicker({ value, onChange, label, size = 20 }) {
  return (
    <div className="collab-stars" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`Rate ${n} out of 5`}
          className={`collab-star-btn ${n <= value ? "is-filled" : ""}`}
          onClick={() => onChange(n)}
        >
          <Star size={size} fill={n <= value ? "currentColor" : "none"} />
        </button>
      ))}
    </div>
  );
}

function StarReadout({ value }) {
  return (
    <span className="collab-star-readout" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          size={13}
          fill={n <= value ? "currentColor" : "none"}
          className={n <= value ? "is-filled" : ""}
        />
      ))}
    </span>
  );
}

export default function ReviewsManager({ role }) {
  const { user, getAccessToken } = useAuth();
  const categories = role === "client" ? CLIENT_CATEGORIES : FREELANCER_CATEGORIES;

  const [reviews, setReviews] = useState([]);
  const [allSelections, setAllSelections] = useState([]);
  const [completed, setCompleted] = useState([]);
  const [rating, setRating] = useState(5);
  const [categoryRatings, setCategoryRatings] = useState({});
  const [comment, setComment] = useState("");
  const [selectionId, setSelectionId] = useState("");
  const [saving, setSaving] = useState(false);
  const [filterTab, setFilterTab] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [copiedId, setCopiedId] = useState(null);
  const [toast, setToast] = useState(null);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 2800);
  }, []);

  const refresh = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const [rRes, sRes] = await Promise.all([listReviews(token), listSelections(token)]);
    const rList = rRes.ok ? rRes.data?.reviews || [] : [];
    if (rRes.ok) setReviews(rList);
    if (sRes.ok) {
      const selList = sRes.data?.selections || [];
      setAllSelections(selList);
      const done = selList.filter((s) => s.workflow_status === "COMPLETED");
      setCompleted(done);
      const myReviewedIds = new Set(
        rList.filter((r) => r.reviewer_user_id === user?.id).map((r) => String(r.selection_id))
      );
      const firstPending = done.find((s) => !myReviewedIds.has(String(s.id)));
      setSelectionId((p) => (p && done.some((d) => d.id === p) ? p : firstPending?.id || done[0]?.id || ""));
    }
  }, [getAccessToken, user?.id]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const selectionsById = useMemo(() => {
    const map = {};
    for (const s of allSelections) map[String(s.id)] = s;
    return map;
  }, [allSelections]);

  const myReviewedSet = useMemo(
    () => new Set(reviews.filter((r) => r.reviewer_user_id === user?.id).map((r) => String(r.selection_id))),
    [reviews, user?.id]
  );

  const eligibleToSubmit = useMemo(
    () => completed.filter((s) => !myReviewedSet.has(String(s.id))),
    [completed, myReviewedSet]
  );

  const metrics = useMemo(() => {
    const counts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let sum = 0;
    for (const r of reviews) {
      const v = Math.min(5, Math.max(1, Number(r.rating) || 0));
      counts[v] = (counts[v] || 0) + 1;
      sum += v;
    }
    const avg = reviews.length ? (sum / reviews.length).toFixed(1) : "—";
    return {
      total: reviews.length,
      avg,
      fiveStar: counts[5],
      pending: eligibleToSubmit.length,
      counts,
    };
  }, [reviews, eligibleToSubmit.length]);

  const filteredReviews = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return reviews.filter((r) => {
      if (filterTab === "given" && r.reviewer_user_id !== user?.id) return false;
      if (filterTab === "received" && r.reviewer_user_id === user?.id) return false;
      if (filterTab === "5" && Number(r.rating) !== 5) return false;
      if (filterTab === "4" && Number(r.rating) !== 4) return false;
      if (filterTab === "low" && Number(r.rating) > 3) return false;
      if (!q) return true;
      const proj = selectionsById[String(r.selection_id)]?.shared_project_title || "";
      return `${r.comment || ""} ${proj}`.toLowerCase().includes(q);
    });
  }, [reviews, filterTab, searchTerm, user?.id, selectionsById]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectionId) return;
    if (comment.trim().length < 5) {
      notify("error", "Please write at least 5 characters of feedback.");
      return;
    }
    setSaving(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const cleanedCategories = {};
      for (const [k, v] of Object.entries(categoryRatings)) {
        if (v >= 1 && v <= 5) cleanedCategories[k] = Number(v);
      }
      const res = await submitProjectReview(
        selectionId,
        { rating: Number(rating), comment: comment.trim(), category_ratings: cleanedCategories },
        token
      );
      if (!res.ok) {
        notify("error", res.error || "Review submission failed.");
        return;
      }
      setComment("");
      setRating(5);
      setCategoryRatings({});
      notify("success", "Review recorded for completed project.");
      refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleCopyReview = async (r, projectTitle) => {
    const text = `${projectTitle ? `[${projectTitle}] ` : ""}${r.rating}/5 — ${r.comment}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(r.id);
      notify("success", "Review copied to clipboard.");
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      notify("error", "Unable to copy review.");
    }
  };

  return (
    <div className="analysis-stack">
      {/* Review Summary Telemetry */}
      <div className="collab-kpi-grid" aria-label="Review summary metrics">
        <div className="collab-kpi-card">
          <span className="collab-kpi-card__k">AVERAGE RATING</span>
          <strong className="collab-kpi-card__v">{metrics.avg}</strong>
          <span className="collab-kpi-card__sub">Out of 5.0</span>
        </div>
        <div className="collab-kpi-card">
          <span className="collab-kpi-card__k">TOTAL REVIEWS</span>
          <strong className="collab-kpi-card__v">{metrics.total}</strong>
          <span className="collab-kpi-card__sub">Verified completed work</span>
        </div>
        <div className="collab-kpi-card">
          <span className="collab-kpi-card__k">5-STAR REVIEWS</span>
          <strong className="collab-kpi-card__v">{metrics.fiveStar}</strong>
          <span className="collab-kpi-card__sub">Top ratings</span>
        </div>
        <div className="collab-kpi-card">
          <span className="collab-kpi-card__k">AWAITING FEEDBACK</span>
          <strong className="collab-kpi-card__v">{metrics.pending}</strong>
          <span className="collab-kpi-card__sub">Completed projects</span>
        </div>
      </div>

      {/* Submit Feedback Form */}
      <section className="card">
        <h2 className="card-title">
          Submit Feedback ({role === "client" ? "Review Freelancer" : "Feedback on Client"})
        </h2>
        <p className="card-subtitle">
          Only authorized participants on COMPLETED projects can submit one review per direction.
        </p>

        {completed.length === 0 ? (
          <div className="collab-empty-box">
            <Star size={22} />
            <p>
              No completed projects eligible for review yet. Reviews unlock automatically once a project reaches COMPLETED status.
            </p>
            <Link
              href={role === "client" ? "/client/projects" : "/freelancer/projects"}
              className="btn btn--secondary btn--sm"
            >
              {role === "client" ? "View My Projects →" : "View Active Projects →"}
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="analysis-stack" style={{ marginTop: "0.85rem" }}>
            <div className="brief-form-grid">
              <div className="form-group">
                <label className="form-label">Completed Project</label>
                <select
                  className="select-input"
                  value={selectionId}
                  onChange={(e) => setSelectionId(e.target.value)}
                >
                  {completed.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shared_project_title}{myReviewedSet.has(String(s.id)) ? " (Already Reviewed)" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">
                  Overall Rating — <strong>{rating} / 5 ({RATING_LABELS[rating]})</strong>
                </label>
                <StarPicker value={rating} onChange={setRating} label="Overall Rating" size={22} />
              </div>
            </div>

            <div className="collab-cat-grid">
              {categories.map((cat) => (
                <div key={cat.key} className="collab-cat-item">
                  <span className="card-subtitle">{cat.label} (optional)</span>
                  <StarPicker
                    value={categoryRatings[cat.key] || 0}
                    onChange={(v) => setCategoryRatings((p) => ({ ...p, [cat.key]: v }))}
                    label={cat.label}
                    size={16}
                  />
                </div>
              ))}
            </div>

            <div className="form-group">
              <label className="form-label">
                Written Feedback * ({comment.length}/2500)
              </label>
              <textarea
                className="text-area"
                required
                minLength={5}
                maxLength={2500}
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Comment on communication, requirement clarity, timeliness, and collaboration."
              />
            </div>

            <div>
              <button
                type="submit"
                className="btn btn--primary btn--sm"
                disabled={saving || myReviewedSet.has(String(selectionId))}
              >
                {saving
                  ? "Submitting…"
                  : myReviewedSet.has(String(selectionId))
                    ? "Already Reviewed"
                    : "Submit Review"}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Rating Breakdown */}
      {reviews.length > 0 && (
        <section className="card" aria-label="Rating breakdown">
          <h2 className="card-title" style={{ marginBottom: "0.75rem" }}>Rating Distribution</h2>
          <div className="collab-rating-bars">
            {[5, 4, 3, 2, 1].map((star) => {
              const cnt = metrics.counts[star] || 0;
              const pct = metrics.total ? Math.round((cnt / metrics.total) * 100) : 0;
              return (
                <div key={star} className="collab-rating-bar">
                  <span>{star} ★</span>
                  <div className="collab-rating-bar__track">
                    <div className="collab-rating-bar__fill" style={{ width: `${pct}%` }} />
                  </div>
                  <small>{cnt}</small>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Filterable Reviews List */}
      <section className="card">
        <div className="card-header" style={{ flexWrap: "wrap", gap: "0.75rem" }}>
          <h2 className="card-title">Reviews ({filteredReviews.length})</h2>
          <div className="collab-search">
            <Search size={14} />
            <input
              type="text"
              placeholder="Search feedback or project…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Search reviews"
            />
          </div>
        </div>

        <div className="collab-chip-row" style={{ marginBottom: "0.85rem" }} role="tablist" aria-label="Filter reviews">
          {[
            { id: "all", label: `All (${reviews.length})` },
            { id: "given", label: "Given by Me" },
            { id: "received", label: "Received" },
            { id: "5", label: "5 ★" },
            { id: "4", label: "4 ★" },
            { id: "low", label: "≤ 3 ★" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filterTab === tab.id}
              className={`collab-chip ${filterTab === tab.id ? "is-active" : ""}`}
              onClick={() => setFilterTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {filteredReviews.length === 0 ? (
          <p className="tbc-line" style={{ marginTop: "0.75rem" }}>
            {reviews.length === 0 ? "No reviews recorded yet." : "No reviews match the selected filter."}
          </p>
        ) : (
          <ul className="analysis-stack" style={{ marginTop: "0.75rem", listStyle: "none", padding: 0 }}>
            {filteredReviews.map((r) => {
              const projectTitle = selectionsById[String(r.selection_id)]?.shared_project_title || "";
              const isMine = r.reviewer_user_id === user?.id;
              const catEntries =
                r.category_ratings && typeof r.category_ratings === "object"
                  ? Object.entries(r.category_ratings)
                  : [];
              return (
                <li key={r.id} className="report-panel analysis-stack">
                  <div className="card-header" style={{ marginBottom: 0, paddingBottom: 0, borderBottom: "none", flexWrap: "wrap", gap: "0.5rem" }}>
                    <div>
                      <div className="req-section__title-row">
                        <strong>{r.reviewer_role === "client" ? "Client Review" : "Freelancer Feedback"}</strong>
                        <StatusBadge label={isMine ? "Given by You" : "Received"} variant="neutral" className="status-badge--compact" />
                        <StatusBadge label={`${r.rating} / 5`} variant="confirmed" className="status-badge--compact" />
                      </div>
                      <p className="card-subtitle" style={{ marginTop: "0.2rem", display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                        <StarReadout value={Number(r.rating) || 0} />
                        {projectTitle && <span>· {projectTitle}</span>}
                        <span>· {new Date(r.created_at).toLocaleString()}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => handleCopyReview(r, projectTitle)}
                    >
                      {copiedId === r.id ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedId === r.id ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <p className="card-subtitle" style={{ marginTop: "0.25rem", color: "#e5e7eb" }}>{r.comment}</p>
                  {catEntries.length > 0 && (
                    <div className="collab-chip-row">
                      {catEntries.map(([k, v]) => (
                        <span key={k} className="collab-chip" style={{ cursor: "default" }}>
                          {k.replace(/_/g, " ")}: {v}/5
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
