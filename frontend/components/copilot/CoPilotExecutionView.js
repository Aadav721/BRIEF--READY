"use client";

import { useState } from "react";
import { AlertTriangle, Check, CheckCircle2, Copy, Download, Loader2, Play, RefreshCw } from "lucide-react";

export default function CoPilotExecutionView({
  session,
  busy = false,
  error = "",
  onGenerateDeliverable,
  onReviseDeliverable,
}) {
  const [customRequest, setCustomRequest] = useState("");
  const [activeDeliverableId, setActiveDeliverableId] = useState("");
  const [revisionNote, setRevisionNote] = useState("");
  const [copiedId, setCopiedId] = useState("");

  const tasks = session?.execution_tasks || [];
  const deliverables = session?.deliverables || [];
  const activeDeliverable =
    deliverables.find((d) => d.id === activeDeliverableId) || deliverables[deliverables.length - 1] || null;

  const handleCopy = async (dlv) => {
    try {
      await navigator.clipboard.writeText(dlv.content);
      setCopiedId(dlv.id);
      window.setTimeout(() => setCopiedId(""), 2000);
    } catch {
      // Ignore clipboard failures.
    }
  };

  const handleDownload = (dlv) => {
    const blob = new Blob([dlv.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = dlv.filename || "deliverable.md";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCustomSubmit = (e) => {
    e.preventDefault();
    if (!customRequest.trim() || busy) return;
    onGenerateDeliverable({ requestText: customRequest.trim() });
    setCustomRequest("");
  };

  const handleRevise = (e) => {
    e.preventDefault();
    if (!activeDeliverable || !revisionNote.trim() || busy) return;
    onReviseDeliverable(activeDeliverable.id, revisionNote.trim());
    setRevisionNote("");
  };

  return (
    <div className="cp-section-stack">
      <div className="cp-card cp-card--accent">
        <span className="cp-eyebrow">EXECUTION WORKSPACE</span>
        <h3 className="cp-panel-title">Generate Approved Project Deliverables</h3>
        <p className="cp-muted">
          BriefReady AI generates specifications, architecture diagrams, SQL schemas, API contracts,
          UI/UX specs, testing plans, starter code, and build guides grounded strictly in your approved plan.
          External deployments, live payments, and third-party mutations are never performed automatically.
        </p>

        <form className="cp-inline-form" style={{ marginTop: "0.85rem" }} onSubmit={handleCustomSubmit}>
          <input
            type="text"
            className="cp-input"
            placeholder="Describe what to generate next (or test an unsupported action like 'Deploy to AWS')…"
            value={customRequest}
            onChange={(e) => setCustomRequest(e.target.value)}
            disabled={busy}
          />
          <button type="submit" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy || !customRequest.trim()}>
            {busy ? <Loader2 size={13} className="cp-spin" /> : <Play size={13} />}
            <span>{busy ? "Working…" : "Run Task"}</span>
          </button>
        </form>
      </div>

      {error && (
        <div className="cp-alert cp-alert--error" role="alert">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      <div className="cp-grid-2">
        <div className="cp-card">
          <h4 className="cp-card-heading">Execution Tasks ({tasks.length})</h4>
          <ul className="cp-task-list" style={{ marginTop: "0.6rem" }}>
            {tasks.map((task) => (
              <li key={task.id} className={`cp-task-item is-${String(task.status).toLowerCase()}`}>
                <div className="cp-row-between">
                  <span className="cp-row-inline">
                    {task.status === "COMPLETED" ? (
                      <CheckCircle2 size={15} className="cp-ok" />
                    ) : task.status === "UNSUPPORTED" ? (
                      <AlertTriangle size={15} className="cp-warn" />
                    ) : null}
                    <strong>{task.title}</strong>
                  </span>
                  <span className={`cp-status-chip cp-status-chip--${String(task.status).toLowerCase()}`}>
                    {task.status === "UNSUPPORTED" ? "MANUAL ACTION" : task.status}
                  </span>
                </div>
                <p className="cp-muted">{task.description}</p>
                {task.limitation_note && (
                  <p className="cp-micro cp-warn">{task.limitation_note}</p>
                )}
                {task.supported && (
                  <div className="cp-inline-actions" style={{ marginTop: "0.45rem" }}>
                    <button
                      type="button"
                      className="cp-btn cp-btn--secondary cp-btn--sm"
                      disabled={busy}
                      onClick={() => onGenerateDeliverable({ deliverableType: task.deliverable_type })}
                    >
                      {busy ? "Generating…" : task.status === "COMPLETED" ? "Regenerate" : "Generate"}
                    </button>
                    {task.deliverable_id && (
                      <button
                        type="button"
                        className="cp-btn cp-btn--ghost cp-btn--sm"
                        onClick={() => setActiveDeliverableId(task.deliverable_id)}
                      >
                        Inspect Output
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="cp-card">
          <h4 className="cp-card-heading">Generated Deliverables ({deliverables.length})</h4>
          {deliverables.length === 0 ? (
            <p className="cp-muted" style={{ marginTop: "0.6rem" }}>
              No deliverables generated yet. Click <strong>Generate</strong> on any supported task to produce real artifacts grounded in your approved plan.
            </p>
          ) : (
            <div className="cp-section-stack" style={{ marginTop: "0.6rem" }}>
              <div className="cp-chip-row">
                {deliverables.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className={`cp-tab-chip ${activeDeliverable?.id === d.id ? "is-active" : ""}`}
                    onClick={() => setActiveDeliverableId(d.id)}
                  >
                    {d.filename} (v{d.version})
                  </button>
                ))}
              </div>
              {activeDeliverable && (
                <div className="cp-artifact">
                  <div className="cp-row-between">
                    <div>
                      <strong>{activeDeliverable.title}</strong>
                      <p className="cp-micro">{activeDeliverable.filename} · v{activeDeliverable.version}</p>
                    </div>
                    <div className="cp-inline-actions">
                      <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => handleCopy(activeDeliverable)}>
                        {copiedId === activeDeliverable.id ? <Check size={13} /> : <Copy size={13} />}
                        <span>{copiedId === activeDeliverable.id ? "Copied" : "Copy"}</span>
                      </button>
                      <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => handleDownload(activeDeliverable)}>
                        <Download size={13} />
                        <span>Download</span>
                      </button>
                    </div>
                  </div>
                  <p className="cp-micro" style={{ marginTop: "0.35rem" }}>{activeDeliverable.capability_note}</p>
                  <pre className="cp-code-box">{activeDeliverable.content}</pre>
                  <form className="cp-inline-form" onSubmit={handleRevise}>
                    <input
                      type="text"
                      className="cp-input"
                      placeholder="Request modifications to this deliverable…"
                      value={revisionNote}
                      onChange={(e) => setRevisionNote(e.target.value)}
                      disabled={busy}
                    />
                    <button type="submit" className="cp-btn cp-btn--secondary cp-btn--sm" disabled={busy || !revisionNote.trim()}>
                      <RefreshCw size={13} />
                      <span>Revise</span>
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
