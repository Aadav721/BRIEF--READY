"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MessageSquare, UsersRound } from "lucide-react";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import ProjectChatDrawer from "@/components/project/ProjectChatDrawer";
import TechnicalProposalsPanel from "@/components/project/TechnicalProposalsPanel";
import { useAuth } from "@/components/providers/AuthProvider";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { AnimatedCounter, OrbitalProgressRing } from "@/components/workspace/MotionPrimitives";
import {
  approveClientProjectBrief,
  createClientProject,
  deleteClientProject,
  getProjectDocumentDownload,
  listClientProjects,
  listProjectDocuments,
  listProjectSubmissions,
  listSelections,
  removeFreelancerSelection,
  reviewProjectSubmission,
  uploadProjectDocument,
} from "@/lib/api";
import { listConversations } from "@/lib/collabApi";
import { listClientTeamAssignments } from "@/lib/teamsApi";
import { PlusCircleIcon, TrashIcon, FileTextIcon, CheckCircleIcon } from "@/components/common/Icons";
import { canEditProjectBrief } from "@/lib/projectBriefEdit";
import {
  canOpenProjectChat,
  canOpenTeamClientChat,
  findActiveTeamAssignmentForProject,
} from "@/lib/projectChat";

function projectStatusVariant(status) {
  if (status === "COMPLETED") return "confirmed";
  if (status === "ASSIGNED" || status === "WORK_IN_PROGRESS") return "connected";
  if (status === "SUBMITTED_FOR_REVIEW") return "connecting";
  if (status === "REVISION_REQUESTED") return "unclear";
  return "accent";
}

