"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MessageSquare } from "lucide-react";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import ApprovedBriefViewer from "@/components/project/ApprovedBriefViewer";
import ProjectChatDrawer from "@/components/project/ProjectChatDrawer";
import TechnicalProposalsPanel from "@/components/project/TechnicalProposalsPanel";
import { useAuth } from "@/components/providers/AuthProvider";
import {
  acceptOpenOpportunity,
  createProjectSubmission,
  getOpenOpportunityDetail,
  listOpenOpportunities,
  listProjectSubmissions,
  listSelections,
  respondToProjectInvitation,
  updateFreelancerProjectProgress,
} from "@/lib/api";
import {
  getSmartProjectMatches,
  listConversations,
  saveOpportunity,
  unsaveOpportunity,
} from "@/lib/collabApi";
import { canOpenProjectChat } from "@/lib/projectChat";

const WORKFLOW_STEPS = [
  "Available Projects",
  "View Approved Brief",
  "Accept / Decline",
  "Work In Progress",
  "Submit Deliverables",
  "Client Review",
  "Revision or Approved",
  "Project Completed",
];

const EMPTY_FILTERS = {
  skill: "",
  category: "",
  complexity: "",
  budgetMin: "",
  maxDurationDays: "",
};

function statusVariant(status) {
  if (status === "COMPLETED") return "confirmed";
  if (status === "ACCEPTED" || status === "WORK_IN_PROGRESS") return "connected";
  if (status === "SUBMITTED_FOR_REVIEW") return "connecting";
  if (status === "REVISION_REQUESTED" || status === "DECLINED") return "unclear";
  return "accent";
}

