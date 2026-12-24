"use client";

import { useCallback, useEffect, useState } from "react";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import { listSelections } from "@/lib/api";
import { listReviews, submitProjectReview } from "@/lib/collabApi";

export default function ReviewsManager({ role }) {
  const { getAccessToken } = useAuth();
  const [reviews, setReviews] = useState([]);
  const [completed, setCompleted] = useState([]);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [selectionId, setSelectionId] = useState("");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 2800);
  }, []);

  const refresh = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const [rRes, sRes] = await Promise.all([listReviews(token), listSelections(token)]);
    if (rRes.ok) setReviews(rRes.data?.reviews || []);
    if (sRes.ok) {
      const done = (sRes.data?.selections || []).filter((s) => s.workflow_status === "COMPLETED");
      setCompleted(done);
      setSelectionId((p) => p || done[0]?.id || "");
    }
  }, [getAccessToken]);

  useEffect(() => { refresh(); }, [refresh]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectionId) return;
    setSaving(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await submitProjectReview(selectionId, { rating: Number(rating), comment, category_ratings: {} }, token);
      if (!res.ok) { notify("error", res.error || "Review submission failed."); return; }
      setComment("");
      notify("success", "Review recorded for completed project.");
      refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="analysis-stack">
      <section className="card">
        <h2 className="card-title">Submit Feedback ({role === "client" ? "Review Freelancer" : "Feedback on Client"})</h2>
        <p className="card-subtitle">Only authorized participants on COMPLETED projects can submit one review per direction.</p>
        {completed.length === 0 ? (
          <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No completed projects eligible for review yet.</p>
        ) : (
          <form onSubmit={handleSubmit} className="brief-form-grid" style={{ marginTop: "0.75rem" }}>
            <div className="form-group">
              <label className="form-label">Completed Project</label>
              <select className="select-input" value={selectionId} onChange={(e) => setSelectionId(e.target.value)}>
                {completed.map((s) => <option key={s.id} value={s.id}>{s.shared_project_title}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Overall Rating (1–5)</label>
              <select className="select-input" value={rating} onChange={(e) => setRating(e.target.value)}>
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} / 5</option>)}
              </select>
            </div>
            <div className="form-group brief-span-full">
              <label className="form-label">Written Feedback *</label>
              <textarea className="text-area" required minLength={5} rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Comment on communication, requirement clarity, timeliness, and collaboration." />
            </div>
            <div className="brief-span-full">
              <button type="submit" className="btn btn--primary btn--sm" disabled={saving}>{saving ? "Submitting…" : "Submit Review"}</button>
            </div>
          </form>
        )}
      </section>

      <section className="card">
        <h2 className="card-title">Reviews ({reviews.length})</h2>
        {reviews.length === 0 ? <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No reviews recorded yet.</p> : (
          <ul className="analysis-stack" style={{ marginTop: "0.75rem" }}>
            {reviews.map((r) => (
              <li key={r.id} className="report-panel">
                <div className="req-section__title-row">
                  <strong>{r.reviewer_role === "client" ? "Client Review" : "Freelancer Feedback"}</strong>
                  <StatusBadge label={`${r.rating} / 5`} variant="confirmed" className="status-badge--compact" />
                </div>
                <p className="card-subtitle" style={{ marginTop: "0.3rem" }}>{r.comment}</p>
                <p className="card-subtitle">{new Date(r.created_at).toLocaleString()}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
