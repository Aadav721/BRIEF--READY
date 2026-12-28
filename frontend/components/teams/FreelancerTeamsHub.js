"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  Check,
  Crown,
  Download,
  Lock,
  LogOut,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import {
  archiveOrDeleteTeam,
  cancelLeadershipTransfer,
  cancelTeamInvitation,
  confirmTeamRoster,
  createTeam,
  createTeamTask,
  deleteTeamTask,
  getInternalAttachmentDownloadUrl,
  getTeamWorkspace,
  inviteFreelancerToTeam,
  leaveTeam,
  listFreelancerTeamAssignments,
  listIncomingLeadershipTransfers,
  listIncomingTeamInvitations,
  listInternalTeamAttachments,
  listInternalTeamMessages,
  listMyTeams,
  listTeamClientMessages,
  listTeamDeliverables,
  markInternalTeamMessagesRead,
  proposeTeamRoster,
  removeTeamMember,
  requestLeadershipTransfer,
  respondLeadershipTransfer,
  respondTeamInvitation,
  respondTeamParticipation,
  searchInvitableFreelancers,
  sendInternalTeamMessage,
  sendTeamClientMessage,
  submitTeamDeliverable,
  updateTeam,
  updateTeamTask,
  uploadInternalTeamAttachment,
} from "@/lib/teamsApi";