function FreelancerProjectsContent() {
  const { getAccessToken } = useAuth();
  const [opportunities, setOpportunities] = useState([]);
  const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
  const [savedOnly, setSavedOnly] = useState(false);
  const [expandedOpp, setExpandedOpp] = useState({});
  const [acceptingProjectId, setAcceptingProjectId] = useState(null);
  const [acceptNote, setAcceptNote] = useState("");
  const [savingId, setSavingId] = useState(null);
  const [selections, setSelections] = useState([]);
  const [convoMetaBySelection, setConvoMetaBySelection] = useState({});
  const [activeChat, setActiveChat] = useState(null);
  const autoOpenedChatRef = useRef(false);
  const [subsBySelection, setSubsBySelection] = useState({});
  const [responseNote, setResponseNote] = useState({});
  const [progressDraft, setProgressDraft] = useState({});
  const [subDraft, setSubDraft] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filterLoading, setFilterLoading] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 3600);
  }, []);

  const fetchOpportunities = useCallback(
    async (token, activeFilters) => {
      const matchRes = await getSmartProjectMatches(activeFilters, token);
      if (matchRes.ok && Array.isArray(matchRes.data?.matches)) {
        return { ok: true, items: matchRes.data.matches };
      }
      // Fallback to raw sanitized open opportunities if matching metadata fails transiently.
      const fallbackRes = await listOpenOpportunities(token);
      if (fallbackRes.ok && Array.isArray(fallbackRes.data?.opportunities)) {
        return { ok: true, items: fallbackRes.data.opportunities };
      }
      return {
        ok: false,
        error: matchRes.error || fallbackRes.error || "Unable to load available projects.",
      };
    },
    []
  );

  const refreshData = useCallback(
    async (filtersOverride = null) => {
      const token = await getAccessToken();
      if (!token) return;
      const activeFilters = filtersOverride ?? appliedFilters;
      const [oppRes, selRes, convRes] = await Promise.all([
        fetchOpportunities(token, activeFilters),
        listSelections(token),
        listConversations(token),
      ]);
      if (oppRes.ok) {
        setOpportunities(oppRes.items);
        setError("");
      } else {
        setError(oppRes.error);
      }
      if (convRes.ok && Array.isArray(convRes.data?.conversations)) {
        const meta = {};
        for (const c of convRes.data.conversations) {
          meta[c.id] = c;
        }
        setConvoMetaBySelection(meta);
      }
      if (selRes.ok && Array.isArray(selRes.data?.selections)) {
        const sels = selRes.data.selections;
        setSelections(sels);
        const nextProgress = {};
        sels.forEach((s) => {
          nextProgress[s.id] = Math.min(99, s.progress_percent ?? 0);
        });
        setProgressDraft((prev) => ({ ...nextProgress, ...prev }));

        const subEntries = await Promise.all(
          sels.map(async (s) => {
            const sr = await listProjectSubmissions(s.id, token);
            return [s.id, sr.ok && Array.isArray(sr.data?.submissions) ? sr.data.submissions : []];
          })
        );
        setSubsBySelection(Object.fromEntries(subEntries));
      }
      setLoading(false);
      setFilterLoading(false);
    },
    [appliedFilters, fetchOpportunities, getAccessToken]
  );

  const refreshConversationMeta = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const convRes = await listConversations(token);
    if (convRes.ok && Array.isArray(convRes.data?.conversations)) {
      const meta = {};
      for (const c of convRes.data.conversations) {
        meta[c.id] = c;
      }
      setConvoMetaBySelection(meta);
    }
  }, [getAccessToken]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  // Honor ?chat=<selectionId> deep link strictly within authorized accepted collaborations.
  useEffect(() => {
    if (loading || autoOpenedChatRef.current) return;
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const chatSelId = params.get("chat");
    if (!chatSelId) return;
    const match = selections.find((s) => String(s.id) === String(chatSelId) && canOpenProjectChat(s));
    if (match) {
      const meta = convoMetaBySelection[match.id];
      setActiveChat({
        selectionId: match.id,
        projectTitle: match.shared_project_title || "Project Conversation",
        partnerName: meta?.counterparty_name || match.shared_organization_name || "Client",
        workflowStatus: match.workflow_status || "ACCEPTED",
        acceptanceNote: match.freelancer_response_note || "",
      });
      autoOpenedChatRef.current = true;
    }
  }, [loading, selections, convoMetaBySelection]);

  const selectionsByProjectId = useMemo(() => {
    const map = {};
    for (const s of selections) {
      if (s.project_id) map[String(s.project_id)] = s;
    }
    return map;
  }, [selections]);

  const visibleOpportunities = useMemo(() => {
    if (!savedOnly) return opportunities;
    return opportunities.filter((op) => Boolean(op.is_saved));
  }, [opportunities, savedOnly]);

  const hasActiveFilters = useMemo(
    () =>
      Boolean(
        draftFilters.skill ||
          draftFilters.category ||
          draftFilters.complexity ||
          draftFilters.budgetMin ||
          draftFilters.maxDurationDays ||
          appliedFilters.skill ||
          appliedFilters.category ||
          appliedFilters.complexity ||
          appliedFilters.budgetMin ||
          appliedFilters.maxDurationDays ||
          savedOnly
      ),
    [appliedFilters, draftFilters, savedOnly]
  );

  const handleApplyFilters = async (event) => {
    event?.preventDefault();
    const next = {
      skill: draftFilters.skill.trim(),
      category: draftFilters.category.trim(),
      complexity: draftFilters.complexity,
      budgetMin: draftFilters.budgetMin,
      maxDurationDays: draftFilters.maxDurationDays,
    };
    setFilterLoading(true);
    setAppliedFilters(next);
    await refreshData(next);
  };

  const handleClearFilters = async () => {
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setSavedOnly(false);
    setFilterLoading(true);
    await refreshData(EMPTY_FILTERS);
  };

  const handleToggleSave = async (op) => {
    if (!op?.project_id || savingId) return;
    setSavingId(op.project_id);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = op.is_saved
        ? await unsaveOpportunity(op.project_id, token)
        : await saveOpportunity(op.project_id, token);
      if (!res.ok) {
        notify("error", res.error || "Unable to update saved state.");
        return;
      }
      setOpportunities((prev) =>
        prev.map((item) =>
          item.project_id === op.project_id ? { ...item, is_saved: !op.is_saved } : item
        )
      );
      notify("success", op.is_saved ? "Removed from saved projects." : "Project saved.");
    } finally {
      setSavingId(null);
    }
  };

  const handleToggleOpportunity = async (projectId) => {
    if (expandedOpp[projectId]) {
      setExpandedOpp((prev) => {
        const next = { ...prev };
        delete next[projectId];
        return next;
      });
      return;
    }
    const token = await getAccessToken();
    if (!token) return;
    const res = await getOpenOpportunityDetail(projectId, token);
    if (!res.ok || !res.data?.opportunity) {
      notify("error", res.error || "Unable to load project details.");
      return;
    }
    setExpandedOpp((prev) => ({ ...prev, [projectId]: res.data.opportunity }));
  };

  const handleConfirmAcceptOpportunity = async (op) => {
    if (!op?.project_id || busyId) return;
    setBusyId(op.project_id);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await acceptOpenOpportunity(op.project_id, acceptNote.trim(), token);
      if (!res.ok) {
        notify("error", res.error || "Unable to accept this project right now.");
        return;
      }
      setAcceptingProjectId(null);
      setAcceptNote("");
      setExpandedOpp((prev) => {
        const next = { ...prev };
        delete next[op.project_id];
        return next;
      });
      notify(
        "success",
        res.data?.already_accepted
          ? "You have already accepted this project."
          : `Accepted "${op.title}"! The client has been notified.`
      );
      await refreshData();
    } finally {
      setBusyId(null);
    }
  };

  const handleRespond = async (selectionId, decision) => {
    setBusyId(selectionId);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await respondToProjectInvitation(selectionId, decision, responseNote[selectionId] || "", token);
      if (!res.ok) {
        notify("error", res.error || "Unable to update invitation response.");
        return;
      }
      notify(
        "success",
        decision === "ACCEPTED"
          ? "Project accepted! The client has been notified and you can start work."
          : "Project invitation declined."
      );
      await refreshData();
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateProgress = async (selectionId) => {
    setBusyId(selectionId);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const pct = Math.max(0, Math.min(99, Number(progressDraft[selectionId] ?? 0)));
      const res = await updateFreelancerProjectProgress(selectionId, pct, token);
      if (!res.ok) {
        notify("error", res.error || "Unable to update progress.");
        return;
      }
      notify("success", `Project progress updated to ${pct}% (WORK_IN_PROGRESS).`);
      await refreshData();
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitDeliverable = async (event, selectionId) => {
    event.preventDefault();
    const draft = subDraft[selectionId] || { title: "", summary: "", deliverable_url: "" };
    if (!draft.title?.trim() || !draft.summary?.trim()) {
      notify("error", "Please enter a submission title and summary.");
      return;
    }
    setBusyId(selectionId);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await createProjectSubmission(
        selectionId,
        {
          title: draft.title.trim(),
          summary: draft.summary.trim(),
          deliverable_url: draft.deliverable_url?.trim() || null,
        },
        token
      );
      if (!res.ok) {
        notify("error", res.error || "Deliverable submission failed.");
        return;
      }
      setSubDraft((prev) => ({ ...prev, [selectionId]: { title: "", summary: "", deliverable_url: "" } }));
      notify("success", "Deliverable submitted for Client Review.");
      await refreshData();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="analysis-stack">
      <section className="card" aria-label="Freelancer project workflow">
        <h2 className="card-title">Execution Workflow</h2>
        <p className="card-subtitle">
          Projects are marked <strong>COMPLETED</strong> strictly after you submit deliverables and the client approves your submission.
        </p>
        <div className="badge-row" style={{ marginTop: "0.75rem" }}>
          {WORKFLOW_STEPS.map((label, idx) => (
            <span key={label} className="skill-chip">
              {idx + 1}. {label}
            </span>
          ))}
        </div>
      </section>

      {error && (
        <div className="notice-box notice-box--error" role="alert">
          <p>{error}</p>
        </div>
      )}

      <section className="card">
        <h2 className="card-title">Invitations &amp; Assigned Projects ({selections.length})</h2>
        {loading ? (
          <p className="card-subtitle">Loading assignments…</p>
        ) : selections.length === 0 ? (
          <p className="tbc-line" style={{ marginTop: "0.75rem" }}>
            No active or invited projects yet. Browse Available Client Projects below to view approved briefs and accept an open project.
          </p>
        ) : (
          <div className="analysis-stack" style={{ marginTop: "1rem" }}>
            {selections.map((sel) => {
              const wf = sel.workflow_status || "INVITED";
              const subs = subsBySelection[sel.id] || [];
              const meta = convoMetaBySelection[sel.id];
              const unread = Number(meta?.unread_count || 0);
              const chatActive = canOpenProjectChat(sel);
              const clientName = meta?.counterparty_name || sel.shared_organization_name || "Client";
              const draft = subDraft[sel.id] || { title: "", summary: "", deliverable_url: "" };
              const canWorkOrSubmit = wf === "ACCEPTED" || wf === "WORK_IN_PROGRESS" || wf === "REVISION_REQUESTED";
              const latestSub = subs[0] || null;

              return (
                <article key={sel.id} className="project-row-card analysis-stack">
                  <div className="card-header">
                    <div>
                      <div className="req-section__title-row">
                        <h3 className="card-title">{sel.shared_project_title}</h3>
                        <StatusBadge label={wf} variant={statusVariant(wf)} className="status-badge--compact" />
                      </div>
                      <p className="card-subtitle">
                        {clientName ? `Client: ${clientName} · ` : ""}
                        {sel.shared_organization_name &&
                        sel.shared_organization_name.toLowerCase() !== clientName.toLowerCase()
                          ? `${sel.shared_organization_name} · `
                          : ""}
                        {sel.shared_deadline ? `Deadline: ${sel.shared_deadline} · ` : "Deadline: To Be Confirmed · "}
                        Progress: {sel.progress_percent ?? 0}%
                      </p>
                    </div>
                    {chatActive && (
                      <div className="platform-inline-actions">
                        <button
                          type="button"
                          className="btn btn--primary btn--sm ws-chat-launch-btn"
                          onClick={() =>
                            setActiveChat({
                              selectionId: sel.id,
                              projectTitle: sel.shared_project_title || "Project Conversation",
                              partnerName: clientName,
                              workflowStatus: wf,
                              acceptanceNote: sel.freelancer_response_note || "",
                            })
                          }
                        >
                          <MessageSquare size={14} aria-hidden="true" />
                          <span>Chat</span>
                          {unread > 0 && (
                            <span className="ws-chat-unread-pill" aria-label={`${unread} unread messages`}>
                              {unread > 99 ? "99+" : unread}
                            </span>
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  <p className="project-row-card__desc">{sel.shared_project_summary}</p>

                  {Array.isArray(sel.shared_required_skills) && sel.shared_required_skills.length > 0 && (
                    <div className="badge-row">
                      {sel.shared_required_skills.map((s) => (
                        <span key={s} className="skill-chip">{s}</span>
                      ))}
                    </div>
                  )}

                  <div className="progress-bar-track">
                    <div className="progress-bar-fill" style={{ width: `${sel.progress_percent ?? 0}%` }} />
                  </div>

                  <ApprovedBriefViewer brief={sel.shared_approved_brief} />

                  {wf === "INVITED" && (
                    <div className="project-subblock analysis-stack">
                      <strong>Respond to Client Invitation</strong>
                      <input
                        type="text"
                        className="text-input"
                        maxLength={1000}
                        placeholder="Optional message to the client…"
                        value={responseNote[sel.id] || ""}
                        onChange={(e) => setResponseNote((prev) => ({ ...prev, [sel.id]: e.target.value }))}
                      />
                      <div className="platform-inline-actions">
                        <button
                          type="button"
                          className="btn btn--primary btn--sm"
                          disabled={busyId === sel.id}
                          onClick={() => handleRespond(sel.id, "ACCEPTED")}
                        >
                          Accept Project
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          disabled={busyId === sel.id}
                          onClick={() => handleRespond(sel.id, "DECLINED")}
                        >
                          Decline Invitation
                        </button>
                      </div>
                    </div>
                  )}

                  {wf === "REVISION_REQUESTED" && latestSub?.client_feedback && (
                    <div className="notice-box notice-box--error" role="status">
                      <p>
                        <strong>Client Requested Revisions:</strong> {latestSub.client_feedback}
                      </p>
                    </div>
                  )}

                  {wf === "SUBMITTED_FOR_REVIEW" && (
                    <div className="notice-box notice-box--info" role="status">
                      <p>
                        Your deliverable is awaiting <strong>Client Review</strong>. Only the client can request revisions or approve completion.
                      </p>
                    </div>
                  )}

                  {wf === "COMPLETED" && (
                    <div className="notice-box notice-box--info" role="status">
                      <p>
                        <strong>Project Approved &amp; Completed</strong>
                        {sel.completed_at ? ` on ${new Date(sel.completed_at).toLocaleString()}` : ""}.
                      </p>
                    </div>
                  )}

                  {canWorkOrSubmit && (
                    <>
                      <div className="project-subblock">
                        <div className="project-subblock__head">
                          <strong>Work Progress (0–99%)</strong>
                          <span className="card-subtitle">{progressDraft[sel.id] ?? 0}%</span>
                        </div>
                        <div className="inline-add-form" style={{ marginTop: "0.5rem" }}>
                          <input
                            type="range"
                            min={0}
                            max={99}
                            value={progressDraft[sel.id] ?? 0}
                            onChange={(e) => setProgressDraft((prev) => ({ ...prev, [sel.id]: Number(e.target.value) }))}
                            aria-label="Project completion percentage"
                          />
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            disabled={busyId === sel.id}
                            onClick={() => handleUpdateProgress(sel.id)}
                          >
                            {wf === "ACCEPTED" ? "Start Work & Save Progress" : "Update Progress"}
                          </button>
                        </div>
                      </div>

                      <form className="project-subblock analysis-stack" onSubmit={(e) => handleSubmitDeliverable(e, sel.id)}>
                        <strong>Submit Deliverables for Client Review</strong>
                        <input
                          type="text"
                          required
                          minLength={2}
                          maxLength={200}
                          className="text-input"
                          placeholder="Deliverable title (e.g., Phase 1 Deliverable v1)"
                          value={draft.title}
                          onChange={(e) => setSubDraft((prev) => ({ ...prev, [sel.id]: { ...draft, title: e.target.value } }))}
                        />
                        <textarea
                          required
                          minLength={10}
                          maxLength={5000}
                          rows={3}
                          className="text-area"
                          placeholder="Summarize what you completed and how the client should verify it…"
                          value={draft.summary}
                          onChange={(e) => setSubDraft((prev) => ({ ...prev, [sel.id]: { ...draft, summary: e.target.value } }))}
                        />
                        <input
                          type="url"
                          className="text-input"
                          placeholder="https://... deliverable link (optional, HTTPS only)"
                          value={draft.deliverable_url}
                          onChange={(e) => setSubDraft((prev) => ({ ...prev, [sel.id]: { ...draft, deliverable_url: e.target.value } }))}
                        />
                        <div>
                          <button type="submit" className="btn btn--primary btn--sm" disabled={busyId === sel.id}>
                            {busyId === sel.id ? "Submitting…" : "Submit for Client Review"}
                          </button>
                        </div>
                      </form>
                    </>
                  )}

                  {subs.length > 0 && (
                    <div className="project-subblock">
                      <strong>Submission History ({subs.length})</strong>
                      <ul className="brief-item-list" style={{ marginTop: "0.5rem" }}>
                        {subs.map((sub) => (
                          <li key={sub.id} className="brief-item-row">
                            <div>
                              <strong>{sub.title}</strong>
                              <p className="card-subtitle">{sub.summary}</p>
                              {sub.client_feedback && (
                                <p className="card-subtitle">Client feedback: {sub.client_feedback}</p>
                              )}
                            </div>
                            <StatusBadge label={sub.status} variant={statusVariant(sub.status)} className="status-badge--compact" />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <TechnicalProposalsPanel
                    selectionId={sel.id}
                    role="freelancer"
                    canPropose={canWorkOrSubmit}
                    getAccessToken={getAccessToken}
                    onAgreed={refreshData}
                    notify={notify}
                  />
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="card">
        <h2 className="card-title">Available Client Projects ({visibleOpportunities.length})</h2>
        <p className="card-subtitle">
          Filter open listings by skill, category, complexity, budget, or timeline — save projects, inspect approved briefs, and accept a project to notify the client.
        </p>

        <form onSubmit={handleApplyFilters} style={{ marginTop: "1rem" }} aria-label="Filter available projects">
          <div className="discovery-filter-grid">
            <input
              className="text-input"
              placeholder="Skill (e.g. Next.js)"
              value={draftFilters.skill}
              onChange={(e) => setDraftFilters({ ...draftFilters, skill: e.target.value })}
            />
            <input
              className="text-input"
              placeholder="Category"
              value={draftFilters.category}
              onChange={(e) => setDraftFilters({ ...draftFilters, category: e.target.value })}
            />
            <select
              className="select-input"
              value={draftFilters.complexity}
              onChange={(e) => setDraftFilters({ ...draftFilters, complexity: e.target.value })}
              aria-label="Filter by complexity"
            >
              <option value="">Any complexity</option>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
            </select>
            <input
              className="text-input"
              type="number"
              min={0}
              placeholder="Min budget"
              value={draftFilters.budgetMin}
              onChange={(e) => setDraftFilters({ ...draftFilters, budgetMin: e.target.value })}
            />
            <input
              className="text-input"
              type="number"
              min={1}
              placeholder="Max days"
              value={draftFilters.maxDurationDays}
              onChange={(e) => setDraftFilters({ ...draftFilters, maxDurationDays: e.target.value })}
            />
          </div>
          <div className="platform-inline-actions" style={{ marginTop: "0.75rem" }}>
            <button type="submit" className="btn btn--secondary btn--sm" disabled={filterLoading}>
              {filterLoading ? "Filtering…" : "Apply Filters"}
            </button>
            <button
              type="button"
              className={`btn btn--sm ${savedOnly ? "btn--primary" : "btn--ghost"}`}
              aria-pressed={savedOnly}
              onClick={() => setSavedOnly((prev) => !prev)}
            >
              {savedOnly ? "Saved Only ★" : "Saved Only"}
            </button>
            {hasActiveFilters && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={handleClearFilters}>
                Clear Filters
              </button>
            )}
          </div>
        </form>

        {loading ? (
          <p className="card-subtitle" style={{ marginTop: "1rem" }}>Loading available projects…</p>
        ) : visibleOpportunities.length === 0 ? (
          <p className="tbc-line" style={{ marginTop: "1rem" }}>
            {savedOnly
              ? "No saved projects match your current filters."
              : "No published open opportunities match your filters right now."}
          </p>
        ) : (
          <div className="analysis-stack" style={{ marginTop: "1rem" }}>
            {visibleOpportunities.map((op) => {
              const detail = expandedOpp[op.project_id];
              const existingSel = selectionsByProjectId[String(op.project_id)];
              const existingWf = existingSel?.workflow_status || null;
              const isAcceptOpen = acceptingProjectId === op.project_id;
              const matchedSet = new Set(
                Array.isArray(op.matching_skills) ? op.matching_skills.map((s) => String(s).toLowerCase()) : []
              );
              const allSkills = Array.isArray(op.required_skills) && op.required_skills.length > 0
                ? op.required_skills
                : Array.isArray(op.matching_skills)
                  ? op.matching_skills
                  : [];

              return (
                <article key={op.project_id} className="project-row-card analysis-stack">
                  <div className="card-header">
                    <div>
                      <div className="req-section__title-row">
                        <h3 className="card-title">{op.title}</h3>
                        <StatusBadge label={op.status} variant="accent" className="status-badge--compact" />
                        {op.brief_approved && (
                          <StatusBadge label="Approved Brief Available" variant="confirmed" className="status-badge--compact" />
                        )}
                        {typeof op.match_percent === "number" && (
                          <StatusBadge label={`Match: ${op.match_percent}%`} variant="confirmed" className="status-badge--compact" />
                        )}
                        {op.complexity && (
                          <StatusBadge label={op.complexity} variant="neutral" className="status-badge--compact" />
                        )}
                      </div>
                      <p className="card-subtitle">
                        {op.organization_name ? `${op.organization_name} · ` : ""}
                        {op.category ? `${op.category} · ` : ""}
                        {op.budget_min || op.budget_max
                          ? `${op.currency || "INR"} ${op.budget_min ?? 0}–${op.budget_max ?? "?"}`
                          : "Budget: To Be Confirmed"}
                        {op.estimated_duration_days ? ` · ~${op.estimated_duration_days} days` : ""}
                        {op.deadline ? ` · Deadline: ${op.deadline}` : " · Deadline: To Be Confirmed"}
                      </p>
                    </div>
                    <div className="platform-inline-actions">
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        disabled={savingId === op.project_id}
                        onClick={() => handleToggleSave(op)}
                      >
                        {op.is_saved ? "Saved ★" : "Save"}
                      </button>
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => handleToggleOpportunity(op.project_id)}
                      >
                        {detail ? "Hide Details" : "View Details"}
                      </button>
                      {existingWf === "DECLINED" ? (
                        <StatusBadge label="DECLINED" variant="unclear" className="status-badge--compact" />
                      ) : existingWf && existingWf !== "INVITED" ? (
                        <StatusBadge label={existingWf} variant={statusVariant(existingWf)} className="status-badge--compact" />
                      ) : (
                        <button
                          type="button"
                          className="btn btn--primary btn--sm"
                          disabled={busyId === op.project_id}
                          onClick={() => {
                            if (isAcceptOpen) {
                              setAcceptingProjectId(null);
                              setAcceptNote("");
                            } else {
                              setAcceptingProjectId(op.project_id);
                              setAcceptNote("");
                            }
                          }}
                        >
                          Accept Project
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="project-row-card__desc">{op.summary}</p>

                  {allSkills.length > 0 && (
                    <div className="badge-row">
                      {allSkills.map((s) => {
                        const isMatched = matchedSet.has(String(s).toLowerCase());
                        return (
                          <span key={s} className="skill-chip">
                            {isMatched ? `✓ ${s}` : s}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {Array.isArray(op.reasons) && op.reasons.length > 0 && (
                    <ul className="plain-list">
                      {op.reasons.map((r, i) => <li key={i}>{r}</li>)}
                    </ul>
                  )}

                  {isAcceptOpen && (
                    <div className="project-subblock analysis-stack" role="region" aria-label={`Confirm accepting ${op.title}`}>
                      <strong>Accept &ldquo;{op.title}&rdquo; &amp; Notify Client</strong>
                      <p className="card-subtitle">
                        Accepting assigns this project to you, moves it into your active assignments above, and sends a notification directly to the client.
                      </p>
                      <input
                        type="text"
                        className="text-input"
                        maxLength={1000}
                        placeholder="Optional message to the client (e.g. Ready to start and share next steps)…"
                        value={acceptNote}
                        onChange={(e) => setAcceptNote(e.target.value)}
                      />
                      <div className="platform-inline-actions">
                        <button
                          type="button"
                          className="btn btn--primary btn--sm"
                          disabled={busyId === op.project_id}
                          onClick={() => handleConfirmAcceptOpportunity(op)}
                        >
                          {busyId === op.project_id ? "Accepting…" : "Confirm & Accept Project"}
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          disabled={busyId === op.project_id}
                          onClick={() => {
                            setAcceptingProjectId(null);
                            setAcceptNote("");
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {detail && (
                    <>
                      {Array.isArray(detail.deliverable_titles) && detail.deliverable_titles.length > 0 && (
                        <div className="project-subblock">
                          <strong>Requested Deliverables</strong>
                          <ul className="plain-list">
                            {detail.deliverable_titles.map((t, i) => <li key={i}>{t}</li>)}
                          </ul>
                        </div>
                      )}
                      <ApprovedBriefViewer brief={detail.approved_brief_snapshot} />
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <ProjectChatDrawer
        open={Boolean(activeChat)}
        onClose={() => setActiveChat(null)}
        mode="selection"
        selectionId={activeChat?.selectionId || null}
        projectTitle={activeChat?.projectTitle || "Project Conversation"}
        partnerName={activeChat?.partnerName || "Client"}
        workflowStatus={activeChat?.workflowStatus || ""}
        acceptanceNote={activeChat?.acceptanceNote || ""}
        role="freelancer"
        onUpdated={refreshConversationMeta}
        notify={notify}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function FreelancerProjectsPage() {
  return (
    <WorkspaceShell
      title="Active Projects"
      description="Filter open client projects, save favorites, view approved project briefs, accept projects to notify clients, track progress, and submit deliverables."
      breadcrumbs={[
        { label: "Freelancer Dashboard", href: "/freelancer/dashboard" },
        { label: "Active Projects" },
      ]}
    >
      <RoleGuard requiredRole="freelancer">
        <FreelancerProjectsContent />
      </RoleGuard>
    </WorkspaceShell>
  );
}
