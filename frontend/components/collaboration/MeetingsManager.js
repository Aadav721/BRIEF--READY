"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import { listSelections } from "@/lib/api";
import { listMeetings, proposeMeeting, sendMeetingReminder, updateMeeting } from "@/lib/collabApi";
import { connectGoogleCalendar, disconnectGoogleCalendar, downloadMeetingIcsFile, getCalendarStatus } from "@/lib/round3Api";

function mtgVariant(st) {
  if (st === "ACCEPTED" || st === "COMPLETED") return "confirmed";
  if (st === "PROPOSED" || st === "RESCHEDULE_REQUESTED") return "connecting";
  if (st === "DECLINED" || st === "CANCELLED") return "unavailable";
  return "neutral";
}

export default function MeetingsManager() {
  const { user, getAccessToken } = useAuth();
  const [meetings, setMeetings] = useState([]);
  const [selections, setSelections] = useState([]);
  const [calStatus, setCalStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [remindingId, setRemindingId] = useState(null);
  const [reminderOpenId, setReminderOpenId] = useState(null);
  const [reminderNote, setReminderNote] = useState("");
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
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const refresh = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const [mRes, sRes, cRes] = await Promise.all([
      listMeetings(token),
      listSelections(token),
      getCalendarStatus(token),
    ]);
    if (mRes.ok) setMeetings(mRes.data?.meetings || []);
    if (cRes.ok) setCalStatus(cRes.data);
    if (sRes.ok) {
      // Both sent (INVITED) client collaborations and accepted/active freelancer collaborations can propose meetings.
      const list = (sRes.data?.selections || []).filter((s) => s.workflow_status !== "DECLINED");
      setSelections(list);
      setForm((prev) => ({
        ...prev,
        selection_id: prev.selection_id && list.some((s) => s.id === prev.selection_id)
          ? prev.selection_id
          : list[0]?.id || "",
      }));
    }
    setLoading(false);
  }, [getAccessToken]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const selectionsById = useMemo(() => {
    const map = {};
    for (const s of selections) {
      map[String(s.id)] = s;
    }
    return map;
  }, [selections]);

  const handlePropose = async (e) => {
    e.preventDefault();
    if (!form.selection_id || !form.start_at || !form.end_at) return;
    const startDt = new Date(form.start_at);
    const endDt = new Date(form.end_at);
    if (Number.isNaN(startDt.getTime()) || Number.isNaN(endDt.getTime()) || endDt <= startDt) {
      notify("error", "End time must be after start time.");
      return;
    }
    setSaving(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await proposeMeeting(
        form.selection_id,
        {
          title: form.title,
          agenda: form.agenda,
          start_at: startDt.toISOString(),
          end_at: endDt.toISOString(),
          timezone: form.timezone,
          meeting_url: form.meeting_url.trim() || null,
          location: form.location,
        },
        token
      );
      if (!res.ok) {
        notify("error", res.error || "Unable to propose meeting.");
        return;
      }
      setForm((p) => ({
        ...p,
        title: "",
        agenda: "",
        start_at: "",
        end_at: "",
        meeting_url: "",
        location: "",
      }));
      notify("success", "Meeting proposed and notification sent to your project partner.");
      refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleStatus = async (id, status) => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await updateMeeting(id, { status }, token);
    if (!res.ok) {
      notify("error", res.error || "Update failed.");
      return;
    }
    notify("success", `Meeting updated to ${status}.`);
    refresh();
  };

  const handleSendReminder = async (mtg) => {
    if (!mtg?.id || remindingId) return;
    setRemindingId(mtg.id);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await sendMeetingReminder(mtg.id, reminderNote.trim(), token);
      if (!res.ok) {
        notify("error", res.error || "Unable to send reminder.");
        return;
      }
      setReminderOpenId(null);
      setReminderNote("");
      if (res.data?.already_sent_recently) {
        notify("info", "A reminder was already sent within the last minute.");
      } else {
        const who = res.data?.recipient_role === "client" ? "client" : "freelancer";
        notify("success", `Meeting reminder sent to the ${who}.`);
      }
    } finally {
      setRemindingId(null);
    }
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
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={async () => {
                  const tok = await getAccessToken();
                  if (tok) {
                    await disconnectGoogleCalendar(tok);
                    notify("success", "Google Calendar disconnected.");
                    refresh();
                  }
                }}
              >
                Disconnect Google Calendar
              </button>
            ) : calStatus?.google_oauth_configured ? (
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={async () => {
                  const tok = await getAccessToken();
                  if (!tok) return;
                  const r = await connectGoogleCalendar(window.location.pathname, tok);
                  if (r.ok && r.data?.auth_url) window.location.href = r.data.auth_url;
                  else notify("error", r.error || "Unable to connect calendar.");
                }}
              >
                Connect Google Calendar
              </button>
            ) : (
              <StatusBadge label=".ics Export Ready" variant="connected" className="status-badge--compact" />
            )}
          </div>
        </div>
      </section>

      <section className="card">
        <h2 className="card-title">Propose a Project Meeting</h2>
        <p className="card-subtitle">
          Both the client who sent the invitation and the invited/accepted freelancer can propose meetings and send reminders.
        </p>
        {selections.length === 0 ? (
          <p className="tbc-line" style={{ marginTop: "0.75rem" }}>
            No active project collaborations yet. Once a client invites you or you accept an open project, both sides can propose meetings and send reminders here.
          </p>
        ) : (
          <form onSubmit={handlePropose} className="brief-form-grid" style={{ marginTop: "0.75rem" }}>
            <div className="form-group">
              <label className="form-label">Project Collaboration</label>
              <select
                className="select-input"
                value={form.selection_id}
                onChange={(e) => setForm({ ...form, selection_id: e.target.value })}
              >
                {selections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.shared_project_title} ({s.workflow_status})
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Meeting Title *</label>
              <input
                className="text-input"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Project Kickoff & Scope Sync"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Start Time *</label>
              <input
                className="text-input"
                type="datetime-local"
                required
                value={form.start_at}
                onChange={(e) => setForm({ ...form, start_at: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">End Time *</label>
              <input
                className="text-input"
                type="datetime-local"
                required
                value={form.end_at}
                onChange={(e) => setForm({ ...form, end_at: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Timezone</label>
              <input
                className="text-input"
                value={form.timezone}
                onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Meeting Link (optional HTTPS)</label>
              <input
                className="text-input"
                type="url"
                value={form.meeting_url}
                onChange={(e) => setForm({ ...form, meeting_url: e.target.value })}
                placeholder="https://meet.example.org/room"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Location (optional)</label>
              <input
                className="text-input"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="Online / Google Meet / Office"
              />
            </div>
            <div className="form-group brief-span-full">
              <label className="form-label">Agenda</label>
              <textarea
                className="text-area"
                rows={2}
                value={form.agenda}
                onChange={(e) => setForm({ ...form, agenda: e.target.value })}
              />
            </div>
            <div className="brief-span-full">
              <button type="submit" className="btn btn--primary btn--sm" disabled={saving}>
                {saving ? "Proposing…" : "Propose Meeting"}
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="card">
        <h2 className="card-title">Scheduled Meetings ({meetings.length})</h2>
        {loading ? (
          <p className="card-subtitle">Loading meetings…</p>
        ) : meetings.length === 0 ? (
          <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No meetings proposed yet.</p>
        ) : (
          <ul className="analysis-stack" style={{ marginTop: "0.75rem" }}>
            {meetings.map((m) => {
              const sel = selectionsById[String(m.selection_id)];
              const isProposer = m.proposed_by_user_id === user?.id;
              const canRemind =
                m.status === "PROPOSED" ||
                m.status === "ACCEPTED" ||
                m.status === "RESCHEDULE_REQUESTED";
              const isReminderOpen = reminderOpenId === m.id;

              return (
                <li key={m.id} className="project-row-card analysis-stack">
                  <div className="card-header">
                    <div>
                      <div className="req-section__title-row">
                        <strong>{m.title}</strong>
                        <StatusBadge
                          label={m.status}
                          variant={mtgVariant(m.status)}
                          className="status-badge--compact"
                        />
                      </div>
                      <p className="card-subtitle">
                        {sel?.shared_project_title ? `${sel.shared_project_title} · ` : ""}
                        Proposed by {isProposer ? "You" : m.proposed_by_role} ·{" "}
                        {new Date(m.start_at).toLocaleString()} – {new Date(m.end_at).toLocaleString()} ({m.timezone})
                      </p>
                    </div>
                    <div className="platform-inline-actions">
                      {m.status === "PROPOSED" && !isProposer && (
                        <>
                          <button
                            type="button"
                            className="btn btn--primary btn--sm"
                            onClick={() => handleStatus(m.id, "ACCEPTED")}
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            onClick={() => handleStatus(m.id, "RESCHEDULE_REQUESTED")}
                          >
                            Reschedule
                          </button>
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            onClick={() => handleStatus(m.id, "DECLINED")}
                          >
                            Decline
                          </button>
                        </>
                      )}
                      {m.status === "RESCHEDULE_REQUESTED" && (
                        <button
                          type="button"
                          className="btn btn--primary btn--sm"
                          onClick={() => handleStatus(m.id, "ACCEPTED")}
                        >
                          Accept
                        </button>
                      )}
                      {m.status === "ACCEPTED" && (
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          onClick={() => handleStatus(m.id, "COMPLETED")}
                        >
                          Mark Completed
                        </button>
                      )}
                      {canRemind && (
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          disabled={remindingId === m.id}
                          onClick={() => {
                            if (isReminderOpen) {
                              setReminderOpenId(null);
                              setReminderNote("");
                            } else {
                              setReminderOpenId(m.id);
                              setReminderNote("");
                            }
                          }}
                        >
                          Send Reminder
                        </button>
                      )}
                      {canRemind && (
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => handleStatus(m.id, "CANCELLED")}
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={async () => {
                          const tok = await getAccessToken();
                          if (!tok) return;
                          const r = await downloadMeetingIcsFile(m.id, tok);
                          if (!r.ok) notify("error", r.error || "Export failed.");
                        }}
                      >
                        Export .ics
                      </button>
                    </div>
                  </div>
                  {m.agenda && <p className="card-subtitle">{m.agenda}</p>}
                  {m.location && <p className="card-subtitle">Location: {m.location}</p>}
                  {m.meeting_url && (
                    <a
                      href={m.meeting_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-link"
                    >
                      Join Meeting ↗
                    </a>
                  )}
                  {isReminderOpen && (
                    <div className="project-subblock analysis-stack" role="region" aria-label={`Send reminder for ${m.title}`}>
                      <strong>Send Reminder Notification</strong>
                      <input
                        type="text"
                        className="text-input"
                        maxLength={400}
                        placeholder="Optional reminder note (e.g. Sharing slides before the call)…"
                        value={reminderNote}
                        onChange={(e) => setReminderNote(e.target.value)}
                      />
                      <div className="platform-inline-actions">
                        <button
                          type="button"
                          className="btn btn--primary btn--sm"
                          disabled={remindingId === m.id}
                          onClick={() => handleSendReminder(m)}
                        >
                          {remindingId === m.id ? "Sending…" : "Confirm & Send Reminder"}
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          disabled={remindingId === m.id}
                          onClick={() => {
                            setReminderOpenId(null);
                            setReminderNote("");
                          }}
                        >
                          Cancel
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
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
