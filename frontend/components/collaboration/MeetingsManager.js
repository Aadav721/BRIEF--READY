"use client";

import { useCallback, useEffect, useState } from "react";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import { listSelections } from "@/lib/api";
import { listMeetings, proposeMeeting, updateMeeting } from "@/lib/collabApi";
import { connectGoogleCalendar, disconnectGoogleCalendar, downloadMeetingIcsFile, getCalendarStatus } from "@/lib/round3Api";

function mtgVariant(st) {
  if (st === "ACCEPTED" || st === "COMPLETED") return "confirmed";
  if (st === "PROPOSED" || st === "RESCHEDULE_REQUESTED") return "connecting";
  if (st === "DECLINED" || st === "CANCELLED") return "unavailable";
  return "neutral";
}

export default function MeetingsManager() {
  const { getAccessToken } = useAuth();
  const [meetings, setMeetings] = useState([]);
  const [selections, setSelections] = useState([]);
  const [calStatus, setCalStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const [form, setForm] = useState({
    selection_id: "",
    title: "",
    agenda: "",
    start_at: "",
    end_at: "",
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
    meeting_url: "",
    location: "",
  });

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 2800);
  }, []);

  const refresh = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const [mRes, sRes, cRes] = await Promise.all([listMeetings(token), listSelections(token), getCalendarStatus(token)]);
    if (mRes.ok) setMeetings(mRes.data?.meetings || []);
    if (cRes.ok) setCalStatus(cRes.data);
    if (sRes.ok) {
      const list = sRes.data?.selections || [];
      setSelections(list);
      setForm((prev) => ({ ...prev, selection_id: prev.selection_id || list[0]?.id || "" }));
    }
    setLoading(false);
  }, [getAccessToken]);

  useEffect(() => { refresh(); }, [refresh]);

  const handlePropose = async (e) => {
    e.preventDefault();
    if (!form.selection_id || !form.start_at || !form.end_at) return;
    setSaving(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await proposeMeeting(
        form.selection_id,
        {
          title: form.title,
          agenda: form.agenda,
          start_at: new Date(form.start_at).toISOString(),
          end_at: new Date(form.end_at).toISOString(),
          timezone: form.timezone,
          meeting_url: form.meeting_url.trim() || null,
          location: form.location,
        },
        token
      );
      if (!res.ok) { notify("error", res.error || "Unable to propose meeting."); return; }
      setForm((p) => ({ ...p, title: "", agenda: "", start_at: "", end_at: "", meeting_url: "", location: "" }));
      notify("success", "Meeting proposed and notification sent.");
      refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleStatus = async (id, status) => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await updateMeeting(id, { status }, token);
    if (!res.ok) { notify("error", res.error || "Update failed."); return; }
    notify("success", `Meeting updated to ${status}.`);
    refresh();
  };

  return (
    <div className="analysis-stack">
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">External Calendar Sync</h2>
            <p className="card-subtitle">
              {calStatus?.connected
                ? `Google Calendar connected${calStatus.account_email ? ` (${calStatus.account_email})` : ""}.`
                : calStatus?.setup_hint || "Universal .ics calendar export is available on every meeting."}
            </p>
          </div>
          <div className="platform-inline-actions">
            {calStatus?.connected ? (
              <button type="button" className="btn btn--ghost btn--sm" onClick={async () => { const tok = await getAccessToken(); if (tok) { await disconnectGoogleCalendar(tok); notify("success", "Google Calendar disconnected."); refresh(); } }}>Disconnect Google Calendar</button>
            ) : calStatus?.google_oauth_configured ? (
              <button type="button" className="btn btn--secondary btn--sm" onClick={async () => { const tok = await getAccessToken(); if (!tok) return; const r = await connectGoogleCalendar(window.location.pathname, tok); if (r.ok && r.data?.auth_url) window.location.href = r.data.auth_url; else notify("error", r.error || "Unable to connect calendar."); }}>Connect Google Calendar</button>
            ) : (
              <StatusBadge label=".ics Export Ready" variant="connected" className="status-badge--compact" />
            )}
          </div>
        </div>
      </section>

      <section className="card">
        <h2 className="card-title">Propose a Project Meeting</h2>
        {selections.length === 0 ? (
          <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No active project collaborations yet. Meetings can be scheduled once a freelancer is invited to a project.</p>
        ) : (
          <form onSubmit={handlePropose} className="brief-form-grid" style={{ marginTop: "0.75rem" }}>
            <div className="form-group">
              <label className="form-label">Project Collaboration</label>
              <select className="select-input" value={form.selection_id} onChange={(e) => setForm({ ...form, selection_id: e.target.value })}>
                {selections.map((s) => <option key={s.id} value={s.id}>{s.shared_project_title}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Meeting Title *</label>
              <input className="text-input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Milestone Kickoff & Scope Sync" />
            </div>
            <div className="form-group">
              <label className="form-label">Start Time *</label>
              <input className="text-input" type="datetime-local" required value={form.start_at} onChange={(e) => setForm({ ...form, start_at: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">End Time *</label>
              <input className="text-input" type="datetime-local" required value={form.end_at} onChange={(e) => setForm({ ...form, end_at: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Timezone</label>
              <input className="text-input" value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Meeting Link (optional HTTPS)</label>
              <input className="text-input" type="url" value={form.meeting_url} onChange={(e) => setForm({ ...form, meeting_url: e.target.value })} placeholder="https://meet.example.org/room" />
            </div>
            <div className="form-group brief-span-full">
              <label className="form-label">Agenda</label>
              <textarea className="text-area" rows={2} value={form.agenda} onChange={(e) => setForm({ ...form, agenda: e.target.value })} />
            </div>
            <div className="brief-span-full">
              <button type="submit" className="btn btn--primary btn--sm" disabled={saving}>{saving ? "Proposing…" : "Propose Meeting"}</button>
            </div>
          </form>
        )}
      </section>

      <section className="card">
        <h2 className="card-title">Scheduled Meetings ({meetings.length})</h2>
        {loading ? <p className="card-subtitle">Loading meetings…</p> : meetings.length === 0 ? (
          <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No meetings proposed yet.</p>
        ) : (
          <ul className="analysis-stack" style={{ marginTop: "0.75rem" }}>
            {meetings.map((m) => (
              <li key={m.id} className="project-row-card">
                <div className="card-header">
                  <div>
                    <div className="req-section__title-row">
                      <strong>{m.title}</strong>
                      <StatusBadge label={m.status} variant={mtgVariant(m.status)} className="status-badge--compact" />
                    </div>
                    <p className="card-subtitle">{new Date(m.start_at).toLocaleString()} – {new Date(m.end_at).toLocaleString()} ({m.timezone})</p>
                  </div>
                  <div className="platform-inline-actions">
                    {m.status === "PROPOSED" && (
                      <>
                        <button type="button" className="btn btn--primary btn--sm" onClick={() => handleStatus(m.id, "ACCEPTED")}>Accept</button>
                        <button type="button" className="btn btn--secondary btn--sm" onClick={() => handleStatus(m.id, "RESCHEDULE_REQUESTED")}>Reschedule</button>
                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => handleStatus(m.id, "DECLINED")}>Decline</button>
                      </>
                    )}
                    {m.status === "ACCEPTED" && (
                      <>
                        <button type="button" className="btn btn--secondary btn--sm" onClick={() => handleStatus(m.id, "COMPLETED")}>Mark Completed</button>
                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => handleStatus(m.id, "CANCELLED")}>Cancel</button>
                      </>
                    )}
                    <button type="button" className="btn btn--ghost btn--sm" onClick={async () => { const tok = await getAccessToken(); if (!tok) return; const r = await downloadMeetingIcsFile(m.id, tok); if (!r.ok) notify("error", r.error || "Export failed."); }}>Export .ics</button>
                  </div>
                </div>
                {m.agenda && <p className="card-subtitle" style={{ marginTop: "0.35rem" }}>{m.agenda}</p>}
                {m.meeting_url && <a href={m.meeting_url} target="_blank" rel="noopener noreferrer" className="inline-link">Join Meeting ↗</a>}
              </li>
            ))}
          </ul>
        )}
      </section>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
