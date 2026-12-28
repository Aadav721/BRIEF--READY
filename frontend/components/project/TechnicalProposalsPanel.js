"use client";

import { useCallback, useEffect, useState } from "react";
import StatusBadge from "@/components/common/StatusBadge";
import {
  listTechnicalProposals,
  reviewTechnicalProposal,
  submitTechnicalProposal,
} from "@/lib/api";

const PROPOSAL_FIELDS = [
  { key: "dependencies", label: "Dependencies" },
  { key: "technical_requirements", label: "Technical Requirements" },
  { key: "technical_constraints", label: "Technical Constraints" },
  { key: "implementation_approach", label: "Implementation Approach" },
  { key: "architecture_decisions", label: "Architecture Decisions" },
  { key: "milestones", label: "Milestones" },
  { key: "acceptance_criteria", label: "Acceptance Criteria" },
  { key: "testing_requirements", label: "Testing Requirements" },
  { key: "integration_requirements", label: "Integration Requirements" },
  { key: "functional_requirements", label: "Functional Requirements" },
  { key: "hosting_requirements", label: "Hosting Requirements" },
  { key: "special_requirements", label: "Special Requirements" },
];

function proposalVariant(status) {
  if (status === "MUTUALLY_AGREED") return "confirmed";
  if (status === "CHANGES_REQUESTED") return "unclear";
  if (status === "REJECTED") return "missing";
  return "connecting";
}

function proposalLabel(status) {
  if (status === "MUTUALLY_AGREED") return "MUTUALLY AGREED";
  if (status === "CHANGES_REQUESTED") return "CHANGES REQUESTED";
  if (status === "REJECTED") return "REJECTED";
  return "FREELANCER PROPOSED";
}

