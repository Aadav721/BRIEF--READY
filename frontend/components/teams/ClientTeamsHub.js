"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Lock, MessageSquare, Search, Send, Users } from "lucide-react";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import { listClientProjects } from "@/lib/api";
import {
  listClientTeamAssignments,
  listPublicTeams,
  listTeamClientMessages,
  listTeamDeliverables,
  offerProjectToTeam,
  reviewTeamDeliverable,
  sendTeamClientMessage,
} from "@/lib/teamsApi";

export default function ClientTeamsHub() {
  const { getAccessToken } = useAuth();
  const [tab, setTab] = useState("discover"); // discover | compare | assignments
  const [teams, setTeams] = useState([]);
  const [projects, setProjects] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [compareIds, setCompareIds] = useState([]);
  const [filters, setFilters] = useState({ q: "", skill: "", category: "" });
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  // Offer drawer
  const [offerTeam, setOfferTeam] = useState(null);
  const [offerProjectId, setOfferProjectId] = useState("");
  const [offerNote, setOfferNote] = useState("");
  const [offering, setOffering] = useState(false);

  // Active assignment channel & deliverables
  const [activeAssignId, setActiveAssignId] = useState("");
  const [messages, setMessages] = useState([]);
  const [deliverables, setDeliverables] = useState([]);
  const [msgDraft, setMsgDraft] = useState("");
  const [feedbackDrafts, setFeedbackDrafts] = useState({});

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const token = await getAccessToken();
    if (!token) {
      setLoading(false);
      return;
    }
    const [tRes, pRes, aRes] = await Promise.all([
      listPublicTeams(filters, token),
      listClientProjects(token),
      listClientTeamAssignments(token),
    ]);
    if (tRes.ok) setTeams(tRes.data?.teams || []);
    if (pRes.ok) {
      const plist = pRes.data?.projects || [];
      setProjects(plist);
      setOfferProjectId((prev) => prev || plist[0]?.id || "");
    }
    if (aRes.ok) {
      const alist = aRes.data?.assignments || [];
      setAssignments(alist);
      setActiveAssignId((prev) => (prev && alist.some((x) => x.id === prev) ? prev : alist[0]?.id || ""));
    }
    setLoading(false);
  }, [filters, getAccessToken]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const loadAssignThread = useCallback(async () => {
    if (!activeAssignId) return;
    const tok = await getAccessToken();
    if (!tok) return;
    const [mRes, dRes] = await Promise.all([
      listTeamClientMessages(activeAssignId, tok),
      listTeamDeliverables(activeAssignId, tok),
    ]);
    if (mRes.ok) setMessages(mRes.data?.messages || []);
    if (dRes.ok) setDeliverables(dRes.data?.deliverables || []);
  }, [activeAssignId, getAccessToken]);

  useEffect(() => {
    if (tab === "assignments" && activeAssignId) {
      loadAssignThread();
    }
  }, [tab, activeAssignId, loadAssignThread]);

  const toggleCompare = (id) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 3 ? prev : [...prev, id]
    );
  };

  const compared = teams.filter((t) => compareIds.includes(t.id));
  const activeAssign = assignments.find((a) => a.id === activeAssignId) || null;

  return (
    <div className="analysis-stack">
      {/* Choice Switch: Individual Freelancer vs Freelancer Team */}
      <div className="ws-mode-tabs" role="tablist" aria-label="Hiring mode">
        <Link href="/freelancers" className="ws-mode-tab" role="tab" aria-selected="false">
          Find an Individual Freelancer
        </Link>
        <span className="ws-mode-tab is-active" role="tab" aria-selected="true">
          Find a Freelancer Team
        </span>
      </div>

      {/* Sub Tabs */}
      <div className="collab-chip-row" role="tablist" aria-label="Team discovery sections">
        <button type="button" role="tab" aria-selected={tab === "discover"} className={`collab-chip ${tab === "discover" ? "is-active" : ""}`} onClick={() => setTab("discover")}>
          Discover Teams ({teams.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === "compare"} className={`collab-chip ${tab === "compare" ? "is-active" : ""}`} onClick={() => setTab("compare")}>
          Compare Teams ({compareIds.length}/3)
        </button>
        <button type="button" role="tab" aria-selected={tab === "assignments"} className={`collab-chip ${tab === "assignments" ? "is-active" : ""}`} onClick={() => setTab("assignments")}>
          Team Offers &amp; Projects ({assignments.length})
        </button>
      </div>

      <p className="card-subtitle">
        Teams are independent freelancer collectives (minimum 2 accepted members). Skills marked self-declared are entered by members; verified credential counts reflect audited public badges only.
      </p>

      {/* DISCOVER TEAMS */}
      {tab === "discover" && (
        <>
          <section className="card">
            <div className="collab-toolbar">
              <div className="collab-search">
                <Search size={14} />
                <input placeholder="Search team name, skills…" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
              </div>
              <input className="text-input" style={{ maxWidth: 190 }} placeholder="Filter skill…" value={filters.skill} onChange={(e) => setFilters({ ...filters, skill: e.target.value })} />
              <input className="text-input" style={{ maxWidth: 200 }} placeholder="Filter category…" value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })} />
            </div>
          </section>

          {offerTeam && (
            <section className="card analysis-stack" role="dialog" aria-label={`Invite ${offerTeam.name}`}>
              <div className="card-header">
                <h2 className="card-title">Invite Team: {offerTeam.name}</h2>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOfferTeam(null)}>Close</button>
              </div>
              {projects.length === 0 ? (
                <p className="card-subtitle">Create a project first in <Link href="/create" className="inline-link">New Project</Link> to send a team offer.</p>
              ) : (
                <div className="brief-form-grid">
                  <div className="form-group">
                    <label className="form-label">Select Project</label>
                    <select className="select-input" value={offerProjectId} onChange={(e) => setOfferProjectId(e.target.value)}>
                      {projects.map((p) => <option key={p.id} value={p.id}>{p.title} ({p.status})</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Offer Note (optional)</label>
                    <input className="text-input" maxLength={1000} value={offerNote} onChange={(e) => setOfferNote(e.target.value)} placeholder="Share timeline expectations or priorities…" />
                  </div>
                  <div className="brief-span-full">
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      disabled={offering || !offerProjectId}
                      onClick={async () => {
                        setOffering(true);
                        try {
                          const tok = await getAccessToken();
                          const r = await offerProjectToTeam(offerProjectId, offerTeam.id, offerNote, tok);
                          if (!r.ok) return notify("error", r.error || "Unable to send offer.");
                          notify("success", `Project offer sent to ${offerTeam.name}! Their leader will confirm participating members.`);
                          setOfferTeam(null);
                          setOfferNote("");
                          setTab("assignments");
                          loadAll();
                        } finally {
                          setOffering(false);
                        }
                      }}
                    >
                      {offering ? "Sending…" : "Send Project Offer to Team"}
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {loading ? (
            <section className="card"><p className="card-subtitle">Loading active freelancer teams…</p></section>
          ) : teams.length === 0 ? (
            <section className="card">
              <div className="collab-empty-box">
                <Users size={22} />
                <p>No active public freelancer teams match your filters yet. Teams appear automatically once at least 2 freelancers accept invitations.</p>
                <Link href="/freelancers" className="btn btn--secondary btn--sm">Browse Individual Freelancers →</Link>
              </div>
            </section>
          ) : (
            <div className="analysis-stack">
              {teams.map((t) => {
                const isCompared = compareIds.includes(t.id);
                return (
                  <article key={t.id} className="card analysis-stack">
                    <div className="card-header" style={{ flexWrap: "wrap", gap: "0.75rem" }}>
                      <div>
                        <div className="req-section__title-row">
                          <h3 className="card-title">{t.name}</h3>
                          <StatusBadge label={`${t.active_member_count} Members`} variant="confirmed" className="status-badge--compact" />
                          <StatusBadge label={t.availability_status} variant="connected" className="status-badge--compact" />
                        </div>
                        <p className="card-subtitle" style={{ marginTop: "0.2rem" }}>
                          {t.public_intro || t.description || "Collaborative freelancer collective."}
                        </p>
                      </div>
                      <div className="platform-inline-actions">
                        <button type="button" className="btn btn--secondary btn--sm" onClick={() => toggleCompare(t.id)}>
                          {isCompared ? <><Check size={13} /> Selected</> : "Compare"}
                        </button>
                        <button type="button" className="btn btn--primary btn--sm" onClick={() => setOfferTeam(t)}>
                          Invite Team to Project
                        </button>
                      </div>
                    </div>

                    {Array.isArray(t.skills) && t.skills.length > 0 && (
                      <div className="badge-row">
                        {t.skills.map((s) => <span key={s} className="skill-chip">{s}</span>)}
                      </div>
                    )}

                    {/* Public Member Skill Table (Zero private emails or unapproved fields) */}
                    <div style={{ overflowX: "auto" }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem" }}>
                        <thead>
                          <tr style={{ textAlign: "left", borderBottom: "1px solid rgba(255,255,255,0.1)", color: "rgba(156,163,175,0.9)" }}>
                            <th style={{ padding: "0.5rem" }}>Member</th>
                            <th style={{ padding: "0.5rem" }}>Role</th>
                            <th style={{ padding: "0.5rem" }}>Specialization &amp; Skills (Self-Declared)</th>
                            <th style={{ padding: "0.5rem" }}>Exp / Portfolio</th>
                            <th style={{ padding: "0.5rem" }}>Verified Badges</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(t.members || []).map((m) => (
                            <tr key={m.user_id} style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                              <td style={{ padding: "0.5rem", fontWeight: 600 }}>{m.display_name}</td>
                              <td style={{ padding: "0.5rem" }}>{m.role}</td>
                              <td style={{ padding: "0.5rem" }}>
                                {m.specialization || "—"}{Array.isArray(m.skills) && m.skills.length > 0 ? ` · ${m.skills.slice(0, 5).join(", ")}` : ""}
                              </td>
                              <td style={{ padding: "0.5rem" }}>{m.years_experience} yr · {m.portfolio_count} item(s)</td>
                              <td style={{ padding: "0.5rem" }}>{m.verified_certificates} verified</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* COMPARE TEAMS */}
      {tab === "compare" && (
        <section className="card">
          <h2 className="card-title">Compare Teams ({compared.length}/3)</h2>
          {compared.length === 0 ? (
            <p className="tbc-line" style={{ marginTop: "0.75rem" }}>Select up to 3 teams from Discover Teams to compare side by side.</p>
          ) : (
            <div className="workflow-grid" style={{ marginTop: "0.85rem" }}>
              {compared.map((t) => (
                <div key={t.id} className="project-row-card analysis-stack">
                  <div className="req-section__title-row">
                    <strong>{t.name}</strong>
                    <StatusBadge label={`${t.active_member_count} Members`} variant="confirmed" className="status-badge--compact" />
                  </div>
                  <p className="card-subtitle">{t.availability_status} · {(t.primary_categories || []).join(", ") || "General"}</p>
                  <p className="card-subtitle"><strong>Skills:</strong> {(t.skills || []).join(", ") || "—"}</p>
                  <p className="card-subtitle"><strong>Members:</strong> {(t.members || []).map((m) => m.display_name).join(", ")}</p>
                  <button type="button" className="btn btn--primary btn--sm" onClick={() => { setOfferTeam(t); setTab("discover"); }}>
                    Invite Team to Project
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TEAM OFFERS, CONFIRMED MEMBERS, DIRECT LEADER CHAT & DELIVERABLES */}
      {tab === "assignments" && (
        assignments.length === 0 ? (
          <section className="card"><p className="tbc-line">No team project offers sent yet. Browse Discover Teams to invite a collective.</p></section>
        ) : (
          <div className="analysis-stack">
            <div className="collab-chip-row">
              {assignments.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={`collab-chip ${activeAssignId === a.id ? "is-active" : ""}`}
                  onClick={() => setActiveAssignId(a.id)}
                >
                  {a.team_name_snapshot} · {a.shared_project_title} ({a.workflow_status})
                </button>
              ))}
            </div>

            {activeAssign && (
              <section className="card analysis-stack">
                <div className="req-section__title-row">
                  <h2 className="card-title">{activeAssign.team_name_snapshot} — {activeAssign.shared_project_title}</h2>
                  <StatusBadge label={activeAssign.workflow_status} variant="accent" className="status-badge--compact" />
                </div>

                {/* Confirmed participating roster only */}
                <div className="project-subblock analysis-stack">
                  <strong>Confirmed Participating Members ({(activeAssign.confirmed_participants || []).length})</strong>
                  {(activeAssign.confirmed_participants || []).length === 0 ? (
                    <p className="card-subtitle">Awaiting explicit consent from team members before the final roster is confirmed.</p>
                  ) : (
                    <div className="badge-row">
                      {activeAssign.confirmed_participants.map((p) => (
                        <span key={p.id} className="skill-chip">
                          {p.member_name_snapshot} · {p.role_label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Separate Client <-> Team Leader Direct Channel */}
                <div className="project-subblock analysis-stack">
                  <div className="notice-box notice-box--info">
                    <Lock size={14} />
                    <p>Direct channel with the Team Leader only. Internal team discussions and private files remain strictly private to the team.</p>
                  </div>
                  <strong style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                    <MessageSquare size={14} />
                    <span>Conversation with Team Leader ({messages.length})</span>
                  </strong>
                  {messages.length === 0 ? (
                    <p className="card-subtitle">No messages yet.</p>
                  ) : (
                    messages.map((m) => (
                      <div key={m.id} className="report-panel">
                        <span className="card-subtitle"><strong>{m.sender_role === "client" ? "You" : "Team Leader"}</strong> · {new Date(m.created_at).toLocaleString()}</span>
                        <p className="card-subtitle" style={{ color: "#f3f4f6", marginTop: "0.2rem" }}>{m.body}</p>
                      </div>
                    ))
                  )}
                  <form
                    className="collab-toolbar"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!msgDraft.trim()) return;
                      const tok = await getAccessToken();
                      const r = await sendTeamClientMessage(activeAssign.id, msgDraft.trim(), tok);
                      if (!r.ok) return notify("error", r.error || "Send failed.");
                      setMsgDraft("");
                      loadAssignThread();
                    }}
                  >
                    <input className="text-input" style={{ flex: 1 }} placeholder="Message the Team Leader…" value={msgDraft} onChange={(e) => setMsgDraft(e.target.value)} />
                    <button type="submit" className="btn btn--primary btn--sm"><Send size={13} /> Send</button>
                  </form>
                </div>

                {/* Client Review of Team-Approved Deliverables */}
                <div className="project-subblock analysis-stack">
                  <strong>Team-Approved Deliverables ({deliverables.length})</strong>
                  {deliverables.length === 0 ? (
                    <p className="card-subtitle">No team-approved deliverables submitted yet.</p>
                  ) : (
                    deliverables.map((d) => (
                      <div key={d.id} className="report-panel analysis-stack">
                        <div className="req-section__title-row">
                          <strong>{d.title}</strong>
                          <StatusBadge label={d.status} variant={d.status === "APPROVED" ? "confirmed" : "connecting"} className="status-badge--compact" />
                        </div>
                        <p className="card-subtitle">{d.summary}</p>
                        {d.delivery_url && /^https:\/\//i.test(d.delivery_url) && (
                          <a href={d.delivery_url} target="_blank" rel="noopener noreferrer" className="inline-link">Open Deliverable ↗</a>
                        )}
                        <div className="collab-toolbar">
                          <input
                            className="text-input"
                            style={{ flex: 1 }}
                            placeholder="Optional review feedback…"
                            value={feedbackDrafts[d.id] || ""}
                            onChange={(e) => setFeedbackDrafts((p) => ({ ...p, [d.id]: e.target.value }))}
                          />
                          <button
                            type="button"
                            className="btn btn--primary btn--sm"
                            onClick={async () => {
                              const tok = await getAccessToken();
                              const r = await reviewTeamDeliverable(d.id, "APPROVED", feedbackDrafts[d.id] || "", tok);
                              if (!r.ok) return notify("error", r.error || "Failed.");
                              notify("success", "Deliverable approved!");
                              loadAssignThread();
                            }}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            onClick={async () => {
                              const tok = await getAccessToken();
                              const r = await reviewTeamDeliverable(d.id, "REVISION_REQUESTED", feedbackDrafts[d.id] || "", tok);
                              if (!r.ok) return notify("error", r.error || "Failed.");
                              notify("info", "Revision requested.");
                              loadAssignThread();
                            }}
                          >
                            Request Revision
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            )}
          </div>
        )
      )}

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
