"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bell,
  Calendar,
  CalendarPlus,
  Check,
  Clock,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  MapPin,
  Search,
  Video,
  X,
} from "lucide-react";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import { listSelections } from "@/lib/api";
import { listMeetings, proposeMeeting, sendMeetingReminder, updateMeeting } from "@/lib/collabApi";
import {
  connectGoogleCalendar,
  disconnectGoogleCalendar,
  downloadMeetingIcsFile,
  getCalendarStatus,
} from "@/lib/round3Api";

const MEETING_TEMPLATES = [
  {
    id: "kickoff",
    label: "Kickoff & Scope",
    title: "Project Kickoff & Scope Sync",
    durationMin: 45,
    agenda: "1. Confirm goals & approved brief\n2. Align deliverables & timeline\n3. Agree communication cadence & next steps",
  },
  {
    id: "checkin",
    label: "Progress Check-In",
    title: "Weekly Progress Check-In",
    durationMin: 30,
    agenda: "1. Completed updates since last sync\n2. Blockers or open clarifications\n3. Upcoming priorities",
  },
  {
    id: "demo",
    label: "Design / Demo Review",
    title: "Design & Progress Demo Review",
    durationMin: 45,
    agenda: "1. Live walkthrough of current work\n2. Feedback & requested adjustments\n3. Confirm next review target",
  },
  {
    id: "handoff",
    label: "Final Handoff",
    title: "Final Delivery & Handoff Call",
    durationMin: 60,
    agenda: "1. Walk through final deliverables\n2. Verify credentials, files & docs\n3. Wrap-up & post-launch notes",
  },
];

const DURATION_OPTIONS = [15, 30, 45, 60, 90];

const COMMON_TIMEZONES = [
  "Asia/Kolkata",
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Dubai",
  "Asia/Singapore",
  "Australia/Sydney",
];

function mtgVariant(st) {
  if (st === "ACCEPTED" || st === "COMPLETED") return "confirmed";
  if (st === "PROPOSED" || st === "RESCHEDULE_REQUESTED") return "connecting";
  if (st === "DECLINED" || st === "CANCELLED") return "unavailable";
  return "neutral";
}

function isSafeHttpUrl(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url.trim());
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function toDatetimeLocalValue(dateObj) {
  if (!(dateObj instanceof Date) || Number.isNaN(dateObj.getTime())) return "";
  return `${dateObj.getFullYear()}-${pad2(dateObj.getMonth() + 1)}-${pad2(dateObj.getDate())}T${pad2(dateObj.getHours())}:${pad2(dateObj.getMinutes())}`;
}

function addMinutesToLocal(startLocalStr, minutes) {
  if (!startLocalStr) return "";
  const dt = new Date(startLocalStr);
  if (Number.isNaN(dt.getTime())) return "";
  return toDatetimeLocalValue(new Date(dt.getTime() + minutes * 60000));
}

