"use client";

import StatusBadge from "@/components/common/StatusBadge";

/**
 * Strictly read-only viewer for client-approved project briefs shared with freelancers.
 * Never renders edit, generate, analyze, or client-project-creation controls.
 */
export default function ApprovedBriefViewer({ brief }) {
  if (!brief || typeof brief !== "object") {
    return (
      <div className="notice-box notice-box--info">
        <p>Approved project brief has not been published by the client yet.</p>
      </div>
    );
  }

  const confirmed = Array.isArray(brief.confirmed_requirements) ? brief.confirmed_requirements : [];
  const unclear = Array.isArray(brief.unclear_requirements) ? brief.unclear_requirements : [];
  const missing = Array.isArray(brief.missing_requirements) ? brief.missing_requirements : [];
  const deliverables = Array.isArray(brief.deliverables) ? brief.deliverables : [];
  const questions = Array.isArray(brief.clarification_questions) ? brief.clarification_questions : [];
  const core = brief.project_brief && typeof brief.project_brief === "object" ? brief.project_brief : null;

  return (
    <div className="project-subblock analysis-stack" aria-label="Approved project brief">
      <div className="req-section__title-row">
        <strong>Approved Project Brief (Read-Only)</strong>
        <StatusBadge label="Client Approved" variant="confirmed" className="status-badge--compact" />
      </div>

      {brief.project_summary && (
        <p className="project-row-card__desc">{brief.project_summary}</p>
      )}

      {(confirmed.length > 0 || unclear.length > 0 || missing.length > 0) && (
        <div className="badge-row">
          <StatusBadge label={`Confirmed: ${confirmed.length}`} variant="confirmed" className="status-badge--compact" />
          <StatusBadge label={`Unclear: ${unclear.length}`} variant="unclear" className="status-badge--compact" />
          <StatusBadge label={`Missing: ${missing.length}`} variant="missing" className="status-badge--compact" />
        </div>
      )}

      {confirmed.length > 0 && (
        <div>
          <h4 className="form-label">Confirmed Requirements</h4>
          <ul className="plain-list">
            {confirmed.map((item, idx) => (
              <li key={idx}>
                {typeof item === "string" ? item : item.requirement || item.text || JSON.stringify(item)}
                {item?.source_excerpt && (
                  <span className="card-subtitle"> — &ldquo;{item.source_excerpt}&rdquo;</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {unclear.length > 0 && (
        <div>
          <h4 className="form-label">Items Requiring Clarification</h4>
          <ul className="plain-list">
            {unclear.map((item, idx) => (
              <li key={idx}>
                {typeof item === "string" ? item : item.requirement || item.text || ""}
                {item?.issue && <span className="card-subtitle"> ({item.issue})</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {missing.length > 0 && (
        <div>
          <h4 className="form-label">Missing / To Be Confirmed</h4>
          <ul className="plain-list">
            {missing.map((item, idx) => (
              <li key={idx}>
                {typeof item === "string" ? item : item.requirement || item.text || ""}
                {item?.reason && <span className="card-subtitle"> — {item.reason}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {deliverables.length > 0 && (
        <div>
          <h4 className="form-label">Deliverables</h4>
          <ul className="plain-list">
            {deliverables.map((d, idx) => (
              <li key={idx}>
                {typeof d === "string" ? d : d.title || d.text || ""}
                {d?.description && <span className="card-subtitle"> — {d.description}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {questions.length > 0 && (
        <div>
          <h4 className="form-label">Client Clarification Questions</h4>
          <ul className="plain-list">
            {questions.map((q, idx) => (
              <li key={idx}>{typeof q === "string" ? q : q.question || ""}</li>
            ))}
          </ul>
        </div>
      )}

      {core && (
        <div className="analysis-report-grid">
          {core.objective && (
            <div className="report-panel">
              <h3>Objective</h3>
              <p className="card-subtitle">{core.objective}</p>
            </div>
          )}
          {core.target_audience && (
            <div className="report-panel">
              <h3>Target Audience</h3>
              <p className="card-subtitle">{core.target_audience}</p>
            </div>
          )}
          {core.deadline && (
            <div className="report-panel">
              <h3>Timeline</h3>
              <p className="card-subtitle">{core.deadline}</p>
            </div>
          )}
        </div>
      )}

      {Array.isArray(brief.agreed_technical_details) && brief.agreed_technical_details.length > 0 && (
        <div className="analysis-stack">
          <div className="req-section__title-row">
            <h4 className="form-label" style={{ margin: 0 }}>Mutually Agreed Technical Details</h4>
            <StatusBadge label="MUTUALLY AGREED" variant="confirmed" className="status-badge--compact" />
          </div>
          <ul className="plain-list">
            {brief.agreed_technical_details.map((item, idx) => (
              <li key={item.proposal_id || idx}>
                <strong>{item.field_label}:</strong> {item.proposed_text}
                {item.agreed_at && (
                  <span className="card-subtitle">
                    {" "}
                    (agreed {new Date(item.agreed_at).toLocaleString()})
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
