"use client";

import { useCallback, useEffect, useState } from "react";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import { listProjectMessages, sendProjectMessage } from "@/lib/api";
import {
  getAttachmentDownloadUrl,
  listConversations,
  listSelectionAttachments,
  markMessagesRead,
  uploadSelectionAttachment,
} from "@/lib/collabApi";

export default function MessagesHub() {
  const { user, getAccessToken } = useAuth();
  const [convos, setConvos] = useState([]);
  const [activeId, setActiveId] = useState("");
  const [messages, setMessages] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [realtimeLive, setRealtimeLive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 2800);
  }, []);

  const refreshConvos = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await listConversations(token);
    if (res.ok && Array.isArray(res.data?.conversations)) {
      setConvos(res.data.conversations);
      setActiveId((prev) => prev || res.data.conversations[0]?.id || "");
    }
    setLoading(false);
  }, [getAccessToken]);

  const loadThread = useCallback(async (selId) => {
    if (!selId) return;
    const token = await getAccessToken();
    if (!token) return;
    const [mRes, aRes] = await Promise.all([
      listProjectMessages(selId, token),
      listSelectionAttachments(selId, token),
    ]);
    if (mRes.ok && Array.isArray(mRes.data?.messages)) setMessages(mRes.data.messages);
    if (aRes.ok && Array.isArray(aRes.data?.attachments)) setAttachments(aRes.data.attachments);
    await markMessagesRead(selId, token);
    refreshConvos();
  }, [getAccessToken, refreshConvos]);

  useEffect(() => { refreshConvos(); }, [refreshConvos]);
  useEffect(() => { if (activeId) loadThread(activeId); }, [activeId, loadThread]);

  // Supabase Realtime subscription on active conversation (strictly RLS filtered)
  useEffect(() => {
    if (!activeId) return;
    let channel;
    try {
      const supabase = createClient();
      channel = supabase
        .channel(`chat-${activeId}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "project_messages", filter: `selection_id=eq.${activeId}` },
          (payload) => {
            if (payload?.new) {
              setMessages((prev) => (prev.some((m) => m.id === payload.new.id) ? prev : [...prev, payload.new]));
              refreshConvos();
            }
          }
        )
        .subscribe((status) => {
          setRealtimeLive(status === "SUBSCRIBED");
        });
    } catch {
      setRealtimeLive(false);
    }
    return () => {
      if (channel) {
        try { createClient().removeChannel(channel); } catch {}
      }
    };
  }, [activeId, refreshConvos]);

  const handleSend = async (e) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || !activeId || sending) return;
    setSending(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await sendProjectMessage(activeId, cleaned, token);
      if (!res.ok) {
        notify("error", res.error || "Unable to send message.");
        return;
      }
      setDraft("");
      await loadThread(activeId);
    } finally {
      setSending(false);
    }
  };

  const handleUpload = async (file) => {
    if (!file || !activeId) return;
    setUploading(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await uploadSelectionAttachment(activeId, file, token);
      if (!res.ok) {
        notify("error", res.error || "File upload failed.");
        return;
      }
      notify("success", "Shared file stored privately (signed URLs only).");
      await loadThread(activeId);
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (attId) => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await getAttachmentDownloadUrl(attId, token);
    if (!res.ok || !res.data?.signed_url) {
      notify("error", res.error || "Unable to generate signed download link.");
      return;
    }
    window.open(res.data.signed_url, "_blank", "noopener,noreferrer");
  };

  const activeConvo = convos.find((c) => c.id === activeId);

  return (
    <div className="analysis-stack">
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Project Conversations ({convos.length})</h2>
            <p className="card-subtitle">Private 1-to-1 channels protected by PostgreSQL RLS &amp; private Storage.</p>
          </div>
          <StatusBadge label={realtimeLive ? "Realtime Live" : "Manual Sync Ready"} variant={realtimeLive ? "connected" : "neutral"} className="status-badge--compact" />
        </div>

        {loading ? (
          <p className="card-subtitle">Loading conversations…</p>
        ) : convos.length === 0 ? (
          <p className="tbc-line" style={{ marginTop: "0.75rem" }}>
            No active project conversations yet. Conversations open automatically once a freelancer is shortlisted or invited to a project.
          </p>
        ) : (
          <div className="analysis-report-grid" style={{ marginTop: "1rem", alignItems: "start" }}>
            <div className="analysis-stack">
              {convos.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveId(c.id)}
                  className={`card ${activeId === c.id ? "is-selected-card" : ""}`}
                  style={{ textAlign: "left", cursor: "pointer", padding: "0.85rem" }}
                >
                  <div className="req-section__title-row">
                    <strong>{c.shared_project_title}</strong>
                    {c.unread_count > 0 && <StatusBadge label={`${c.unread_count} unread`} variant="accent" className="status-badge--compact" />}
                  </div>
                  <p className="card-subtitle">{c.workflow_status}</p>
                  {c.latest_message?.body && <p className="card-subtitle">{c.latest_message.body.slice(0, 60)}</p>}
                </button>
              ))}
            </div>

            <div className="report-panel analysis-stack" style={{ gridColumn: "span 2" }}>
              <div className="card-header">
                <div>
                  <h3 className="card-title">{activeConvo?.shared_project_title || "Select a conversation"}</h3>
                  <p className="card-subtitle">{activeConvo?.workflow_status || ""}</p>
                </div>
                {activeId && (
                  <label className="btn btn--secondary btn--sm file-upload-btn">
                    <span>{uploading ? "Uploading…" : "Share File (≤10 MB)"}</span>
                    <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv,.zip" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; handleUpload(f); }} />
                  </label>
                )}
              </div>

              <ul className="brief-item-list" style={{ maxHeight: "340px", overflowY: "auto" }}>
                {messages.length === 0 ? (
                  <li className="card-subtitle">No messages yet.</li>
                ) : messages.map((m) => (
                  <li key={m.id} className="brief-item-row">
                    <div>
                      <p><strong style={{ textTransform: "capitalize" }}>{m.sender_user_id === user?.id ? "You" : m.sender_role}:</strong> {m.body}</p>
                      <p className="card-subtitle">
                        {new Date(m.created_at).toLocaleString()} {m.read_at ? "· Read" : m.sender_user_id === user?.id ? "· Sent" : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>

              {activeId && (
                <form className="inline-add-form" onSubmit={handleSend}>
                  <input className="text-input" placeholder="Type a message…" value={draft} maxLength={2000} onChange={(e) => setDraft(e.target.value)} disabled={sending} />
                  <button type="submit" className="btn btn--primary btn--sm" disabled={sending || !draft.trim()}>{sending ? "Sending…" : "Send"}</button>
                </form>
              )}

              {attachments.length > 0 && (
                <div className="project-subblock">
                  <strong>Shared Files ({attachments.length})</strong>
                  <ul className="brief-item-list" style={{ marginTop: "0.4rem" }}>
                    {attachments.map((att) => (
                      <li key={att.id} className="brief-item-row">
                        <span>{att.original_filename} · {Math.round(att.file_size_bytes / 1024)} KB · by {att.uploader_role}</span>
                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => handleDownload(att.id)}>Download (60s link)</button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