function formatDuration(startIso, endIso) {
  const s = new Date(startIso).getTime();
  const e = new Date(endIso).getTime();
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return "";
  const mins = Math.round((e - s) / 60000);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

function formatCountdown(startIso, endIso, status, nowMs) {
  if (status === "COMPLETED" || status === "CANCELLED" || status === "DECLINED") return null;
  const s = new Date(startIso).getTime();
  const e = new Date(endIso).getTime();
  if (!Number.isFinite(s) || !Number.isFinite(e)) return null;
  if (nowMs >= s && nowMs <= e && status === "ACCEPTED") {
    return { label: "Live Now", tone: "confirmed" };
  }
  const diffMin = Math.round((s - nowMs) / 60000);
  if (diffMin < 0) return { label: "Past", tone: "neutral" };
  if (diffMin < 60) return { label: `In ${Math.max(1, diffMin)} min`, tone: "connecting" };
  const diffHrs = Math.round(diffMin / 60);
  if (diffHrs < 24) return { label: `In ${diffHrs}h`, tone: "connecting" };
  const diffDays = Math.round(diffHrs / 24);
  if (diffDays === 1) return { label: "Tomorrow", tone: "accent" };
  return { label: `In ${diffDays}d`, tone: "neutral" };
}

function formatInTimezone(iso, tz) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: tz,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

function toGCalDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function buildGoogleCalendarUrl(mtg, projectTitle = "") {
  const s = toGCalDate(mtg.start_at);
  const e = toGCalDate(mtg.end_at);
  if (!s || !e) return "";
  const details = [];
  if (projectTitle) details.push(`Project: ${projectTitle}`);
  if (mtg.agenda) details.push(mtg.agenda);
  if (isSafeHttpUrl(mtg.meeting_url)) details.push(`Join: ${mtg.meeting_url}`);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: mtg.title || "BriefReady Meeting",
    dates: `${s}/${e}`,
    details: details.join("\n\n"),
    location: mtg.location || (isSafeHttpUrl(mtg.meeting_url) ? mtg.meeting_url : ""),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export default function MeetingsManager() {
  const { user, platformProfile, getAccessToken } = useAuth();
  const accountRole = platformProfile?.account_role || "client";
  const localTz = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
    } catch {
      return "Asia/Kolkata";
    }
  }, []);
  const timezoneList = useMemo(
    () => (COMMON_TIMEZONES.includes(localTz) ? COMMON_TIMEZONES : [localTz, ...COMMON_TIMEZONES]),
    [localTz]
  );

  const [meetings, setMeetings] = useState([]);
  const [selections, setSelections] = useState([]);
  const [calStatus, setCalStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [filterTab, setFilterTab] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortOrder, setSortOrder] = useState("asc");

  const [remindingId, setRemindingId] = useState(null);
  const [reminderOpenId, setReminderOpenId] = useState(null);
  const [reminderNote, setReminderNote] = useState("");

  const [editingMeetingId, setEditingMeetingId] = useState(null);
  const [editMode, setEditMode] = useState("reschedule"); // reschedule | details
  const [editForm, setEditForm] = useState({
    start_at: "",
    end_at: "",
    timezone: localTz,
    meeting_url: "",
    participant_note: "",
  });
  const [editSaving, setEditSaving] = useState(false);
  const [confirmCancelId, setConfirmCancelId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);

  const [durationMin, setDurationMin] = useState(45);
  const [toast, setToast] = useState(null);
  const [form, setForm] = useState({
    selection_id: "",
    title: "",
    agenda: "",
    start_at: "",
    end_at: "",
    timezone: localTz,
    meeting_url: "",
    location: "",
  });

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(id);
  }, []);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const refresh = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) {
      setLoading(false);
      return;
    }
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
        selection_id:
          prev.selection_id && list.some((s) => s.id === prev.selection_id)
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

  const stats = useMemo(() => {
    let upcoming = 0;
    let needsAction = 0;
    let completed = 0;
    let nextMeeting = null;
    for (const m of meetings) {
      const startMs = new Date(m.start_at).getTime();
      const endMs = new Date(m.end_at).getTime();
      if (m.status === "COMPLETED") completed += 1;
      if (m.status === "PROPOSED" || m.status === "RESCHEDULE_REQUESTED") needsAction += 1;
      if ((m.status === "ACCEPTED" || m.status === "PROPOSED" || m.status === "RESCHEDULE_REQUESTED") && endMs >= nowMs) {
        upcoming += 1;
        if (m.status === "ACCEPTED" && (!nextMeeting || startMs < new Date(nextMeeting.start_at).getTime())) {
          nextMeeting = m;
        }
      }
    }
    const nextCd = nextMeeting
      ? formatCountdown(nextMeeting.start_at, nextMeeting.end_at, nextMeeting.status, nowMs)
      : null;
    return { upcoming, needsAction, completed, nextLabel: nextCd?.label || "None" };
  }, [meetings, nowMs]);

  const conflictMeeting = useMemo(() => {
    if (!form.start_at || !form.end_at) return null;
    const s = new Date(form.start_at).getTime();
    const e = new Date(form.end_at).getTime();
    if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return null;
    return (
      meetings.find((m) => {
        if (m.status !== "ACCEPTED" && m.status !== "PROPOSED" && m.status !== "RESCHEDULE_REQUESTED") {
          return false;
        }
        const ms = new Date(m.start_at).getTime();
        const me = new Date(m.end_at).getTime();
        return s < me && e > ms;
      }) || null
    );
  }, [form.start_at, form.end_at, meetings]);

  const filteredMeetings = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const out = meetings.filter((m) => {
      const endMs = new Date(m.end_at).getTime();
      if (filterTab === "upcoming") {
        if (
          !(
            (m.status === "ACCEPTED" || m.status === "PROPOSED" || m.status === "RESCHEDULE_REQUESTED") &&
            endMs >= nowMs
          )
        ) {
          return false;
        }
      } else if (filterTab === "action") {
        if (m.status !== "PROPOSED" && m.status !== "RESCHEDULE_REQUESTED") return false;
      } else if (filterTab === "completed") {
        if (m.status !== "COMPLETED") return false;
      } else if (filterTab === "closed") {
        if (m.status !== "CANCELLED" && m.status !== "DECLINED") return false;
      }
      if (!q) return true;
      const proj = selectionsById[String(m.selection_id)]?.shared_project_title || "";
      const hay = `${m.title || ""} ${proj} ${m.agenda || ""} ${m.location || ""} ${m.participant_note || ""}`.toLowerCase();
      return hay.includes(q);
    });
    out.sort((a, b) => {
      const diff = new Date(a.start_at).getTime() - new Date(b.start_at).getTime();
      return sortOrder === "desc" ? -diff : diff;
    });
    return out;
  }, [meetings, filterTab, searchTerm, sortOrder, nowMs, selectionsById]);

  const applyTemplate = (tpl) => {
    setDurationMin(tpl.durationMin);
    setForm((prev) => ({
      ...prev,
      title: tpl.title,
      agenda: tpl.agenda,
      end_at: prev.start_at ? addMinutesToLocal(prev.start_at, tpl.durationMin) : prev.end_at,
    }));
  };

  const applyQuickSlot = (slot) => {
    const d = new Date();
    if (slot === "today2h") {
      d.setMinutes(0, 0, 0);
      d.setHours(d.getHours() + 2);
    } else if (slot === "tmrw10") {
      d.setDate(d.getDate() + 1);
      d.setHours(10, 0, 0, 0);
    } else if (slot === "tmrw15") {
      d.setDate(d.getDate() + 1);
      d.setHours(15, 0, 0, 0);
    }
    const startVal = toDatetimeLocalValue(d);
    setForm((prev) => ({
      ...prev,
      start_at: startVal,
      end_at: addMinutesToLocal(startVal, durationMin),
    }));
  };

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
    setConfirmCancelId(null);
    notify("success", `Meeting updated to ${status}.`);
    refresh();
  };

  const openEditDrawer = (mtg, mode) => {
    setEditingMeetingId(mtg.id);
    setEditMode(mode);
    setReminderOpenId(null);
    setConfirmCancelId(null);
    setEditForm({
      start_at: toDatetimeLocalValue(new Date(mtg.start_at)),
      end_at: toDatetimeLocalValue(new Date(mtg.end_at)),
      timezone: mtg.timezone || localTz,
      meeting_url: mtg.meeting_url || "",
      participant_note: mtg.participant_note || "",
    });
  };

  const handleSaveEdit = async (mtg) => {
    if (!mtg?.id || editSaving) return;
    const payload = {};
    if (editMode === "reschedule") {
      const s = new Date(editForm.start_at);
      const e = new Date(editForm.end_at);
      if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e <= s) {
        notify("error", "New end time must be after start time.");
        return;
      }
      payload.start_at = s.toISOString();
      payload.end_at = e.toISOString();
      payload.timezone = editForm.timezone;
      payload.status = "RESCHEDULE_REQUESTED";
    }
    if (editForm.meeting_url.trim()) {
      if (!/^https:\/\//i.test(editForm.meeting_url.trim())) {
        notify("error", "Meeting link must start with https://");
        return;
      }
      payload.meeting_url = editForm.meeting_url.trim();
    }
    if (editForm.participant_note.trim()) {
      payload.participant_note = editForm.participant_note.trim();
    }
    if (Object.keys(payload).length === 0) {
      notify("error", "Enter at least one change before saving.");
      return;
    }
    setEditSaving(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await updateMeeting(mtg.id, payload, token);
      if (!res.ok) {
        notify("error", res.error || "Unable to update meeting.");
        return;
      }
      setEditingMeetingId(null);
      notify(
        "success",
        editMode === "reschedule"
          ? "Reschedule request saved with new date & time."
          : "Meeting link and note updated."
      );
      refresh();
    } finally {
      setEditSaving(false);
    }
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

  const handleCopyInvite = async (mtg, projectTitle) => {
    const lines = [
      `Meeting: ${mtg.title}`,
      projectTitle ? `Project: ${projectTitle}` : null,
      `Time: ${formatInTimezone(mtg.start_at, mtg.timezone || localTz)} – ${formatInTimezone(mtg.end_at, mtg.timezone || localTz)} (${mtg.timezone || localTz})`,
      mtg.location ? `Location: ${mtg.location}` : null,
      isSafeHttpUrl(mtg.meeting_url) ? `Link: ${mtg.meeting_url}` : null,
      mtg.agenda ? `Agenda:\n${mtg.agenda}` : null,
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedId(mtg.id);
      notify("success", "Meeting invite copied to clipboard.");
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      notify("error", "Unable to copy to clipboard.");
    }
  };

  return (
    <div className="analysis-stack">
      {/* Live Meeting Telemetry Strip */}
      <div className="collab-kpi-grid" aria-label="Meeting summary metrics">
        <div className="collab-kpi-card">
          <span className="collab-kpi-card__k">UPCOMING</span>
          <strong className="collab-kpi-card__v">{loading ? "—" : stats.upcoming}</strong>
          <span className="collab-kpi-card__sub">Scheduled &amp; active</span>
        </div>
        <div className="collab-kpi-card">
          <span className="collab-kpi-card__k">AWAITING ACTION</span>
          <strong className="collab-kpi-card__v">{loading ? "—" : stats.needsAction}</strong>
          <span className="collab-kpi-card__sub">Proposed / reschedule</span>
        </div>
        <div className="collab-kpi-card">
          <span className="collab-kpi-card__k">COMPLETED</span>
          <strong className="collab-kpi-card__v">{loading ? "—" : stats.completed}</strong>
          <span className="collab-kpi-card__sub">Finished syncs</span>
        </div>
        <div className="collab-kpi-card">
          <span className="collab-kpi-card__k">NEXT CONFIRMED</span>
          <strong className="collab-kpi-card__v collab-kpi-card__v--sm">
            {loading ? "—" : stats.nextLabel}
          </strong>
          <span className="collab-kpi-card__sub">Accepted schedule</span>
        </div>
      </div>

      {/* Calendar Sync Bar (zero leaked backend env var names) */}
      <section className="card">
        <div className="card-header" style={{ marginBottom: 0, paddingBottom: 0, borderBottom: "none" }}>
          <div>
            <h2 className="card-title" style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
              <Calendar size={16} />
              <span>Calendar Export &amp; Sync</span>
            </h2>
            <p className="card-subtitle">
              {calStatus?.connected
                ? `Google Calendar connected${calStatus.account_email ? ` (${calStatus.account_email})` : ""}.`
                : "One-click Add to Google Calendar links and universal .ics exports work on every meeting right now."}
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
              <StatusBadge label="Google Add + .ics Ready" variant="connected" className="status-badge--compact" />
            )}
          </div>
        </div>
      </section>

      {/* Enhanced Meeting Proposal Form */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Propose a Project Meeting</h2>
            <p className="card-subtitle">
              Both the client who sent the invitation and the invited/accepted freelancer can propose meetings and send reminders.
            </p>
          </div>
        </div>

        {selections.length === 0 ? (
          <div className="collab-empty-box">
            <CalendarPlus size={22} />
            <p>
              No active project collaborations yet. Once a client invites a freelancer or a freelancer accepts an open project, both sides can schedule calls, export invites, and send reminders here.
            </p>
            <div className="platform-inline-actions">
              {accountRole === "freelancer" ? (
                <Link href="/freelancer/projects" className="btn btn--primary btn--sm">
                  Browse Active Projects ↗
                </Link>
              ) : (
                <>
                  <Link href="/freelancers" className="btn btn--primary btn--sm">
                    Find Freelancers ↗
                  </Link>
                  <Link href="/client/projects" className="btn btn--secondary btn--sm">
                    My Projects
                  </Link>
                </>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handlePropose} className="analysis-stack" style={{ marginTop: "0.75rem" }}>
            {/* Quick Templates */}
            <div className="collab-chip-row" role="group" aria-label="Meeting templates">
              <span className="collab-chip-label">Templates:</span>
              {MEETING_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className="collab-chip"
                  onClick={() => applyTemplate(tpl)}
                >
                  {tpl.label} · {tpl.durationMin}m
                </button>
              ))}
            </div>

            <div className="brief-form-grid">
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
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      start_at: nextStart,
                      end_at: nextStart ? addMinutesToLocal(nextStart, durationMin) : prev.end_at,
                    }));
                  }}
                />
                <div className="collab-chip-row" style={{ marginTop: "0.4rem" }}>
                  <button type="button" className="collab-mini-btn" onClick={() => applyQuickSlot("today2h")}>
                    Today +2h
                  </button>
                  <button type="button" className="collab-mini-btn" onClick={() => applyQuickSlot("tmrw10")}>
                    Tomorrow 10:00
                  </button>
                  <button type="button" className="collab-mini-btn" onClick={() => applyQuickSlot("tmrw15")}>
                    Tomorrow 15:00
                  </button>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">
                  End Time * {form.start_at && form.end_at ? `(${formatDuration(form.start_at, form.end_at) || "check range"})` : ""}
                </label>
                <input
                  className="text-input"
                  type="datetime-local"
                  required
                  value={form.end_at}
                  onChange={(e) => setForm({ ...form, end_at: e.target.value })}
                />
                <div className="collab-chip-row" style={{ marginTop: "0.4rem" }}>
                  {DURATION_OPTIONS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      className={`collab-mini-btn ${durationMin === mins ? "is-active" : ""}`}
                      onClick={() => {
                        setDurationMin(mins);
                        if (form.start_at) {
                          setForm((prev) => ({
                            ...prev,
                            end_at: addMinutesToLocal(prev.start_at, mins),
                          }));
                        }
                      }}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Timezone</label>
                <select
                  className="select-input"
                  value={form.timezone}
                  onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                >
                  {timezoneList.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}{tz === localTz ? " (Local)" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Meeting Link (optional HTTPS)</label>
                <input
                  className="text-input"
                  type="url"
                  value={form.meeting_url}
                  onChange={(e) => setForm({ ...form, meeting_url: e.target.value })}
                  placeholder="https://meet.google.com/..."
                />
              </div>
              <div className="form-group brief-span-full">
                <label className="form-label">Location (optional)</label>
                <input
                  className="text-input"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  placeholder="Online / Google Meet / Zoom / Office"
                />
              </div>
              <div className="form-group brief-span-full">
                <label className="form-label">Agenda</label>
                <textarea
                  className="text-area"
                  rows={3}
                  value={form.agenda}
                  onChange={(e) => setForm({ ...form, agenda: e.target.value })}
                  placeholder="Outline key topics, decisions, or prep docs for this meeting…"
                />
              </div>
            </div>

            {conflictMeeting && (
              <div className="notice-box notice-box--info" role="status">
                <AlertTriangle size={15} />
                <p>
                  Time overlaps with <strong>{conflictMeeting.title}</strong> ({formatInTimezone(conflictMeeting.start_at, conflictMeeting.timezone || localTz)}). You can still submit if intentional.
                </p>
              </div>
            )}

            <div>
              <button type="submit" className="btn btn--primary btn--sm" disabled={saving}>
                <CalendarPlus size={14} />
                <span>{saving ? "Proposing…" : "Propose Meeting"}</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Scheduled Meetings List + Filters + Search + Reschedule */}
      <section className="card">
        <div className="card-header" style={{ flexWrap: "wrap", gap: "0.75rem" }}>
          <div>
            <h2 className="card-title">Scheduled Meetings ({filteredMeetings.length})</h2>
            <p className="card-subtitle">Filter, reschedule with a new time, copy invites, add to Google Calendar, or send reminders.</p>
          </div>
          <div className="collab-toolbar">
            <div className="collab-search">
              <Search size={14} />
              <input
                type="text"
                placeholder="Search title, project, agenda…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                aria-label="Search meetings"
              />
            </div>
            <select
              className="select-input"
              style={{ maxWidth: 160 }}
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              aria-label="Sort meetings"
            >
              <option value="asc">Soonest First</option>
              <option value="desc">Latest First</option>
            </select>
          </div>
        </div>

        <div className="collab-chip-row" style={{ marginBottom: "0.85rem" }} role="tablist" aria-label="Filter meetings">
          {[
            { id: "all", label: `All (${meetings.length})` },
            { id: "upcoming", label: `Upcoming (${stats.upcoming})` },
            { id: "action", label: `Needs Action (${stats.needsAction})` },
            { id: "completed", label: `Completed (${stats.completed})` },
            { id: "closed", label: "Cancelled / Declined" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filterTab === tab.id}
              className={`collab-chip ${filterTab === tab.id ? "is-active" : ""}`}
              onClick={() => setFilterTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="card-subtitle">Loading meetings…</p>
        ) : filteredMeetings.length === 0 ? (
          <p className="tbc-line" style={{ marginTop: "0.75rem" }}>
            {meetings.length === 0
              ? "No meetings proposed yet."
              : "No meetings match the current filter or search."}
          </p>
        ) : (
          <ul className="analysis-stack" style={{ marginTop: "0.75rem", listStyle: "none", padding: 0 }}>
            {filteredMeetings.map((m) => {
              const sel = selectionsById[String(m.selection_id)];
              const projectTitle = sel?.shared_project_title || "";
              const isProposer = m.proposed_by_user_id === user?.id;
              const canRemind =
                m.status === "PROPOSED" ||
                m.status === "ACCEPTED" ||
                m.status === "RESCHEDULE_REQUESTED";
              const isReminderOpen = reminderOpenId === m.id;
              const isEditing = editingMeetingId === m.id;
              const dur = formatDuration(m.start_at, m.end_at);
              const countdown = formatCountdown(m.start_at, m.end_at, m.status, nowMs);
              const gcalUrl = buildGoogleCalendarUrl(m, projectTitle);
              const differsTz = m.timezone && m.timezone !== localTz;

              return (
                <li key={m.id} className="project-row-card analysis-stack">
                  <div className="card-header" style={{ flexWrap: "wrap", gap: "0.75rem" }}>
                    <div style={{ minWidth: 220, flex: 1 }}>
                      <div className="req-section__title-row">
                        <strong>{m.title}</strong>
                        <StatusBadge
                          label={m.status}
                          variant={mtgVariant(m.status)}
                          className="status-badge--compact"
                        />
                        {countdown && (
                          <StatusBadge
                            label={countdown.label}
                            variant={countdown.tone}
                            className="status-badge--compact"
                          />
                        )}
                      </div>
                      <p className="card-subtitle" style={{ marginTop: "0.25rem" }}>
                        {projectTitle ? `${projectTitle} · ` : ""}
                        Proposed by {isProposer ? "You" : m.proposed_by_role}
                        {dur ? ` · ${dur}` : ""}
                      </p>
                      <p className="card-subtitle" style={{ display: "flex", alignItems: "center", gap: "0.35rem", flexWrap: "wrap", marginTop: "0.2rem" }}>
                        <Clock size={13} />
                        <span>
                          {formatInTimezone(m.start_at, m.timezone || localTz)} –{" "}
                          {formatInTimezone(m.end_at, m.timezone || localTz)} ({m.timezone || localTz})
                        </span>
                      </p>
                      {differsTz && (
                        <p className="card-subtitle" style={{ fontSize: "0.74rem", opacity: 0.85 }}>
                          Your local time ({localTz}): {formatInTimezone(m.start_at, localTz)}
                        </p>
                      )}
                    </div>

                    <div className="platform-inline-actions" style={{ flexWrap: "wrap" }}>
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
                          Accept New Time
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
                          onClick={() => openEditDrawer(m, "reschedule")}
                        >
                          <Calendar size={13} />
                          <span>Reschedule</span>
                        </button>
                      )}
                      {canRemind && (
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => openEditDrawer(m, "details")}
                        >
                          <Edit3 size={13} />
                          <span>Link / Note</span>
                        </button>
                      )}
                      {canRemind && (
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          disabled={remindingId === m.id}
                          onClick={() => {
                            setEditingMeetingId(null);
                            if (isReminderOpen) {
                              setReminderOpenId(null);
                              setReminderNote("");
                            } else {
                              setReminderOpenId(m.id);
                              setReminderNote("");
                            }
                          }}
                        >
                          <Bell size={13} />
                          <span>Send Reminder</span>
                        </button>
                      )}
                      {canRemind && (
                        confirmCancelId === m.id ? (
                          <>
                            <button
                              type="button"
                              className="btn btn--secondary btn--sm"
                              onClick={() => handleStatus(m.id, "CANCELLED")}
                            >
                              Confirm Cancel
                            </button>
                            <button
                              type="button"
                              className="btn btn--ghost btn--sm"
                              onClick={() => setConfirmCancelId(null)}
                            >
                              Keep
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            onClick={() => setConfirmCancelId(m.id)}
                          >
                            Cancel
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  {m.agenda && <p className="card-subtitle" style={{ whiteSpace: "pre-line" }}>{m.agenda}</p>}
                  {m.participant_note && (
                    <div className="project-subblock">
                      <span className="card-subtitle"><strong>Participant note:</strong> {m.participant_note}</span>
                    </div>
                  )}

                  <div className="platform-inline-actions" style={{ flexWrap: "wrap" }}>
                    {m.location && (
                      <span className="card-subtitle" style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem" }}>
                        <MapPin size={13} />
                        {m.location}
                      </span>
                    )}
                    {isSafeHttpUrl(m.meeting_url) && (
                      <a
                        href={m.meeting_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn--primary btn--sm"
                      >
                        <Video size={13} />
                        <span>Join Meeting ↗</span>
                      </a>
                    )}
                    {gcalUrl && (
                      <a
                        href={gcalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn--ghost btn--sm"
                      >
                        <ExternalLink size={13} />
                        <span>Add to Google Calendar</span>
                      </a>
                    )}
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => handleCopyInvite(m, projectTitle)}
                    >
                      {copiedId === m.id ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedId === m.id ? "Copied" : "Copy Invite"}</span>
                    </button>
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
                      <Download size={13} />
                      <span>Export .ics</span>
                    </button>
                  </div>

                  {isEditing && (
                    <div className="project-subblock analysis-stack" role="region" aria-label={`Update ${m.title}`}>
                      <div className="card-header" style={{ marginBottom: 0, paddingBottom: 0, borderBottom: "none" }}>
                        <strong>
                          {editMode === "reschedule" ? "Propose New Date & Time" : "Update Meeting Link / Note"}
                        </strong>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label="Close editor"
                          onClick={() => setEditingMeetingId(null)}
                        >
                          <X size={15} />
                        </button>
                      </div>
                      {editMode === "reschedule" && (
                        <div className="brief-form-grid">
                          <div className="form-group">
                            <label className="form-label">New Start Time *</label>
                            <input
                              type="datetime-local"
                              className="text-input"
                              value={editForm.start_at}
                              onChange={(e) => setEditForm((p) => ({ ...p, start_at: e.target.value }))}
                            />
                          </div>
                          <div className="form-group">
                            <label className="form-label">New End Time *</label>
                            <input
                              type="datetime-local"
                              className="text-input"
                              value={editForm.end_at}
                              onChange={(e) => setEditForm((p) => ({ ...p, end_at: e.target.value }))}
                            />
                          </div>
                          <div className="form-group">
                            <label className="form-label">Timezone</label>
                            <select
                              className="select-input"
                              value={editForm.timezone}
                              onChange={(e) => setEditForm((p) => ({ ...p, timezone: e.target.value }))}
                            >
                              {timezoneList.map((tz) => (
                                <option key={tz} value={tz}>{tz}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}
                      <div className="brief-form-grid">
                        <div className="form-group">
                          <label className="form-label">Meeting Link (optional HTTPS)</label>
                          <input
                            type="url"
                            className="text-input"
                            placeholder="https://meet.google.com/..."
                            value={editForm.meeting_url}
                            onChange={(e) => setEditForm((p) => ({ ...p, meeting_url: e.target.value }))}
                          />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Participant Note</label>
                          <input
                            type="text"
                            className="text-input"
                            maxLength={1000}
                            placeholder="Reason for reschedule or prep note…"
                            value={editForm.participant_note}
                            onChange={(e) => setEditForm((p) => ({ ...p, participant_note: e.target.value }))}
                          />
                        </div>
                      </div>
                      <div className="platform-inline-actions">
                        <button
                          type="button"
                          className="btn btn--primary btn--sm"
                          disabled={editSaving}
                          onClick={() => handleSaveEdit(m)}
                        >
                          {editSaving ? "Saving…" : editMode === "reschedule" ? "Request Reschedule" : "Save Update"}
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => setEditingMeetingId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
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