export default function TechnicalProposalsPanel({
  selectionId,
  role, // "client" | "freelancer"
  canPropose = false,
  getAccessToken,
  onAgreed,
  notify,
}) {
  const [proposals, setProposals] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fieldKey, setFieldKey] = useState("technical_requirements");
  const [proposedText, setProposedText] = useState("");
  const [rationale, setRationale] = useState("");
  const [reviewNotes, setReviewNotes] = useState({});
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) {
      setLoading(false);
      return;
    }
    const res = await listTechnicalProposals(selectionId, token);
    if (res.ok) {
      setProposals(Array.isArray(res.data?.proposals) ? res.data.proposals : []);
      setHistory(Array.isArray(res.data?.revision_history) ? res.data.revision_history : []);
    }
    setLoading(false);
  }, [selectionId, getAccessToken]);

  useEffect(() => {
    load();
  }, [load]);

  const handlePropose = async (event) => {
    event.preventDefault();
    if (!proposedText.trim() || busy) return;
    const fieldMeta = PROPOSAL_FIELDS.find((f) => f.key === fieldKey) || PROPOSAL_FIELDS[0];
    setBusy("submit");
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await submitTechnicalProposal(
        selectionId,
        {
          field_key: fieldMeta.key,
          field_label: fieldMeta.label,
          proposed_text: proposedText.trim(),
          rationale: rationale.trim(),
        },
        token
      );
      if (!res.ok) {
        if (notify) notify("error", res.error || "Unable to submit technical proposal.");
        return;
      }
      setProposedText("");
      setRationale("");
      if (notify) notify("success", "Technical proposal sent for Client review (FREELANCER PROPOSED).");
      await load();
    } finally {
      setBusy(null);
    }
  };

  const handleReview = async (proposalId, decision) => {
    const note = (reviewNotes[proposalId] || "").trim();
    if (decision === "REQUEST_CHANGES" && !note) {
      if (notify) notify("error", "Add a brief feedback note when requesting changes.");
      return;
    }
    setBusy(proposalId);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await reviewTechnicalProposal(
        selectionId,
        proposalId,
        { decision, note },
        token
      );
      if (!res.ok) {
        if (notify) notify("error", res.error || "Unable to save decision.");
        return;
      }
      setReviewNotes((prev) => ({ ...prev, [proposalId]: "" }));
      if (notify) {
        notify(
          "success",
          decision === "ACCEPT"
            ? "Proposal accepted — marked MUTUALLY AGREED."
            : decision === "REQUEST_CHANGES"
              ? "Changes requested from Freelancer."
              : "Proposal rejected."
        );
      }
      await load();
      if (decision === "ACCEPT" && onAgreed) {
        await onAgreed();
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="project-subblock analysis-stack" aria-label="Technical proposals">
      <div className="req-section__title-row">
        <strong>Technical Proposals ({proposals.length})</strong>
        <StatusBadge
          label="Freelancer Proposed → Client Approved"
          variant="neutral"
          className="status-badge--compact"
        />
      </div>
      <p className="card-subtitle">
        Proposals never overwrite the original Client-approved brief automatically. Items become{" "}
        <strong>MUTUALLY AGREED</strong> strictly after Client acceptance.
      </p>

      {role === "freelancer" && canPropose && (
        <form className="report-panel analysis-stack" onSubmit={handlePropose}>
          <div className="brief-form-grid">
            <div className="form-group">
              <label className="form-label" htmlFor={`tp-field-${selectionId}`}>
                Technical Section
              </label>
              <select
                id={`tp-field-${selectionId}`}
                className="select-input"
                value={fieldKey}
                onChange={(e) => setFieldKey(e.target.value)}
              >
                {PROPOSAL_FIELDS.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor={`tp-why-${selectionId}`}>
                Rationale (optional)
              </label>
              <input
                id={`tp-why-${selectionId}`}
                type="text"
                maxLength={350}
                className="text-input"
                placeholder="Brief reason for this approach"
                value={rationale}
                onChange={(e) => setRationale(e.target.value)}
              />
            </div>
            <div className="form-group brief-span-full">
              <label className="form-label" htmlFor={`tp-text-${selectionId}`}>
                Proposed Technical Detail *
              </label>
              <textarea
                id={`tp-text-${selectionId}`}
                rows={2}
                required
                minLength={2}
                maxLength={1200}
                className="text-area"
                placeholder="Propose dependencies, architecture, milestones, testing, or integration details..."
                value={proposedText}
                onChange={(e) => setProposedText(e.target.value)}
              />
            </div>
          </div>
          <div>
            <button type="submit" className="btn btn--secondary btn--sm" disabled={busy === "submit" || !proposedText.trim()}>
              {busy === "submit" ? "Submitting…" : "Submit Technical Proposal"}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="card-subtitle">Loading technical proposals…</p>
      ) : proposals.length === 0 ? (
        <p className="card-subtitle">No technical proposals submitted yet.</p>
      ) : (
        <div className="analysis-stack">
          {proposals.map((p) => (
            <article key={p.proposal_id} className="report-panel analysis-stack">
              <div className="req-section__title-row" style={{ justifyContent: "space-between" }}>
                <strong>{p.field_label}</strong>
                <StatusBadge
                  label={proposalLabel(p.status)}
                  variant={proposalVariant(p.status)}
                  className="status-badge--compact"
                />
              </div>
              <p className="project-row-card__desc" style={{ margin: 0 }}>{p.proposed_text}</p>
              {p.rationale && <p className="card-subtitle">Rationale: {p.rationale}</p>}
              <p className="card-subtitle">
                Proposed: {p.proposed_at ? new Date(p.proposed_at).toLocaleString() : "—"}
                {p.reviewed_at ? ` · Reviewed: ${new Date(p.reviewed_at).toLocaleString()}` : ""}
              </p>
              {p.decision_note && (
                <p className="card-subtitle">Client note: {p.decision_note}</p>
              )}

              {role === "client" && p.status !== "MUTUALLY_AGREED" && (
                <div className="analysis-stack">
                  <input
                    type="text"
                    className="text-input"
                    maxLength={350}
                    placeholder="Feedback note (required for Request Changes)"
                    value={reviewNotes[p.proposal_id] || ""}
                    onChange={(e) =>
                      setReviewNotes((prev) => ({ ...prev, [p.proposal_id]: e.target.value }))
                    }
                  />
                  <div className="platform-inline-actions">
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      disabled={busy === p.proposal_id}
                      onClick={() => handleReview(p.proposal_id, "ACCEPT")}
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      disabled={busy === p.proposal_id}
                      onClick={() => handleReview(p.proposal_id, "REQUEST_CHANGES")}
                    >
                      Request Changes
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      disabled={busy === p.proposal_id}
                      onClick={() => handleReview(p.proposal_id, "REJECT")}
                    >
                      Reject
                    </button>
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {history.length > 0 && (
        <details className="bs-source-details">
          <summary>Revision History ({history.length})</summary>
          <ul className="plain-list" style={{ marginTop: "0.45rem" }}>
            {history.map((h, idx) => (
              <li key={`${h.proposal_id}-${idx}`}>
                <strong>{h.actor_role}</strong> {h.event} <em>{h.field_label}</em> ({h.status})
                {h.note ? ` — "${h.note}"` : ""}{" "}
                <span className="card-subtitle">
                  {h.timestamp ? new Date(h.timestamp).toLocaleString() : ""}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
