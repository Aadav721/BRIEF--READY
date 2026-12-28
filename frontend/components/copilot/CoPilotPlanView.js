"use client";

import { useState } from "react";
import { Check, Copy, Download, RefreshCw, Rocket } from "lucide-react";
import { exportCoPilotPlanMarkdown } from "@/lib/copilotApi";

export default function CoPilotPlanView({
  session,
  busy = false,
  onRequestRevision,
  onApproveAndExecute,
  onSaveToProjects = null,
  savingToProjects = false,
}) {
  const [instruction, setInstruction] = useState("");
  const [copied, setCopied] = useState(false);
  const [expandedPhases, setExpandedPhases] = useState({ 1: true });
  const plan = session?.plan;
  if (!plan) return null;

  const togglePhase = (num) => {
    setExpandedPhases((prev) => ({ ...prev, [num]: !prev[num] }));
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(exportCoPilotPlanMarkdown(session));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures.
    }
  };

  const handleDownload = () => {
    const md = exportCoPilotPlanMarkdown(session);
    const slug = (plan.project_title || "briefready-plan")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug || "project-plan"}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleReviseSubmit = (e) => {
    e.preventDefault();
    if (!instruction.trim() || busy) return;
    onRequestRevision(instruction.trim());
    setInstruction("");
  };

  const ListBlock = ({ title, items, empty = "None listed yet." }) => (
    <div className="cp-card">
      <h4 className="cp-card-heading">{title}</h4>
      {Array.isArray(items) && items.length > 0 ? (
        <ul className="cp-list">
          {items.map((item, idx) => (
            <li key={`${title}-${idx}`}>{item}</li>
          ))}
        </ul>
      ) : (
        <p className="cp-muted">{empty}</p>
      )}
    </div>
  );

  return (
    <div className="cp-section-stack">
      <div className="cp-card cp-card--accent">
        <div className="cp-row-between">
          <div>
            <span className="cp-eyebrow">DYNAMIC PROJECT PLAN · v{plan.version || 1}</span>
            <h3 className="cp-panel-title">{plan.project_title}</h3>
            <p className="cp-muted">{plan.overview}</p>
          </div>
          <div className="cp-inline-actions">
            <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={handleCopy}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
              <span>{copied ? "Copied" : "Copy Plan"}</span>
            </button>
            <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={handleDownload}>
              <Download size={13} />
              <span>Export .md</span>
            </button>
            {onSaveToProjects && (
              <button
                type="button"
                className="cp-btn cp-btn--secondary cp-btn--sm"
                onClick={onSaveToProjects}
                disabled={savingToProjects}
              >
                <span>{savingToProjects ? "Saving…" : "Save to My Projects"}</span>
              </button>
            )}
            <button
              type="button"
              className="cp-btn cp-btn--primary cp-btn--sm"
              onClick={onApproveAndExecute}
              disabled={busy}
            >
              <Rocket size={13} />
              <span>START PROJECT EXECUTION</span>
            </button>
          </div>
        </div>
      </div>

      {Array.isArray(plan.change_log) && plan.change_log.length > 0 && (
        <details className="cp-card cp-details">
          <summary>Recent Plan Revisions ({plan.change_log.length})</summary>
          <ul className="cp-list" style={{ marginTop: "0.5rem" }}>
            {plan.change_log.slice(0, 10).map((entry, idx) => (
              <li key={`cl-${idx}`}>{entry}</li>
            ))}
          </ul>
        </details>
      )}

      <div className="cp-grid-2">
        <div className="cp-card">
          <h4 className="cp-card-heading">Problem Statement</h4>
          <p className="cp-body-text">{plan.problem_statement || "Not specified yet."}</p>
        </div>
        <div className="cp-card">
          <h4 className="cp-card-heading">Technical Architecture (Recommended)</h4>
          <p className="cp-body-text">{plan.technical_architecture || "To be confirmed after platform selection."}</p>
        </div>
      </div>

      <div className="cp-grid-2">
        <ListBlock title="Main Objectives" items={plan.main_objectives} />
        <ListBlock title="Target Users" items={plan.target_users} />
        <ListBlock title="Confirmed Requirements" items={plan.confirmed_requirements} empty="No explicit requirements confirmed yet." />
        <ListBlock title="Core Features" items={plan.core_features} />
        <ListBlock title="Accepted AI Recommendations" items={plan.accepted_recommendations} empty="No optional AI recommendations accepted yet." />
        <ListBlock title="Recommended Technologies" items={plan.recommended_technologies} />
      </div>

      <div className="cp-card">
        <h4 className="cp-card-heading">Development Phases ({plan.phases?.length || 0})</h4>
        <div className="cp-section-stack" style={{ marginTop: "0.65rem" }}>
          {(plan.phases || []).map((phase) => {
            const isOpen = expandedPhases[phase.phase_number] ?? phase.phase_number === 1;
            return (
              <div key={phase.phase_number} className="cp-phase">
                <button
                  type="button"
                  className="cp-phase__head"
                  aria-expanded={isOpen}
                  onClick={() => togglePhase(phase.phase_number)}
                >
                  <span>
                    <span className="cp-stage-num">P{phase.phase_number}</span>{" "}
                    <strong>{phase.title}</strong>
                  </span>
                  <span className="cp-muted">{phase.tasks?.length || 0} task(s) {isOpen ? "−" : "+"}</span>
                </button>
                {isOpen && (
                  <div className="cp-phase__body">
                    {phase.goal && <p className="cp-muted">{phase.goal}</p>}
                    <ul className="cp-task-list">
                      {(phase.tasks || []).map((t) => (
                        <li key={t.id} className="cp-task-item">
                          <div className="cp-row-between">
                            <strong>{t.title}</strong>
                            <span className={`cp-priority cp-priority--${String(t.priority || "MEDIUM").toLowerCase()}`}>
                              {t.priority}
                            </span>
                          </div>
                          {t.description && <p className="cp-muted">{t.description}</p>}
                          {t.dependencies?.length > 0 && (
                            <p className="cp-micro">Depends on: {t.dependencies.join(", ")}</p>
                          )}
                          {t.acceptance_criteria?.length > 0 && (
                            <p className="cp-micro">Done when: {t.acceptance_criteria.join(" · ")}</p>
                          )}
                        </li>
                      ))}
                    </ul>
                    {phase.deliverables?.length > 0 && (
                      <p className="cp-micro" style={{ marginTop: "0.5rem" }}>
                        <strong>Deliverables:</strong> {phase.deliverables.join(" · ")}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="cp-grid-2">
        <ListBlock title="Dependencies" items={plan.dependencies} />
        <ListBlock title="Potential Challenges" items={plan.potential_challenges} />
        <ListBlock title="Security Considerations" items={plan.security_considerations} />
        <ListBlock title="Testing Requirements" items={plan.testing_requirements} />
        <ListBlock title="Expected Deliverables" items={plan.expected_deliverables} />
        <ListBlock title="Completion Criteria" items={plan.completion_criteria} />
      </div>

      <form className="cp-card cp-inline-form" onSubmit={handleReviseSubmit}>
        <input
          type="text"
          className="cp-input"
          placeholder="Request a plan update (e.g., 'Switch to cross-platform mobile', 'Simplify MVP', 'Add admin dashboard')…"
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          disabled={busy}
        />
        <button type="submit" className="cp-btn cp-btn--secondary cp-btn--sm" disabled={busy || !instruction.trim()}>
          <RefreshCw size={13} className={busy ? "cp-spin" : ""} />
          <span>{busy ? "Updating…" : "Update Plan"}</span>
        </button>
      </form>
    </div>
  );
}