function splitCsv(val) {
  return String(val || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function isSafeHttps(url) {
  return typeof url === "string" && /^https:\/\//i.test(url.trim());
}

export default function FreelancerTeamsHub() {
  const { user, getAccessToken } = useAuth();
  const [view, setView] = useState("teams"); // teams | invitations | transfers | projects | create
  const [teams, setTeams] = useState([]);
  const [incomingInvites, setIncomingInvites] = useState([]);
  const [incomingTransfers, setIncomingTransfers] = useState([]);
  const [myAssignments, setMyAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  const [activeTeamId, setActiveTeamId] = useState("");
  const [workspaceTab, setWorkspaceTab] = useState("members"); // members | chat | projects | settings
  const [workspace, setWorkspace] = useState(null);
  const [wsLoading, setWsLoading] = useState(false);

  // Create team form
  const [createForm, setCreateForm] = useState({
    name: "",
    description: "",
    public_intro: "",
    logo_url: "",
    primary_categories: "",
    specializations: "",
    skills: "",
    expertise_areas: "",
    preferred_project_categories: "",
    is_public: true,
  });
  const [creating, setCreating] = useState(false);

  // Invitable freelancer search
  const [inviteSearch, setInviteSearch] = useState("");
  const [inviteSkill, setInviteSkill] = useState("");
  const [invitable, setInvitable] = useState([]);
  const [inviteMsg, setInviteMsg] = useState("");
  const [searchingInvite, setSearchingInvite] = useState(false);

  // Internal chat & attachments
  const [internalMessages, setInternalMessages] = useState([]);
  const [internalFiles, setInternalFiles] = useState([]);
  const [chatDraft, setChatDraft] = useState("");
  const [chatAssignmentFilter, setChatAssignmentFilter] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Active team project management
  const [selectedAssignmentId, setSelectedAssignmentId] = useState("");
  const [rosterSelection, setRosterSelection] = useState({});
  const [rosterRoles, setRosterRoles] = useState({});
  const [rosterNote, setRosterNote] = useState("");
  const [tasks, setTasks] = useState([]);
  const [taskForm, setTaskForm] = useState({ title: "", description: "", assigned_to_user_id: "", priority: "MEDIUM", due_date: "" });
  const [taskSubDrafts, setTaskSubDrafts] = useState({});
  const [clientMessages, setClientMessages] = useState([]);
  const [clientMsgDraft, setClientMsgDraft] = useState("");
  const [deliverables, setDeliverables] = useState([]);
  const [delivForm, setDelivForm] = useState({ title: "", summary: "", delivery_url: "" });

  // Settings & Leadership
  const [settingsForm, setSettingsForm] = useState(null);
  const [transferToUserId, setTransferToUserId] = useState("");
  const [transferNote, setTransferNote] = useState("");
  const [confirmArchiveAction, setConfirmArchiveAction] = useState("");
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState("");

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const refreshAll = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) {
      setLoading(false);
      return;
    }
    const [tRes, iRes, trRes, aRes] = await Promise.all([
      listMyTeams(token),
      listIncomingTeamInvitations(token),
      listIncomingLeadershipTransfers(token),
      listFreelancerTeamAssignments(token),
    ]);
    if (tRes.ok) {
      const list = tRes.data?.teams || [];
      setTeams(list);
      setActiveTeamId((prev) => (prev && list.some((t) => t.id === prev) ? prev : list[0]?.id || ""));
    }
    if (iRes.ok) setIncomingInvites(iRes.data?.invitations || []);
    if (trRes.ok) setIncomingTransfers(trRes.data?.transfers || []);
    if (aRes.ok) setMyAssignments(aRes.data?.assignments || []);
    setLoading(false);
  }, [getAccessToken]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const loadWorkspace = useCallback(
    async (teamId) => {
      if (!teamId) {
        setWorkspace(null);
        return;
      }
      setWsLoading(true);
      const token = await getAccessToken();
      if (!token) return;
      const res = await getTeamWorkspace(teamId, token);
      if (res.ok) {
        setWorkspace(res.data);
        const t = res.data?.team;
        if (t) {
          setSettingsForm({
            name: t.name || "",
            description: t.description || "",
            public_intro: t.public_intro || "",
            logo_url: t.logo_url || "",
            availability_status: t.availability_status || "AVAILABLE",
            is_public: Boolean(t.is_public),
          });
        }
        const firstAssign = (res.data?.assignments || [])[0];
        if (firstAssign) {
          setSelectedAssignmentId((prev) =>
            prev && (res.data?.assignments || []).some((a) => a.id === prev) ? prev : firstAssign.id
          );
        }
      } else {
        notify("error", res.error || "Unable to load team workspace.");
      }
      setWsLoading(false);
    },
    [getAccessToken, notify]
  );

  useEffect(() => {
    if (activeTeamId) {
      loadWorkspace(activeTeamId);
      setConfirmArchiveAction("");
      setConfirmLeave(false);
      setConfirmRemoveId("");
    }
  }, [activeTeamId, loadWorkspace]);

  const loadInternalChat = useCallback(async () => {
    if (!activeTeamId) return;
    const token = await getAccessToken();
    if (!token) return;
    const [mRes, fRes] = await Promise.all([
      listInternalTeamMessages(activeTeamId, chatAssignmentFilter || null, token),
      listInternalTeamAttachments(activeTeamId, token),
    ]);
    if (mRes.ok) setInternalMessages(mRes.data?.messages || []);
    if (fRes.ok) setInternalFiles(fRes.data?.attachments || []);
    markInternalTeamMessagesRead(activeTeamId, chatAssignmentFilter || null, token).catch(() => {});
  }, [activeTeamId, chatAssignmentFilter, getAccessToken]);

  useEffect(() => {
    if (workspaceTab === "chat" && activeTeamId) {
      loadInternalChat();
      const sb = createClient();
      const ch = sb
        .channel(`team-internal-${activeTeamId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "team_internal_messages",
            filter: `team_id=eq.${activeTeamId}`,
          },
          (payload) => {
            if (payload?.new) {
              setInternalMessages((prev) =>
                prev.some((m) => m.id === payload.new.id) ? prev : [...prev, payload.new]
              );
            }
          }
        )
        .subscribe();
      return () => {
        sb.removeChannel(ch);
      };
    }
    return undefined;
  }, [workspaceTab, activeTeamId, loadInternalChat]);

  const loadAssignmentDetails = useCallback(async () => {
    if (!selectedAssignmentId) return;
    const token = await getAccessToken();
    if (!token) return;
    const assign = myAssignments.find((a) => a.id === selectedAssignmentId) ||
      (workspace?.assignments || []).find((a) => a.id === selectedAssignmentId);
    const isLeader = assign && String(assign.team_leader_user_id) === String(user?.id);
    const calls = [
      listTeamTasks(selectedAssignmentId, token),
      listTeamDeliverables(selectedAssignmentId, token),
    ];
    if (isLeader) calls.push(listTeamClientMessages(selectedAssignmentId, token));
    const [tRes, dRes, cmRes] = await Promise.all(calls);
    if (tRes?.ok) setTasks(tRes.data?.tasks || []);
    if (dRes?.ok) setDeliverables(dRes.data?.deliverables || []);
    if (cmRes?.ok) setClientMessages(cmRes.data?.messages || []);
    else setClientMessages([]);
  }, [selectedAssignmentId, myAssignments, workspace?.assignments, user?.id, getAccessToken]);

  useEffect(() => {
    if (workspaceTab === "projects" && selectedAssignmentId) {
      loadAssignmentDetails();
    }
  }, [workspaceTab, selectedAssignmentId, loadAssignmentDetails]);

  const handleCreateTeam = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await createTeam(
        {
          name: createForm.name.trim(),
          description: createForm.description.trim(),
          public_intro: createForm.public_intro.trim(),
          logo_url: createForm.logo_url.trim() || null,
          primary_categories: splitCsv(createForm.primary_categories),
          specializations: splitCsv(createForm.specializations),
          skills: splitCsv(createForm.skills),
          expertise_areas: splitCsv(createForm.expertise_areas),
          preferred_project_categories: splitCsv(createForm.preferred_project_categories),
          is_public: createForm.is_public,
        },
        token
      );
      if (!res.ok) {
        notify("error", res.error || "Unable to create team.");
        return;
      }
      const created = res.data?.team;
      setCreateForm({
        name: "",
        description: "",
        public_intro: "",
        logo_url: "",
        primary_categories: "",
        specializations: "",
        skills: "",
        expertise_areas: "",
        preferred_project_categories: "",
        is_public: true,
      });
      notify("success", `Team "${created?.name || ""}" created! You are now Team Leader.`);
      await refreshAll();
      if (created?.id) {
        setActiveTeamId(created.id);
        setView("teams");
        setWorkspaceTab("members");
      }
    } finally {
      setCreating(false);
    }
  };

  const handleSearchInvite = async (e) => {
    e?.preventDefault();
    if (!activeTeamId) return;
    setSearchingInvite(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await searchInvitableFreelancers(activeTeamId, inviteSearch, inviteSkill, token);
      if (res.ok) setInvitable(res.data?.freelancers || []);
      else notify("error", res.error || "Search failed.");
    } finally {
      setSearchingInvite(false);
    }
  };

  const activeTeamAssignments = useMemo(() => {
    const teamIds = new Set((workspace?.assignments || []).map((a) => a.id));
    return myAssignments.filter((a) => teamIds.has(a.id));
  }, [myAssignments, workspace?.assignments]);

  const currentAssign = useMemo(
    () =>
      activeTeamAssignments.find((a) => a.id === selectedAssignmentId) ||
      myAssignments.find((a) => a.id === selectedAssignmentId) ||
      null,
    [activeTeamAssignments, myAssignments, selectedAssignmentId]
  );

  const isLeader = workspace?.my_role === "LEADER";
  const otherMembers = (workspace?.members || []).filter((m) => m.user_id !== user?.id);

  return (
    <div className="analysis-stack">
      {/* Collective Disclaimer & Quick Stats */}
      <div className="collab-kpi-grid" aria-label="Team overview metrics">
        <div className="collab-kpi-card">
          <span className="collab-kpi-card__k">MY TEAMS</span>
          <strong className="collab-kpi-card__v">{loading ? "—" : teams.length}</strong>
          <span className="collab-kpi-card__sub">Active memberships</span>
        </div>
        <div className="collab-kpi-card">
          <span className="collab-kpi-card__k">TEAM INVITATIONS</span>
          <strong className="collab-kpi-card__v">{incomingInvites.length}</strong>
          <span className="collab-kpi-card__sub">Awaiting your response</span>
        </div>
        <div className="collab-kpi-card">
          <span className="collab-kpi-card__k">LEADERSHIP TRANSFERS</span>
          <strong className="collab-kpi-card__v">{incomingTransfers.length}</strong>
          <span className="collab-kpi-card__sub">Pending consent</span>
        </div>
        <div className="collab-kpi-card">
          <span className="collab-kpi-card__k">TEAM PROJECTS</span>
          <strong className="collab-kpi-card__v">{myAssignments.length}</strong>
          <span className="collab-kpi-card__sub">Offers &amp; assignments</span>
        </div>
      </div>

      {/* Primary Section Tabs */}
      <div className="collab-chip-row" role="tablist" aria-label="Teams navigation">
        {[
          { id: "teams", label: `My Teams (${teams.length})` },
          { id: "invitations", label: `Invitations (${incomingInvites.length})` },
          { id: "transfers", label: `Leadership Transfers (${incomingTransfers.length})` },
          { id: "projects", label: `Project Offers & Consent (${myAssignments.length})` },
          { id: "create", label: "+ Create Team" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={view === tab.id}
            className={`collab-chip ${view === tab.id ? "is-active" : ""}`}
            onClick={() => setView(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <p className="card-subtitle">
        Freelancer teams on BriefReady are collaborative collectives, not legally incorporated companies. You can continue accepting individual projects anytime.
      </p>

      {/* CREATE TEAM */}
      {view === "create" && (
        <section className="card">
          <h2 className="card-title">Create a Freelancer Team</h2>
          <p className="card-subtitle">
            You become the initial Team Leader. Invite at least one more freelancer to accept so your collective becomes active for clients.
          </p>
          <form onSubmit={handleCreateTeam} className="brief-form-grid" style={{ marginTop: "0.85rem" }}>
            <div className="form-group">
              <label className="form-label">Team Name *</label>
              <input className="text-input" required minLength={2} maxLength={120} value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} placeholder="e.g. Code Warriors" />
            </div>
            <div className="form-group">
              <label className="form-label">Logo URL (optional HTTPS)</label>
              <input className="text-input" type="url" value={createForm.logo_url} onChange={(e) => setCreateForm({ ...createForm, logo_url: e.target.value })} placeholder="https://example.com/team-logo.png" />
            </div>
            <div className="form-group brief-span-full">
              <label className="form-label">Team Description</label>
              <textarea className="text-area" rows={3} maxLength={3000} value={createForm.description} onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })} placeholder="Describe how your collective works together and what projects you deliver." />
            </div>
            <div className="form-group brief-span-full">
              <label className="form-label">Public Team Introduction (optional)</label>
              <input className="text-input" maxLength={1500} value={createForm.public_intro} onChange={(e) => setCreateForm({ ...createForm, public_intro: e.target.value })} placeholder="Short pitch shown to clients browsing teams." />
            </div>
            <div className="form-group">
              <label className="form-label">Primary Categories (comma-separated)</label>
              <input className="text-input" value={createForm.primary_categories} onChange={(e) => setCreateForm({ ...createForm, primary_categories: e.target.value })} placeholder="Web Development, Mobile Apps, UI/UX" />
            </div>
            <div className="form-group">
              <label className="form-label">Specializations (comma-separated)</label>
              <input className="text-input" value={createForm.specializations} onChange={(e) => setCreateForm({ ...createForm, specializations: e.target.value })} placeholder="Full-Stack SaaS, E-Commerce, AI APIs" />
            </div>
            <div className="form-group">
              <label className="form-label">Skills (comma-separated)</label>
              <input className="text-input" value={createForm.skills} onChange={(e) => setCreateForm({ ...createForm, skills: e.target.value })} placeholder="React, Next.js, FastAPI, PostgreSQL, Figma" />
            </div>
            <div className="form-group">
              <label className="form-label">Preferred Project Categories</label>
              <input className="text-input" value={createForm.preferred_project_categories} onChange={(e) => setCreateForm({ ...createForm, preferred_project_categories: e.target.value })} placeholder="MVP Builds, Dashboards, Redesigns" />
            </div>
            <div className="form-group brief-span-full">
              <label style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem", fontSize: "0.86rem" }}>
                <input type="checkbox" checked={createForm.is_public} onChange={(e) => setCreateForm({ ...createForm, is_public: e.target.checked })} />
                <span>List publicly to clients once at least 2 accepted members join</span>
              </label>
            </div>
            <div className="brief-span-full">
              <button type="submit" className="btn btn--primary btn--sm" disabled={creating}>
                <Plus size={14} />
                <span>{creating ? "Creating…" : "Create Team"}</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* INCOMING TEAM INVITATIONS */}
      {view === "invitations" && (
        <section className="card">
          <h2 className="card-title">Incoming Team Invitations ({incomingInvites.length})</h2>
          {incomingInvites.length === 0 ? (
            <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No pending invitations right now.</p>
          ) : (
            <ul className="analysis-stack" style={{ listStyle: "none", padding: 0, marginTop: "0.75rem" }}>
              {incomingInvites.map((inv) => (
                <li key={inv.id} className="project-row-card analysis-stack">
                  <div className="card-header">
                    <div>
                      <strong>{inv.team?.name || "Freelancer Team"}</strong>
                      <p className="card-subtitle">
                        {inv.team?.active_member_count || 1} active member(s) · Expires {new Date(inv.expires_at).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="platform-inline-actions">
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        onClick={async () => {
                          const tok = await getAccessToken();
                          const r = await respondTeamInvitation(inv.id, "ACCEPTED", tok);
                          if (!r.ok) return notify("error", r.error || "Unable to accept.");
                          notify("success", `Joined ${inv.team?.name || "team"}!`);
                          await refreshAll();
                          setActiveTeamId(inv.team_id);
                          setView("teams");
                        }}
                      >
                        <Check size={13} />
                        <span>Accept</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={async () => {
                          const tok = await getAccessToken();
                          const r = await respondTeamInvitation(inv.id, "DECLINED", tok);
                          if (!r.ok) return notify("error", r.error || "Unable to decline.");
                          notify("info", "Invitation declined.");
                          refreshAll();
                        }}
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                  {inv.team?.description && <p className="card-subtitle">{inv.team.description}</p>}
                  {inv.message && <p className="card-subtitle"><strong>Invite note:</strong> {inv.message}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* INCOMING LEADERSHIP TRANSFERS */}
      {view === "transfers" && (
        <section className="card">
          <h2 className="card-title">Leadership Transfer Requests ({incomingTransfers.length})</h2>
          {incomingTransfers.length === 0 ? (
            <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No pending leadership transfers.</p>
          ) : (
            <ul className="analysis-stack" style={{ listStyle: "none", padding: 0, marginTop: "0.75rem" }}>
              {incomingTransfers.map((tr) => (
                <li key={tr.id} className="project-row-card analysis-stack">
                  <div className="card-header">
                    <div>
                      <strong>{tr.team_name || "Freelancer Team"}</strong>
                      <p className="card-subtitle">Accepting makes you the new Team Leader with full management permissions.</p>
                    </div>
                    <div className="platform-inline-actions">
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        onClick={async () => {
                          const tok = await getAccessToken();
                          const r = await respondLeadershipTransfer(tr.id, "ACCEPTED", tok);
                          if (!r.ok) return notify("error", r.error || "Transfer failed.");
                          notify("success", "Leadership transferred atomically!");
                          await refreshAll();
                          setActiveTeamId(tr.team_id);
                          setView("teams");
                        }}
                      >
                        Accept Leadership
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={async () => {
                          const tok = await getAccessToken();
                          const r = await respondLeadershipTransfer(tr.id, "DECLINED", tok);
                          if (!r.ok) return notify("error", r.error || "Decline failed.");
                          notify("info", "Leadership transfer declined. Current leader remains unchanged.");
                          refreshAll();
                        }}
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                  {tr.note && <p className="card-subtitle"><strong>Note:</strong> {tr.note}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* ALL PROJECT OFFERS & CONSENT */}
      {view === "projects" && (
        <section className="card">
          <h2 className="card-title">Team Project Offers &amp; Consent ({myAssignments.length})</h2>
          {myAssignments.length === 0 ? (
            <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No team project offers yet.</p>
          ) : (
            <ul className="analysis-stack" style={{ listStyle: "none", padding: 0, marginTop: "0.75rem" }}>
              {myAssignments.map((a) => {
                const myPart = (a.participants || []).find((p) => p.user_id === user?.id);
                return (
                  <li key={a.id} className="project-row-card analysis-stack">
                    <div className="card-header">
                      <div>
                        <div className="req-section__title-row">
                          <strong>{a.shared_project_title}</strong>
                          <StatusBadge label={a.workflow_status} variant={a.workflow_status === "CONFIRMED" || a.workflow_status === "COMPLETED" ? "confirmed" : "connecting"} className="status-badge--compact" />
                        </div>
                        <p className="card-subtitle">
                          Team: {a.team_name_snapshot} · {a.shared_organization_name || "Client Project"}
                          {a.shared_deadline ? ` · Deadline: ${a.shared_deadline}` : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => {
                          setActiveTeamId(a.team_id);
                          setSelectedAssignmentId(a.id);
                          setView("teams");
                          setWorkspaceTab("projects");
                        }}
                      >
                        Open in Team Workspace →
                      </button>
                    </div>
                    {myPart && myPart.consent_status === "PENDING" && a.workflow_status === "ROSTER_PENDING" && (
                      <div className="project-subblock">
                        <p className="card-subtitle">
                          Your participation as <strong>{myPart.role_label}</strong> requires your explicit consent:
                        </p>
                        <div className="platform-inline-actions" style={{ marginTop: "0.5rem" }}>
                          <button
                            type="button"
                            className="btn btn--primary btn--sm"
                            onClick={async () => {
                              const tok = await getAccessToken();
                              const r = await respondTeamParticipation(a.id, "ACCEPTED", "", tok);
                              if (!r.ok) return notify("error", r.error || "Unable to accept.");
                              notify("success", "Participation accepted.");
                              refreshAll();
                            }}
                          >
                            Accept Participation
                          </button>
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            onClick={async () => {
                              const tok = await getAccessToken();
                              const r = await respondTeamParticipation(a.id, "DECLINED", "", tok);
                              if (!r.ok) return notify("error", r.error || "Unable to decline.");
                              notify("info", "Participation declined. Leader can select a replacement.");
                              refreshAll();
                            }}
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* MY TEAMS & PRIVATE WORKSPACE */}
      {view === "teams" && (
        teams.length === 0 ? (
          <section className="card">
            <div className="collab-empty-box">
              <Users size={22} />
              <p>You are not in any freelancer team yet. Create a collective or accept an incoming invitation to start collaborating together.</p>
              <button type="button" className="btn btn--primary btn--sm" onClick={() => setView("create")}>
                <Plus size={14} />
                <span>Create Your First Team</span>
              </button>
            </div>
          </section>
        ) : (
          <div className="analysis-stack">
            {/* Team Selector */}
            <div className="collab-chip-row">
              {teams.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`collab-chip ${activeTeamId === t.id ? "is-active" : ""}`}
                  onClick={() => setActiveTeamId(t.id)}
                >
                  {t.my_role === "LEADER" && <Crown size={12} />}
                  <span>{t.name}</span>
                  <small>({t.active_member_count})</small>
                </button>
              ))}
            </div>

            {wsLoading || !workspace ? (
              <section className="card"><p className="card-subtitle">Loading private team workspace…</p></section>
            ) : (
              <section className="card analysis-stack">
                <div className="card-header" style={{ flexWrap: "wrap", gap: "0.75rem" }}>
                  <div>
                    <div className="req-section__title-row">
                      {isSafeHttps(workspace.team?.logo_url) && (
                        <img src={workspace.team.logo_url} alt="" style={{ width: 32, height: 32, borderRadius: 8, objectFit: "cover" }} />
                      )}
                      <h2 className="card-title">{workspace.team?.name}</h2>
                      <StatusBadge label={isLeader ? "LEADER" : "MEMBER"} variant={isLeader ? "accent" : "connected"} className="status-badge--compact" />
                      <StatusBadge label={workspace.team?.active_member_count >= 2 ? "ACTIVE GROUP" : "NEEDS 2+ MEMBERS"} variant={workspace.team?.active_member_count >= 2 ? "confirmed" : "connecting"} className="status-badge--compact" />
                    </div>
                    <p className="card-subtitle">{workspace.team?.description || workspace.team?.public_intro || "Freelancer collective workspace."}</p>
                  </div>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => loadWorkspace(activeTeamId)}>
                    <RefreshCw size={13} />
                    <span>Refresh</span>
                  </button>
                </div>

                {/* Inner Workspace Tabs */}
                <div className="collab-chip-row" role="tablist" aria-label="Workspace sections">
                  {[
                    { id: "members", label: `Members & Invites (${workspace.members?.length || 0})` },
                    { id: "chat", label: "Internal Team Chat 🔒" },
                    { id: "projects", label: `Team Projects (${workspace.assignments?.length || 0})` },
                    { id: "settings", label: "Settings & Leadership" },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={workspaceTab === tab.id}
                      className={`collab-chip ${workspaceTab === tab.id ? "is-active" : ""}`}
                      onClick={() => setWorkspaceTab(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* MEMBERS & INVITES */}
                {workspaceTab === "members" && (
                  <div className="analysis-stack">
                    {workspace.team?.active_member_count < 2 && (
                      <div className="notice-box notice-box--info">
                        <Users size={15} />
                        <p>Invite at least 1 more freelancer to accept before this collective becomes visible to clients.</p>
                      </div>
                    )}

                    <ul className="analysis-stack" style={{ listStyle: "none", padding: 0 }}>
                      {(workspace.members || []).map((m) => (
                        <li key={m.id} className="project-row-card">
                          <div className="card-header" style={{ marginBottom: 0, paddingBottom: 0, borderBottom: "none" }}>
                            <div>
                              <div className="req-section__title-row">
                                <strong>{m.display_name}</strong>
                                <StatusBadge label={m.role} variant={m.role === "LEADER" ? "accent" : "neutral"} className="status-badge--compact" />
                                <StatusBadge label={m.availability_status} variant="connected" className="status-badge--compact" />
                              </div>
                              <p className="card-subtitle">
                                {m.specialization_summary || m.headline || "Freelancer"} · {m.years_experience} yr(s) exp
                              </p>
                              {Array.isArray(m.skills) && m.skills.length > 0 && (
                                <div className="badge-row" style={{ marginTop: "0.35rem" }}>
                                  {m.skills.slice(0, 8).map((s) => <span key={s} className="skill-chip">{s}</span>)}
                                </div>
                              )}
                            </div>
                            {isLeader && m.role !== "LEADER" && (
                              confirmRemoveId === m.user_id ? (
                                <div className="platform-inline-actions">
                                  <button
                                    type="button"
                                    className="btn btn--secondary btn--sm"
                                    onClick={async () => {
                                      const tok = await getAccessToken();
                                      const r = await removeTeamMember(activeTeamId, m.user_id, "Removed by leader", tok);
                                      if (!r.ok) return notify("error", r.error || "Cannot remove member.");
                                      notify("success", `${m.display_name} removed.`);
                                      setConfirmRemoveId("");
                                      loadWorkspace(activeTeamId);
                                      refreshAll();
                                    }}
                                  >
                                    Confirm Remove
                                  </button>
                                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmRemoveId("")}>Cancel</button>
                                </div>
                              ) : (
                                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmRemoveId(m.user_id)}>
                                  Remove
                                </button>
                              )
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>

                    {!isLeader && (
                      <div>
                        {confirmLeave ? (
                          <div className="platform-inline-actions">
                            <button
                              type="button"
                              className="btn btn--secondary btn--sm"
                              onClick={async () => {
                                const tok = await getAccessToken();
                                const r = await leaveTeam(activeTeamId, tok);
                                if (!r.ok) return notify("error", r.error || "Unable to leave team.");
                                notify("success", "You left the team.");
                                setConfirmLeave(false);
                                refreshAll();
                              }}
                            >
                              Confirm Leave Team
                            </button>
                            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmLeave(false)}>Cancel</button>
                          </div>
                        ) : (
                          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmLeave(true)}>
                            <LogOut size={13} />
                            <span>Leave Team</span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* Leader: Search & Invite Registered Freelancers */}
                    {isLeader && (
                      <div className="project-subblock analysis-stack">
                        <h3 className="card-title" style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                          <UserPlus size={15} />
                          <span>Invite Freelancers (No private emails exposed)</span>
                        </h3>
                        <form onSubmit={handleSearchInvite} className="collab-toolbar">
                          <div className="collab-search">
                            <Search size={14} />
                            <input placeholder="Name or specialization…" value={inviteSearch} onChange={(e) => setInviteSearch(e.target.value)} />
                          </div>
                          <input className="text-input" style={{ maxWidth: 180 }} placeholder="Filter skill…" value={inviteSkill} onChange={(e) => setInviteSkill(e.target.value)} />
                          <input className="text-input" style={{ maxWidth: 220 }} placeholder="Optional invite note…" value={inviteMsg} onChange={(e) => setInviteMsg(e.target.value)} />
                          <button type="submit" className="btn btn--secondary btn--sm" disabled={searchingInvite}>
                            {searchingInvite ? "Searching…" : "Search"}
                          </button>
                        </form>
                        {invitable.length > 0 && (
                          <ul className="analysis-stack" style={{ listStyle: "none", padding: 0 }}>
                            {invitable.map((f) => (
                              <li key={f.user_id} className="brief-item-row">
                                <div>
                                  <strong>{f.display_name}</strong>
                                  <p className="card-subtitle">
                                    {f.specialization || f.headline || "Freelancer"} · {f.years_experience} yr(s) · {(f.skills || []).slice(0, 5).join(", ")}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  className="btn btn--primary btn--sm"
                                  disabled={f.already_invited}
                                  onClick={async () => {
                                    const tok = await getAccessToken();
                                    const r = await inviteFreelancerToTeam(activeTeamId, f.user_id, inviteMsg, tok);
                                    if (!r.ok) return notify("error", r.error || "Invite failed.");
                                    notify("success", `Invitation sent to ${f.display_name}.`);
                                    setInvitable((prev) => prev.map((x) => (x.user_id === f.user_id ? { ...x, already_invited: true } : x)));
                                    loadWorkspace(activeTeamId);
                                  }}
                                >
                                  {f.already_invited ? "Pending" : "Invite to Team"}
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}

                        {(workspace.pending_invitations || []).length > 0 && (
                          <div className="analysis-stack" style={{ marginTop: "0.5rem" }}>
                            <strong className="card-subtitle">Pending Invitations ({workspace.pending_invitations.length})</strong>
                            {workspace.pending_invitations.map((pi) => (
                              <div key={pi.id} className="brief-item-row">
                                <span className="card-subtitle">Invited user ID ending …{String(pi.invited_user_id).slice(-6)} · Sent {new Date(pi.created_at).toLocaleDateString()}</span>
                                <button
                                  type="button"
                                  className="btn btn--ghost btn--sm"
                                  onClick={async () => {
                                    const tok = await getAccessToken();
                                    const r = await cancelTeamInvitation(activeTeamId, pi.id, tok);
                                    if (!r.ok) return notify("error", r.error || "Unable to cancel.");
                                    notify("info", "Invitation cancelled.");
                                    loadWorkspace(activeTeamId);
                                  }}
                                >
                                  Cancel
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Audit History */}
                    {(workspace.audit_logs || []).length > 0 && (
                      <div className="project-subblock analysis-stack">
                        <strong>Team Activity &amp; Audit History</strong>
                        <ul className="plain-list">
                          {workspace.audit_logs.slice(0, 10).map((log) => (
                            <li key={log.id} className="card-subtitle">
                              {new Date(log.created_at).toLocaleString()} — {log.summary}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* STRICTLY PRIVATE INTERNAL TEAM CHAT */}
                {workspaceTab === "chat" && (
                  <div className="analysis-stack">
                    <div className="notice-box notice-box--info">
                      <Lock size={15} />
                      <p>
                        <strong>Strictly Private Internal Channel:</strong> Only active members of {workspace.team?.name} can read messages or download files here. Clients can NEVER access this chat via UI, API, storage, search, Realtime, or AI summaries.
                      </p>
                    </div>

                    <div className="collab-toolbar">
                      <select
                        className="select-input"
                        style={{ maxWidth: 280 }}
                        value={chatAssignmentFilter}
                        onChange={(e) => setChatAssignmentFilter(e.target.value)}
                      >
                        <option value="">General Team Room</option>
                        {(workspace.assignments || []).map((a) => (
                          <option key={a.id} value={a.id}>Project: {a.shared_project_title}</option>
                        ))}
                      </select>
                      <button type="button" className="btn btn--ghost btn--sm" onClick={loadInternalChat}>
                        <RefreshCw size={13} />
                        <span>Sync</span>
                      </button>
                    </div>

                    <div className="project-subblock analysis-stack" style={{ maxHeight: 360, overflowY: "auto" }}>
                      {internalMessages.length === 0 ? (
                        <p className="card-subtitle">No internal team messages yet. Start coordinating privately!</p>
                      ) : (
                        internalMessages.map((msg) => {
                          const mine = msg.sender_user_id === user?.id;
                          const seenCount = Array.isArray(msg.read_by) ? msg.read_by.length : 1;
                          return (
                            <div key={msg.id} className="report-panel" style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "85%" }}>
                              <div className="req-section__title-row">
                                <strong>{mine ? "You" : msg.sender_name}</strong>
                                <span className="card-subtitle">{new Date(msg.created_at).toLocaleTimeString()} · Seen by {seenCount}</span>
                              </div>
                              <p className="card-subtitle" style={{ color: "#f3f4f6", marginTop: "0.2rem", whiteSpace: "pre-wrap" }}>{msg.body}</p>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <form
                      className="collab-toolbar"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!chatDraft.trim() || chatSending) return;
                        setChatSending(true);
                        try {
                          const tok = await getAccessToken();
                          const r = await sendInternalTeamMessage(
                            activeTeamId,
                            { body: chatDraft.trim(), assignment_id: chatAssignmentFilter || null },
                            tok
                          );
                          if (!r.ok) return notify("error", r.error || "Send failed.");
                          setChatDraft("");
                          if (r.data?.message) {
                            setInternalMessages((prev) =>
                              prev.some((x) => x.id === r.data.message.id) ? prev : [...prev, r.data.message]
                            );
                          }
                        } finally {
                          setChatSending(false);
                        }
                      }}
                    >
                      <input
                        className="text-input"
                        style={{ flex: 1, minWidth: 220 }}
                        placeholder="Write a private message to your team…"
                        value={chatDraft}
                        onChange={(e) => setChatDraft(e.target.value)}
                      />
                      <button type="submit" className="btn btn--primary btn--sm" disabled={chatSending || !chatDraft.trim()}>
                        <Send size={13} />
                        <span>Send</span>
                      </button>
                      <label className="btn btn--secondary btn--sm" style={{ cursor: uploadingFile ? "wait" : "pointer" }}>
                        <Paperclip size={13} />
                        <span>{uploadingFile ? "Uploading…" : "Share File"}</span>
                        <input
                          type="file"
                          hidden
                          disabled={uploadingFile}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            if (!file) return;
                            setUploadingFile(true);
                            try {
                              const tok = await getAccessToken();
                              const r = await uploadInternalTeamAttachment(activeTeamId, file, chatAssignmentFilter || null, tok);
                              if (!r.ok) return notify("error", r.error || "Upload failed.");
                              notify("success", `Shared privately: ${file.name}`);
                              loadInternalChat();
                            } finally {
                              setUploadingFile(false);
                            }
                          }}
                        />
                      </label>
                    </form>

                    <div className="project-subblock analysis-stack">
                      <strong>Private Team Files ({internalFiles.length})</strong>
                      {internalFiles.length === 0 ? (
                        <p className="card-subtitle">No internal files shared yet.</p>
                      ) : (
                        internalFiles.map((att) => (
                          <div key={att.id} className="brief-item-row">
                            <span className="card-subtitle">{att.original_filename} ({Math.max(1, Math.round(att.size_bytes / 1024))} KB)</span>
                            <button
                              type="button"
                              className="btn btn--ghost btn--sm"
                              onClick={async () => {
                                const tok = await getAccessToken();
                                const r = await getInternalAttachmentDownloadUrl(att.id, tok);
                                if (r.ok && r.data?.url) window.open(r.data.url, "_blank", "noopener,noreferrer");
                                else notify("error", r.error || "Unable to download.");
                              }}
                            >
                              <Download size={13} />
                              <span>Download</span>
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* TEAM PROJECTS, CONSENT, INTERNAL TASKS, SEPARATE CLIENT THREAD & DELIVERABLES */}
                {workspaceTab === "projects" && (
                  <div className="analysis-stack">
                    {(workspace.assignments || []).length === 0 ? (
                      <p className="tbc-line">No client project offers for this team yet.</p>
                    ) : (
                      <>
                        <div className="collab-chip-row">
                          {(workspace.assignments || []).map((a) => (
                            <button
                              key={a.id}
                              type="button"
                              className={`collab-chip ${selectedAssignmentId === a.id ? "is-active" : ""}`}
                              onClick={() => setSelectedAssignmentId(a.id)}
                            >
                              {a.shared_project_title} ({a.workflow_status})
                            </button>
                          ))}
                        </div>

                        {currentAssign && (
                          <div className="analysis-stack">
                            <div className="project-subblock analysis-stack">
                              <div className="req-section__title-row">
                                <strong>{currentAssign.shared_project_title}</strong>
                                <StatusBadge label={currentAssign.workflow_status} variant="accent" className="status-badge--compact" />
                              </div>
                              <p className="card-subtitle">{currentAssign.shared_project_summary}</p>
                              {currentAssign.client_offer_note && (
                                <p className="card-subtitle"><strong>Client offer note:</strong> {currentAssign.client_offer_note}</p>
                              )}

                              {/* Roster Selection (OFFERED / ROSTER_PENDING) */}
                              {isLeader && ["OFFERED", "ROSTER_PENDING"].includes(currentAssign.workflow_status) && (
                                <div className="report-panel analysis-stack">
                                  <strong>Select Participating Members (each must independently consent)</strong>
                                  {otherMembers.length === 0 ? (
                                    <p className="card-subtitle">Invite at least 1 more active member to propose a team roster.</p>
                                  ) : (
                                    otherMembers.map((m) => {
                                      const existing = (currentAssign.participants || []).find((p) => p.user_id === m.user_id);
                                      return (
                                        <div key={m.user_id} className="brief-item-row" style={{ flexWrap: "wrap", gap: "0.5rem" }}>
                                          <label style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
                                            <input
                                              type="checkbox"
                                              checked={Boolean(rosterSelection[m.user_id])}
                                              onChange={(e) => setRosterSelection((p) => ({ ...p, [m.user_id]: e.target.checked }))}
                                            />
                                            <span>{m.display_name} ({m.specialization_summary || "Member"})</span>
                                          </label>
                                          {existing && <StatusBadge label={existing.consent_status} variant={existing.consent_status === "ACCEPTED" ? "confirmed" : "connecting"} className="status-badge--compact" />}
                                          <input
                                            className="text-input"
                                            style={{ maxWidth: 200 }}
                                            placeholder="Role label (e.g. Backend)"
                                            value={rosterRoles[m.user_id] || existing?.role_label || ""}
                                            onChange={(e) => setRosterRoles((p) => ({ ...p, [m.user_id]: e.target.value }))}
                                          />
                                        </div>
                                      );
                                    })
                                  )}
                                  <input className="text-input" placeholder="Optional leader note…" value={rosterNote} onChange={(e) => setRosterNote(e.target.value)} />
                                  <div className="platform-inline-actions" style={{ flexWrap: "wrap" }}>
                                    <button
                                      type="button"
                                      className="btn btn--primary btn--sm"
                                      onClick={async () => {
                                        const ids = Object.entries(rosterSelection).filter(([, v]) => v).map(([k]) => k);
                                        const tok = await getAccessToken();
                                        const r = await proposeTeamRoster(currentAssign.id, { decision: "PROPOSE", member_ids: ids, role_labels: rosterRoles, note: rosterNote }, tok);
                                        if (!r.ok) return notify("error", r.error || "Unable to propose roster.");
                                        notify("success", "Consent requests sent to selected members.");
                                        await refreshAll();
                                        loadWorkspace(activeTeamId);
                                      }}
                                    >
                                      Send Roster Consent Requests
                                    </button>
                                    {currentAssign.workflow_status === "ROSTER_PENDING" && (
                                      <button
                                        type="button"
                                        className="btn btn--secondary btn--sm"
                                        onClick={async () => {
                                          const tok = await getAccessToken();
                                          const r = await confirmTeamRoster(currentAssign.id, tok);
                                          if (!r.ok) return notify("error", r.error || "Need at least 2 confirmed participants.");
                                          notify("success", "Team roster confirmed and client notified!");
                                          await refreshAll();
                                          loadWorkspace(activeTeamId);
                                        }}
                                      >
                                        Confirm Final Roster
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="btn btn--ghost btn--sm"
                                      onClick={async () => {
                                        const tok = await getAccessToken();
                                        const r = await proposeTeamRoster(currentAssign.id, { decision: "DECLINE", member_ids: [], note: rosterNote }, tok);
                                        if (!r.ok) return notify("error", r.error || "Unable to decline.");
                                        notify("info", "Project offer declined.");
                                        await refreshAll();
                                        loadWorkspace(activeTeamId);
                                      }}
                                    >
                                      Decline Offer
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* Internal Team Task Board */}
                            <div className="project-subblock analysis-stack">
                              <strong>Internal Team Tasks ({tasks.length}) — Private to Team</strong>
                              {isLeader && (
                                <form
                                  className="brief-form-grid"
                                  onSubmit={async (e) => {
                                    e.preventDefault();
                                    const tok = await getAccessToken();
                                    const r = await createTeamTask(currentAssign.id, {
                                      title: taskForm.title.trim(),
                                      description: taskForm.description.trim(),
                                      assigned_to_user_id: taskForm.assigned_to_user_id || null,
                                      priority: taskForm.priority,
                                      due_date: taskForm.due_date || null,
                                    }, tok);
                                    if (!r.ok) return notify("error", r.error || "Task creation failed.");
                                    setTaskForm({ title: "", description: "", assigned_to_user_id: "", priority: "MEDIUM", due_date: "" });
                                    loadAssignmentDetails();
                                  }}
                                >
                                  <input className="text-input" required placeholder="Task title…" value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} />
                                  <select className="select-input" value={taskForm.assigned_to_user_id} onChange={(e) => setTaskForm({ ...taskForm, assigned_to_user_id: e.target.value })}>
                                    <option value="">Assign to member…</option>
                                    {(workspace.members || []).map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name}</option>)}
                                  </select>
                                  <select className="select-input" value={taskForm.priority} onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}>
                                    <option value="HIGH">High</option>
                                    <option value="MEDIUM">Medium</option>
                                    <option value="LOW">Low</option>
                                  </select>
                                  <input type="date" className="text-input" value={taskForm.due_date} onChange={(e) => setTaskForm({ ...taskForm, due_date: e.target.value })} />
                                  <button type="submit" className="btn btn--primary btn--sm">Assign Task</button>
                                </form>
                              )}
                              {tasks.length === 0 ? (
                                <p className="card-subtitle">No internal tasks yet.</p>
                              ) : (
                                tasks.map((t) => {
                                  const isMine = t.assigned_to_user_id === user?.id;
                                  return (
                                    <div key={t.id} className="report-panel analysis-stack">
                                      <div className="req-section__title-row">
                                        <strong>{t.title}</strong>
                                        <StatusBadge label={t.priority} variant="neutral" className="status-badge--compact" />
                                        <StatusBadge label={t.status} variant={t.status === "APPROVED" ? "confirmed" : "connecting"} className="status-badge--compact" />
                                      </div>
                                      <div className="platform-inline-actions" style={{ flexWrap: "wrap" }}>
                                        {(isMine || isLeader) && (
                                          <select
                                            className="select-input"
                                            style={{ maxWidth: 200 }}
                                            value={t.status}
                                            onChange={async (e) => {
                                              const tok = await getAccessToken();
                                              await updateTeamTask(t.id, { status: e.target.value }, tok);
                                              loadAssignmentDetails();
                                            }}
                                          >
                                            {["TODO", "IN_PROGRESS", "SUBMITTED_TO_LEADER", ...(isLeader ? ["CHANGES_REQUESTED", "APPROVED"] : [])].map((st) => (
                                              <option key={st} value={st}>{st}</option>
                                            ))}
                                          </select>
                                        )}
                                        {isMine && (
                                          <input
                                            className="text-input"
                                            style={{ maxWidth: 240 }}
                                            placeholder="Submission note…"
                                            value={taskSubDrafts[t.id] ?? t.submission_note ?? ""}
                                            onChange={(e) => setTaskSubDrafts((p) => ({ ...p, [t.id]: e.target.value }))}
                                          />
                                        )}
                                        {isMine && (
                                          <button
                                            type="button"
                                            className="btn btn--secondary btn--sm"
                                            onClick={async () => {
                                              const tok = await getAccessToken();
                                              await updateTeamTask(t.id, { submission_note: taskSubDrafts[t.id] || "", status: "SUBMITTED_TO_LEADER" }, tok);
                                              notify("success", "Submitted to Team Leader.");
                                              loadAssignmentDetails();
                                            }}
                                          >
                                            Submit to Leader
                                          </button>
                                        )}
                                        {isLeader && (
                                          <button
                                            type="button"
                                            className="btn btn--ghost btn--sm"
                                            onClick={async () => {
                                              const tok = await getAccessToken();
                                              await deleteTeamTask(t.id, tok);
                                              loadAssignmentDetails();
                                            }}
                                          >
                                            <Trash2 size={13} />
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })
                              )}
                            </div>

                            {/* SEPARATE Client <-> Leader Channel + Team-Approved Deliverables */}
                            {isLeader && (
                              <>
                                <div className="project-subblock analysis-stack">
                                  <strong style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                                    <MessageSquare size={14} />
                                    <span>Client ↔ Team Leader Direct Channel (Separate from Internal Chat)</span>
                                  </strong>
                                  {clientMessages.length === 0 ? (
                                    <p className="card-subtitle">No client messages yet.</p>
                                  ) : (
                                    clientMessages.map((cm) => (
                                      <div key={cm.id} className="report-panel">
                                        <span className="card-subtitle"><strong>{cm.sender_role === "client" ? "Client" : "You (Team Leader)"}</strong> · {new Date(cm.created_at).toLocaleString()}</span>
                                        <p className="card-subtitle" style={{ color: "#f3f4f6", marginTop: "0.2rem" }}>{cm.body}</p>
                                      </div>
                                    ))
                                  )}
                                  <form
                                    className="collab-toolbar"
                                    onSubmit={async (e) => {
                                      e.preventDefault();
                                      if (!clientMsgDraft.trim()) return;
                                      const tok = await getAccessToken();
                                      const r = await sendTeamClientMessage(currentAssign.id, clientMsgDraft.trim(), tok);
                                      if (!r.ok) return notify("error", r.error || "Send failed.");
                                      setClientMsgDraft("");
                                      loadAssignmentDetails();
                                    }}
                                  >
                                    <input className="text-input" style={{ flex: 1 }} placeholder="Send an update to the client (never copies internal chat)…" value={clientMsgDraft} onChange={(e) => setClientMsgDraft(e.target.value)} />
                                    <button type="submit" className="btn btn--primary btn--sm">Send to Client</button>
                                  </form>
                                </div>

                                <div className="project-subblock analysis-stack">
                                  <strong>Submit Team-Approved Deliverable to Client ({deliverables.length})</strong>
                                  <form
                                    className="brief-form-grid"
                                    onSubmit={async (e) => {
                                      e.preventDefault();
                                      const tok = await getAccessToken();
                                      const r = await submitTeamDeliverable(currentAssign.id, {
                                        title: delivForm.title.trim(),
                                        summary: delivForm.summary.trim(),
                                        delivery_url: delivForm.delivery_url.trim() || null,
                                      }, tok);
                                      if (!r.ok) return notify("error", r.error || "Submit failed.");
                                      setDelivForm({ title: "", summary: "", delivery_url: "" });
                                      notify("success", "Team-approved deliverable sent to client.");
                                      loadAssignmentDetails();
                                    }}
                                  >
                                    <input className="text-input" required placeholder="Deliverable title…" value={delivForm.title} onChange={(e) => setDelivForm({ ...delivForm, title: e.target.value })} />
                                    <input className="text-input" type="url" placeholder="HTTPS preview/repo link (optional)" value={delivForm.delivery_url} onChange={(e) => setDelivForm({ ...delivForm, delivery_url: e.target.value })} />
                                    <textarea className="text-area brief-span-full" rows={2} placeholder="Consolidated summary of team work…" value={delivForm.summary} onChange={(e) => setDelivForm({ ...delivForm, summary: e.target.value })} />
                                    <button type="submit" className="btn btn--primary btn--sm">Submit to Client</button>
                                  </form>
                                  {deliverables.map((d) => (
                                    <div key={d.id} className="brief-item-row">
                                      <div>
                                        <strong>{d.title}</strong>
                                        <p className="card-subtitle">{d.summary}{d.client_feedback ? ` · Client feedback: ${d.client_feedback}` : ""}</p>
                                      </div>
                                      <StatusBadge label={d.status} variant={d.status === "APPROVED" ? "confirmed" : "connecting"} className="status-badge--compact" />
                                    </div>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* SETTINGS, LEADERSHIP TRANSFER & SAFE ARCHIVE/DELETE */}
                {workspaceTab === "settings" && (
                  <div className="analysis-stack">
                    {!isLeader ? (
                      <p className="tbc-line">Only the current Team Leader can edit team settings, transfer leadership, or archive/delete this team.</p>
                    ) : (
                      <>
                        {settingsForm && (
                          <form
                            className="brief-form-grid project-subblock"
                            onSubmit={async (e) => {
                              e.preventDefault();
                              const tok = await getAccessToken();
                              const r = await updateTeam(activeTeamId, {
                                ...settingsForm,
                                logo_url: settingsForm.logo_url.trim() || null,
                              }, tok);
                              if (!r.ok) return notify("error", r.error || "Update failed.");
                              notify("success", "Team settings updated.");
                              loadWorkspace(activeTeamId);
                              refreshAll();
                            }}
                          >
                            <div className="form-group">
                              <label className="form-label">Team Name</label>
                              <input className="text-input" required value={settingsForm.name} onChange={(e) => setSettingsForm({ ...settingsForm, name: e.target.value })} />
                            </div>
                            <div className="form-group">
                              <label className="form-label">Availability</label>
                              <select className="select-input" value={settingsForm.availability_status} onChange={(e) => setSettingsForm({ ...settingsForm, availability_status: e.target.value })}>
                                <option value="AVAILABLE">Available</option>
                                <option value="LIMITED">Limited</option>
                                <option value="UNAVAILABLE">Unavailable</option>
                              </select>
                            </div>
                            <div className="form-group brief-span-full">
                              <label className="form-label">Description</label>
                              <textarea className="text-area" rows={2} value={settingsForm.description} onChange={(e) => setSettingsForm({ ...settingsForm, description: e.target.value })} />
                            </div>
                            <div className="form-group brief-span-full">
                              <label style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
                                <input type="checkbox" checked={settingsForm.is_public} onChange={(e) => setSettingsForm({ ...settingsForm, is_public: e.target.checked })} />
                                <span>Publicly visible to clients (requires 2+ active members)</span>
                              </label>
                            </div>
                            <div className="brief-span-full">
                              <button type="submit" className="btn btn--primary btn--sm">Save Team Settings</button>
                            </div>
                          </form>
                        )}

                        <div className="project-subblock analysis-stack">
                          <h3 className="card-title"><Crown size={15} style={{ display: "inline", verticalAlign: "-2px", marginRight: "0.35rem" }} />Transfer Team Leadership</h3>
                          <p className="card-subtitle">Leadership changes atomically only after the selected active member accepts.</p>
                          {(workspace.pending_transfers || []).length > 0 ? (
                            workspace.pending_transfers.map((pt) => (
                              <div key={pt.id} className="brief-item-row">
                                <span className="card-subtitle">Pending transfer request created {new Date(pt.created_at).toLocaleString()}</span>
                                <button
                                  type="button"
                                  className="btn btn--ghost btn--sm"
                                  onClick={async () => {
                                    const tok = await getAccessToken();
                                    const r = await cancelLeadershipTransfer(activeTeamId, pt.id, tok);
                                    if (!r.ok) return notify("error", r.error || "Cancel failed.");
                                    notify("info", "Transfer request cancelled.");
                                    loadWorkspace(activeTeamId);
                                  }}
                                >
                                  Cancel Request
                                </button>
                              </div>
                            ))
                          ) : otherMembers.length === 0 ? (
                            <p className="card-subtitle">Invite at least one other member to enable leadership transfer.</p>
                          ) : (
                            <div className="collab-toolbar">
                              <select className="select-input" style={{ maxWidth: 260 }} value={transferToUserId} onChange={(e) => setTransferToUserId(e.target.value)}>
                                <option value="">Select active member…</option>
                                {otherMembers.map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name}</option>)}
                              </select>
                              <input className="text-input" style={{ maxWidth: 260 }} placeholder="Optional note…" value={transferNote} onChange={(e) => setTransferNote(e.target.value)} />
                              <button
                                type="button"
                                className="btn btn--secondary btn--sm"
                                disabled={!transferToUserId}
                                onClick={async () => {
                                  const tok = await getAccessToken();
                                  const r = await requestLeadershipTransfer(activeTeamId, transferToUserId, transferNote, tok);
                                  if (!r.ok) return notify("error", r.error || "Transfer request failed.");
                                  notify("success", "Leadership transfer request sent.");
                                  setTransferToUserId("");
                                  setTransferNote("");
                                  loadWorkspace(activeTeamId);
                                }}
                              >
                                Request Transfer
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="project-subblock analysis-stack">
                          <h3 className="card-title"><ShieldAlert size={15} style={{ display: "inline", verticalAlign: "-2px", marginRight: "0.35rem" }} />Archive or Delete Team</h3>
                          <p className="card-subtitle">
                            Blocked automatically if active client projects exist. Historical project records are always preserved.
                          </p>
                          {confirmArchiveAction ? (
                            <div className="platform-inline-actions">
                              <button
                                type="button"
                                className="btn btn--secondary btn--sm"
                                onClick={async () => {
                                  const tok = await getAccessToken();
                                  const r = await archiveOrDeleteTeam(activeTeamId, confirmArchiveAction, tok);
                                  if (!r.ok) return notify("error", r.error || "Action blocked.");
                                  notify("success", `Team ${confirmArchiveAction === "DELETE" ? "soft-deleted" : "archived"} safely.`);
                                  setConfirmArchiveAction("");
                                  refreshAll();
                                }}
                              >
                                Confirm {confirmArchiveAction === "DELETE" ? "Soft Delete" : "Archive"}
                              </button>
                              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmArchiveAction("")}>
                                <X size={13} /> Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="platform-inline-actions">
                              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setConfirmArchiveAction("ARCHIVE")}>
                                <Archive size={13} />
                                <span>Archive Team</span>
                              </button>
                              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmArchiveAction("DELETE")}>
                                <Trash2 size={13} />
                                <span>Delete Team</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </section>
            )}
          </div>
        )
      )}

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