function ClientProjectsContent() {
  const { getAccessToken } = useAuth();
  const {
    hasSessionDraft,
    projectTitle: draftTitle,
    rawRequest: draftRequest,
    analysisResult,
    briefDraft,
    loadSavedProject,
  } = useWorkspace();

  const [projects, setProjects] = useState([]);
  const [selections, setSelections] = useState([]);
  const [teamAssignments, setTeamAssignments] = useState([]);
  const [convoMetaBySelection, setConvoMetaBySelection] = useState({});
  const [activeChat, setActiveChat] = useState(null);
  const autoOpenedChatRef = useRef(false);
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [docsByProject, setDocsByProject] = useState({});
  const [subsBySelection, setSubsBySelection] = useState({});
  const [feedbackDraft, setFeedbackDraft] = useState({});
  const [reviewingId, setReviewingId] = useState(null);
  const [approvingId, setApprovingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);

  const [form, setForm] = useState({
    title: "",
    description: "",
    skillsText: "",
    deliverablesText: "",
    deadline: "",
    budget_note: "",
    referenceLink: "",
    status: "OPEN",
    brief_snapshot: null,
  });

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const refreshData = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const [projRes, selRes, convRes, teamRes] = await Promise.all([
      listClientProjects(token),
      listSelections(token),
      listConversations(token),
      listClientTeamAssignments(token),
    ]);
    if (projRes.ok && Array.isArray(projRes.data?.projects)) {
      setProjects(projRes.data.projects);
      const docEntries = await Promise.all(
        projRes.data.projects.map(async (p) => {
          const dRes = await listProjectDocuments(p.id, token);
          return [p.id, dRes.ok && Array.isArray(dRes.data?.documents) ? dRes.data.documents : []];
        })
      );
      setDocsByProject(Object.fromEntries(docEntries));
    } else if (!projRes.ok) {
      setError(projRes.error || "Unable to load client projects.");
    }
    if (convRes.ok && Array.isArray(convRes.data?.conversations)) {
      const meta = {};
      for (const c of convRes.data.conversations) {
        meta[c.id] = c;
      }
      setConvoMetaBySelection(meta);
    }
    if (teamRes.ok && Array.isArray(teamRes.data?.assignments)) {
      setTeamAssignments(teamRes.data.assignments);
    }
    if (selRes.ok && Array.isArray(selRes.data?.selections)) {
      const sels = selRes.data.selections;
      setSelections(sels);
      const subEntries = await Promise.all(
        sels.map(async (s) => {
          const sr = await listProjectSubmissions(s.id, token);
          return [s.id, sr.ok && Array.isArray(sr.data?.submissions) ? sr.data.submissions : []];
        })
      );
      setSubsBySelection(Object.fromEntries(subEntries));
    }
    setLoading(false);
  }, [getAccessToken]);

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

  // Honor ?chat=<selectionId> or ?teamChat=<assignmentId> deep links strictly within authorized loaded records.
  useEffect(() => {
    if (loading || autoOpenedChatRef.current) return;
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const chatSelId = params.get("chat");
    const teamAssignId = params.get("teamChat");
    if (chatSelId) {
      const match = selections.find((s) => String(s.id) === String(chatSelId) && canOpenProjectChat(s));
      if (match) {
        const meta = convoMetaBySelection[match.id];
        setActiveChat({
          mode: "selection",
          selectionId: match.id,
          projectTitle: match.shared_project_title || "Project Conversation",
          partnerName: meta?.counterparty_name || "Assigned Freelancer",
          workflowStatus: match.workflow_status || match.selection_status || "",
          acceptanceNote: match.freelancer_response_note || "",
        });
        autoOpenedChatRef.current = true;
      }
    } else if (teamAssignId) {
      const tMatch = teamAssignments.find(
        (a) => String(a.id) === String(teamAssignId) && canOpenTeamClientChat(a)
      );
      if (tMatch) {
        setActiveChat({
          mode: "team",
          assignmentId: tMatch.id,
          projectTitle: tMatch.shared_project_title || "Team Project",
          partnerName: tMatch.team_name_snapshot || "Team Collective",
          workflowStatus: tMatch.workflow_status || "",
          acceptanceNote: tMatch.leader_response_note || "",
        });
        autoOpenedChatRef.current = true;
      }
    }
  }, [loading, selections, teamAssignments, convoMetaBySelection]);

  const handleImportActiveBrief = () => {
    if (!hasSessionDraft) return;
    setForm((prev) => ({
      ...prev,
      title: draftTitle || analysisResult?.project_title || prev.title,
      description: draftRequest || briefDraft.overview || prev.description,
      deliverablesText: (briefDraft.deliverables || []).map((d) => d.text).join("\n"),
      brief_snapshot: analysisResult
        ? {
            source: "briefready_ai",
            project_title: analysisResult.project_title,
            project_summary: analysisResult.project_summary,
            confirmed_count: (analysisResult.confirmed_requirements || []).length,
            unclear_count: (analysisResult.unclear_requirements || []).length,
            missing_count: (analysisResult.missing_requirements || []).length,
            confirmed_requirements: analysisResult.confirmed_requirements || [],
            unclear_requirements: analysisResult.unclear_requirements || [],
            missing_requirements: analysisResult.missing_requirements || [],
            deliverables: analysisResult.deliverables || [],
            clarification_questions: analysisResult.clarification_questions || [],
            project_brief: analysisResult.project_brief || {},
            metadata: analysisResult.metadata || {},
          }
        : null,
    }));
    notify("success", "Imported active BriefReady brief (CONFIRMED / UNCLEAR / MISSING preserved).");
  };

  const handleCreate = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const token = await getAccessToken();
      if (!token) {
        setError("Session expired. Please sign in again.");
        return;
      }
      const required_skills = form.skillsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 30);
      const deliverables = form.deliverablesText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 50)
        .map((title, idx) => ({ id: `del-${Date.now()}-${idx}`, title: title.slice(0, 200), status: "pending" }));
      const reference_links = form.referenceLink.trim()
        ? [{ id: `ref-${Date.now()}`, label: "Reference", url: form.referenceLink.trim() }]
        : [];

      const res = await createClientProject(
        {
          title: form.title,
          description: form.description,
          required_skills,
          deliverables,
          deadline: form.deadline || null,
          budget_note: form.budget_note,
          reference_links,
          brief_snapshot: form.brief_snapshot,
          status: form.status,
        },
        token
      );
      if (!res.ok) {
        setError(res.error || "Unable to create project.");
        return;
      }
      setForm({
        title: "",
        description: "",
        skillsText: "",
        deliverablesText: "",
        deadline: "",
        budget_note: "",
        referenceLink: "",
        status: "OPEN",
        brief_snapshot: null,
      });
      notify("success", "Client project saved to Supabase.");
      await refreshData();
    } finally {
      setSaving(false);
    }
  };

  const handleApproveBrief = async (proj) => {
    setApprovingId(proj.id);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await approveClientProjectBrief(proj.id, { publish_open: true }, token);
      if (!res.ok) {
        notify("error", res.error || "Unable to approve brief.");
        return;
      }
      notify("success", "Approved project brief published to eligible freelancers.");
      await refreshData();
    } finally {
      setApprovingId(null);
    }
  };

  const handleReviewSubmission = async (subId, decision) => {
    const feedback = (feedbackDraft[subId] || "").trim();
    if (decision === "REVISION_REQUESTED" && !feedback) {
      notify("error", "Please enter revision feedback before requesting changes.");
      return;
    }
    setReviewingId(subId);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await reviewProjectSubmission(subId, decision, feedback, token);
      if (!res.ok) {
        notify("error", res.error || "Unable to submit review.");
        return;
      }
      setFeedbackDraft((prev) => ({ ...prev, [subId]: "" }));
      notify(
        "success",
        decision === "APPROVED"
          ? "Submission approved — project marked COMPLETED."
          : "Revision requested with your feedback."
      );
      await refreshData();
    } finally {
      setReviewingId(null);
    }
  };

  const handleDocUpload = async (projectId, file) => {
    if (!file) return;
    const token = await getAccessToken();
    if (!token) return;
    const res = await uploadProjectDocument(projectId, file, token);
    if (!res.ok) {
      notify("error", res.error || "Document upload failed.");
      return;
    }
    notify("success", "Supporting document stored privately.");
    await refreshData();
  };

  const handleDocDownload = async (projectId, docId) => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await getProjectDocumentDownload(projectId, docId, token);
    if (!res.ok || !res.data?.signed_url) {
      notify("error", res.error || "Unable to generate signed link.");
      return;
    }
    window.open(res.data.signed_url, "_blank", "noopener,noreferrer");
  };

  const handleDeleteProject = async (projectId) => {
    if (!window.confirm("Delete this project and its private supporting document metadata?")) return;
    const token = await getAccessToken();
    if (!token) return;
    const res = await deleteClientProject(projectId, token);
    if (!res.ok) {
      notify("error", res.error || "Delete failed.");
      return;
    }
    notify("success", "Project deleted.");
    await refreshData();
  };

  return (
    <div className="analysis-stack">
      <section className="wsc-hero wsc-hero--compact" aria-label="Project workspace overview">
        <div>
          <span className="wsc-eyebrow">
            <span className="wsc-eyebrow__dot" aria-hidden="true" />
            Project Command Pipeline
          </span>
          <h2 className="wsc-hero__title">
            <AnimatedCounter value={projects.length} /> saved project{projects.length === 1 ? "" : "s"} ·{" "}
            <em><AnimatedCounter value={selections.length} /> selection{selections.length === 1 ? "" : "s"}</em>
          </h2>
          <p className="wsc-hero__copy">
            Import AI-verified briefs, attach private documents, shortlist freelancers, approve
            deliverables, and communicate inside isolated party-only threads.
          </p>
        </div>
        <OrbitalProgressRing
          percent={
            projects.length === 0
              ? 0
              : Math.round(
                  (projects.filter((p) => p.status === "COMPLETED").length / projects.length) * 100
                )
          }
          size={92}
          stroke={7}
          sublabel="COMPLETE"
        />
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Create New Project</h2>
            <p className="card-subtitle">
              Import your current BriefReady AI analysis or write requirements directly. Draft briefs stay private until you click Approve &amp; Publish Brief.
            </p>
          </div>
          {hasSessionDraft && (
            <button type="button" className="btn btn--secondary btn--sm" onClick={handleImportActiveBrief}>
              <FileTextIcon size={15} />
              <span>Import Active BriefReady Brief</span>
            </button>
          )}
        </div>

        {error && (
          <div className="notice-box notice-box--error" role="alert">
            <p>{error}</p>
          </div>
        )}

        {form.brief_snapshot && (
          <div className="notice-box notice-box--info" role="status">
            <p>
              Linked BriefReady AI snapshot attached: {form.brief_snapshot.confirmed_count} Confirmed ·{" "}
              {form.brief_snapshot.unclear_count} Unclear · {form.brief_snapshot.missing_count} Missing.
            </p>
          </div>
        )}

        <form onSubmit={handleCreate} className="brief-form-grid">
          <div className="form-group">
            <label className="form-label" htmlFor="cp-title">Project Title *</label>
            <input
              id="cp-title"
              required
              className="text-input"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="College Event Management Website"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="cp-deadline">Target Deadline</label>
            <input
              id="cp-deadline"
              type="date"
              className="text-input"
              value={form.deadline}
              onChange={(e) => setForm({ ...form, deadline: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="cp-skills">Required Skills (comma-separated)</label>
            <input
              id="cp-skills"
              className="text-input"
              value={form.skillsText}
              onChange={(e) => setForm({ ...form, skillsText: e.target.value })}
              placeholder="Next.js, FastAPI, PostgreSQL"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="cp-budget">Budget Note (optional)</label>
            <input
              id="cp-budget"
              className="text-input"
              value={form.budget_note}
              onChange={(e) => setForm({ ...form, budget_note: e.target.value })}
              placeholder="To Be Confirmed"
            />
          </div>
          <div className="form-group brief-span-full">
            <label className="form-label" htmlFor="cp-desc">Project Description / Client Request *</label>
            <textarea
              id="cp-desc"
              required
              minLength={10}
              rows={4}
              className="text-area"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Describe objectives, users, and explicit expectations."
            />
          </div>
          <div className="form-group brief-span-full">
            <label className="form-label" htmlFor="cp-deliv">Deliverables (one per line)</label>
            <textarea
              id="cp-deliv"
              rows={3}
              className="text-area"
              value={form.deliverablesText}
              onChange={(e) => setForm({ ...form, deliverablesText: e.target.value })}
              placeholder="Responsive web app&#10;API documentation&#10;Deployment handoff guide"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="cp-ref">Reference Link (optional)</label>
            <input
              id="cp-ref"
              type="url"
              className="text-input"
              value={form.referenceLink}
              onChange={(e) => setForm({ ...form, referenceLink: e.target.value })}
              placeholder="https://example.org/spec"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="cp-status">Project Status</label>
            <select
              id="cp-status"
              className="select-input"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              <option value="DRAFT">Draft</option>
              <option value="OPEN">Open for selection</option>
              <option value="IN_SELECTION">In selection</option>
            </select>
          </div>
          <div className="brief-span-full platform-inline-actions">
            <button type="submit" className="btn btn--primary" disabled={saving}>
              <PlusCircleIcon size={16} />
              <span>{saving ? "Saving…" : "Save Client Project"}</span>
            </button>
          </div>
        </form>
      </section>

      <section className="card">
        <h2 className="card-title">Saved Projects ({projects.length})</h2>
        {loading ? (
          <p className="card-subtitle">Loading projects…</p>
        ) : projects.length === 0 ? (
          <p className="tbc-line" style={{ marginTop: "0.75rem" }}>
            No saved client projects yet. Create one above or import a BriefReady AI brief.
          </p>
        ) : (
          <div className="analysis-stack" style={{ marginTop: "1rem" }}>
            {projects.map((proj) => {
              const docs = docsByProject[proj.id] || [];
              const projSelections = selections.filter((s) => s.project_id === proj.id);
              const isSelected = selectedProjectId === proj.id;
              const briefEditable = canEditProjectBrief(proj, projSelections);
              const handleCardClick = (event) => {
                if (
                  event.target.closest(
                    "button, a, input, textarea, select, label, details, summary, form"
                  )
                ) {
                  return;
                }
                setSelectedProjectId((prev) => (prev === proj.id ? null : proj.id));
              };
              return (
                <article
                  key={proj.id}
                  className={`project-row-card project-row-card--interactive ${isSelected ? "is-selected" : ""}`}
                  onClick={handleCardClick}
                >
                  <div className="card-header">
                    <div>
                      <div className="req-section__title-row">
                        <h3 className="card-title">
                          <button
                            type="button"
                            className="project-card-title-btn"
                            aria-expanded={isSelected}
                            onClick={() =>
                              setSelectedProjectId((prev) => (prev === proj.id ? null : proj.id))
                            }
                          >
                            {proj.title}
                          </button>
                        </h3>
                        <StatusBadge
                          label={proj.status}
                          variant={projectStatusVariant(proj.status)}
                          className="status-badge--compact"
                        />
                        {proj.brief_approved && (
                          <StatusBadge label="Brief Approved" variant="confirmed" className="status-badge--compact" />
                        )}
                      </div>
                      <p className="card-subtitle">
                        {proj.deadline ? `Deadline: ${proj.deadline} · ` : "Deadline: To Be Confirmed · "}
                        {proj.budget_note ? `Budget: ${proj.budget_note}` : "Budget: To Be Confirmed"}
                        {proj.progress_percent > 0 ? ` · Progress: ${proj.progress_percent}%` : ""}
                        {briefEditable && !isSelected ? " · Click project to edit brief" : ""}
                      </p>
                    </div>
                    <div className="platform-inline-actions">
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => handleApproveBrief(proj)}
                        disabled={approvingId === proj.id}
                      >
                        <CheckCircleIcon size={14} />
                        <span>
                          {approvingId === proj.id
                            ? "Publishing…"
                            : proj.brief_approved
                              ? "Republish Brief"
                              : "Approve & Publish Brief"}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn--danger"
                        onClick={() => handleDeleteProject(proj.id)}
                        aria-label={`Delete ${proj.title}`}
                      >
                        <TrashIcon size={15} />
                      </button>
                    </div>
                  </div>

                  {isSelected && (
                    <div
                      className={`project-edit-brief-bar ${briefEditable ? "" : "project-edit-brief-bar--locked"}`}
                      role="region"
                      aria-label={`Brief edit options for ${proj.title}`}
                    >
                      {briefEditable ? (
                        <>
                          <p className="project-edit-brief-bar__text">
                            {proj.brief_approved
                              ? "No freelancer is assigned yet. Edit to update this approved brief (re-approve & publish when ready)."
                              : "No freelancer is assigned yet. You can edit the full project brief before assigning a freelancer."}
                          </p>
                          <Link
                            href={`/create?projectId=${encodeURIComponent(proj.id)}`}
                            className="btn btn--primary btn--sm"
                            onClick={() => loadSavedProject(proj)}
                          >
                            <FileTextIcon size={14} />
                            <span>Edit Project Brief</span>
                          </Link>
                        </>
                      ) : (
                        <p className="project-edit-brief-bar__text">
                          Brief editing is locked because a freelancer has already been invited or assigned to this project.
                        </p>
                      )}
                    </div>
                  )}

                  <p className="project-row-card__desc">{proj.description}</p>

                  {proj.progress_percent > 0 && (
                    <div className="progress-bar-track" style={{ marginTop: "0.5rem" }}>
                      <div className="progress-bar-fill" style={{ width: `${proj.progress_percent}%` }} />
                    </div>
                  )}

                  {Array.isArray(proj.required_skills) && proj.required_skills.length > 0 && (
                    <div className="badge-row" style={{ marginTop: "0.5rem" }}>
                      {proj.required_skills.map((s) => (
                        <span key={s} className="skill-chip">{s}</span>
                      ))}
                    </div>
                  )}

                  {proj.brief_snapshot && (
                    <div className="badge-row" style={{ marginTop: "0.5rem" }}>
                      <StatusBadge label={`Confirmed: ${proj.brief_snapshot.confirmed_count ?? 0}`} variant="confirmed" className="status-badge--compact" />
                      <StatusBadge label={`Unclear: ${proj.brief_snapshot.unclear_count ?? 0}`} variant="unclear" className="status-badge--compact" />
                      <StatusBadge label={`Missing: ${proj.brief_snapshot.missing_count ?? 0}`} variant="missing" className="status-badge--compact" />
                    </div>
                  )}

                  <div className="project-subblock">
                    <div className="project-subblock__head">
                      <strong>Private Supporting Documents ({docs.length})</strong>
                      <label className="btn btn--secondary btn--sm file-upload-btn">
                        <span>Attach Document (≤10 MB)</span>
                        <input
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg,.txt,.md"
                          hidden
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            handleDocUpload(proj.id, f);
                          }}
                        />
                      </label>
                    </div>
                    {docs.length > 0 && (
                      <ul className="brief-item-list">
                        {docs.map((doc) => (
                          <li key={doc.id} className="brief-item-row">
                            <span>{doc.original_filename} ({Math.round(doc.file_size_bytes / 1024)} KB)</span>
                            <button type="button" className="btn btn--ghost btn--sm" onClick={() => handleDocDownload(proj.id, doc.id)}>
                              Download (60s link)
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="project-subblock">
                    <div className="project-subblock__head">
                      <strong>Shortlisted &amp; Assigned Freelancers ({projSelections.length})</strong>
                      <Link href="/freelancers" className="inline-link">Browse Freelancers →</Link>
                    </div>
                    {(() => {
                      const activeTeam = findActiveTeamAssignmentForProject(proj.id, teamAssignments);
                      if (!activeTeam) return null;
                      return (
                        <div className="project-subblock" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}>
                          <div>
                            <strong>Assigned Team: {activeTeam.team_name_snapshot}</strong>
                            <p className="card-subtitle">
                              Status: {activeTeam.workflow_status} · Leader is primary contact (internal team chat stays private).
                            </p>
                          </div>
                          <button
                            type="button"
                            className="btn btn--primary btn--sm ws-chat-launch-btn"
                            onClick={() =>
                              setActiveChat({
                                mode: "team",
                                assignmentId: activeTeam.id,
                                projectTitle: activeTeam.shared_project_title || proj.title,
                                partnerName: activeTeam.team_name_snapshot || "Team Collective",
                                workflowStatus: activeTeam.workflow_status || "",
                                acceptanceNote: activeTeam.leader_response_note || "",
                              })
                            }
                          >
                            <UsersRound size={14} aria-hidden="true" />
                            <span>Chat with Team</span>
                          </button>
                        </div>
                      );
                    })()}

                    {projSelections.length > 0 && (
                      <div className="analysis-stack" style={{ marginTop: "0.75rem" }}>
                        {projSelections.map((sel) => {
                          const subs = subsBySelection[sel.id] || [];
                          const meta = convoMetaBySelection[sel.id];
                          const unread = Number(meta?.unread_count || 0);
                          const chatActive = canOpenProjectChat(sel);
                          const partnerName = meta?.counterparty_name || "Assigned Freelancer";
                          return (
                            <div key={sel.id} className="report-panel analysis-stack">
                              <div className="brief-item-row">
                                <div>
                                  <div className="req-section__title-row">
                                    <strong>{partnerName}</strong>
                                    <Link href={`/freelancers/${sel.freelancer_user_id}`} className="inline-link">
                                      View Profile →
                                    </Link>
                                  </div>
                                  <p className="card-subtitle">
                                    Workflow: <strong>{sel.workflow_status || sel.selection_status}</strong> · Progress: {sel.progress_percent ?? 0}%
                                    {sel.freelancer_response_note ? ` · Note: "${sel.freelancer_response_note}"` : ""}
                                  </p>
                                </div>
                                <div className="platform-inline-actions">
                                  {chatActive && (
                                    <button
                                      type="button"
                                      className="btn btn--primary btn--sm ws-chat-launch-btn"
                                      onClick={() =>
                                        setActiveChat({
                                          mode: "selection",
                                          selectionId: sel.id,
                                          projectTitle: sel.shared_project_title || proj.title,
                                          partnerName,
                                          workflowStatus: sel.workflow_status || sel.selection_status || "",
                                          acceptanceNote: sel.freelancer_response_note || "",
                                        })
                                      }
                                    >
                                      <MessageSquare size={14} aria-hidden="true" />
                                      <span>Chat with Freelancer</span>
                                      {unread > 0 && (
                                        <span className="ws-chat-unread-pill" aria-label={`${unread} unread messages`}>
                                          {unread > 99 ? "99+" : unread}
                                        </span>
                                      )}
                                    </button>
                                  )}
                                  <StatusBadge
                                    label={sel.workflow_status || sel.selection_status}
                                    variant={projectStatusVariant(sel.workflow_status || sel.selection_status)}
                                    className="status-badge--compact"
                                  />
                                  <button
                                    type="button"
                                    className="icon-btn icon-btn--danger"
                                    aria-label="Remove selection"
                                    onClick={async () => {
                                      const token = await getAccessToken();
                                      if (!token) return;
                                      await removeFreelancerSelection(proj.id, sel.freelancer_user_id, token);
                                      await refreshData();
                                    }}
                                  >
                                    <TrashIcon size={14} />
                                  </button>
                                </div>
                              </div>

                              {subs.length > 0 && (
                                <div className="project-subblock">
                                  <strong>Deliverable Submissions ({subs.length})</strong>
                                  <ul className="analysis-stack" style={{ marginTop: "0.5rem" }}>
                                    {subs.map((sub) => (
                                      <li key={sub.id} className="card" style={{ padding: "0.85rem" }}>
                                        <div className="req-section__title-row">
                                          <strong>{sub.title}</strong>
                                          <StatusBadge
                                            label={sub.status}
                                            variant={sub.status === "APPROVED" ? "confirmed" : sub.status === "REVISION_REQUESTED" ? "unclear" : "connecting"}
                                            className="status-badge--compact"
                                          />
                                        </div>
                                        <p className="project-row-card__desc" style={{ marginTop: "0.35rem" }}>{sub.summary}</p>
                                        {sub.deliverable_url && (
                                          <a href={sub.deliverable_url} target="_blank" rel="noopener noreferrer" className="inline-link">
                                            Open Deliverable Link ↗
                                          </a>
                                        )}
                                        {sub.client_feedback && (
                                          <p className="card-subtitle" style={{ marginTop: "0.35rem" }}>
                                            Your feedback: {sub.client_feedback}
                                          </p>
                                        )}
                                        {sub.status === "SUBMITTED" && (
                                          <div style={{ marginTop: "0.6rem" }} className="analysis-stack">
                                            <textarea
                                              rows={2}
                                              className="text-area"
                                              placeholder="Review feedback (required if requesting revisions)…"
                                              value={feedbackDraft[sub.id] || ""}
                                              onChange={(e) => setFeedbackDraft((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                                            />
                                            <div className="platform-inline-actions">
                                              <button
                                                type="button"
                                                className="btn btn--secondary btn--sm"
                                                disabled={reviewingId === sub.id}
                                                onClick={() => handleReviewSubmission(sub.id, "REVISION_REQUESTED")}
                                              >
                                                Request Revision
                                              </button>
                                              <button
                                                type="button"
                                                className="btn btn--primary btn--sm"
                                                disabled={reviewingId === sub.id}
                                                onClick={() => handleReviewSubmission(sub.id, "APPROVED")}
                                              >
                                                Approve &amp; Complete Project
                                              </button>
                                            </div>
                                          </div>
                                        )}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              <TechnicalProposalsPanel
                                selectionId={sel.id}
                                role="client"
                                getAccessToken={getAccessToken}
                                onAgreed={refreshData}
                                notify={notify}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
      <ProjectChatDrawer
        open={Boolean(activeChat)}
        onClose={() => setActiveChat(null)}
        mode={activeChat?.mode || "selection"}
        selectionId={activeChat?.selectionId || null}
        assignmentId={activeChat?.assignmentId || null}
        projectTitle={activeChat?.projectTitle || "Project Conversation"}
        partnerName={activeChat?.partnerName || ""}
        workflowStatus={activeChat?.workflowStatus || ""}
        acceptanceNote={activeChat?.acceptanceNote || ""}
        role="client"
        onUpdated={refreshConversationMeta}
        notify={notify}
      />
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function ClientProjectsPage() {
  return (
    <WorkspaceShell
      title="Client Projects"
      description="Create structured project specs, approve & publish briefs, review freelancer deliverables, and approve project completion."
      breadcrumbs={[
        { label: "Client Dashboard", href: "/client/dashboard" },
        { label: "My Projects" },
      ]}
      actions={
        <Link href="/freelancers" className="btn btn--primary btn--sm">
          Find Freelancers
        </Link>
      }
    >
      <RoleGuard requiredRole="client">
        <ClientProjectsContent />
      </RoleGuard>
    </WorkspaceShell>
  );
}
