"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Download, MessageSquare, Paperclip, Radio, Send } from "lucide-react";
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
      <div className="mode-banner" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <strong style={{ fontFamily: "var(--ws-display)", fontSize: "1rem" }}>
            Encrypted Project Channels ({convos.length})
          </strong>
          <p className="card-subtitle">
            Private 1-to-1 threads protected by PostgreSQL RLS &amp; short-lived signed file URLs.
          </p>
        </div>
        <StatusBadge
          label={realtimeLive ? "Realtime Live" : "Manual Sync Ready"}
          variant={realtimeLive ? "connected" : "neutral"}
          className="status-badge--compact"
        />
      </div>

      {loading ? (
        <div className="card ws-skeleton-stack">
          <span className="ws-shimmer" style={{ width: "100%", height: 52 }} />
          <span className="ws-shimmer" style={{ width: "100%", height: 220 }} />
        </div>
      ) : convos.length === 0 ? (
        <section className="card">
          <div className="empty-state">
            <div className="empty-state__icon">
              <MessageSquare size={22} />
            </div>
            <h3 className="empty-state__title">No active conversations yet</h3>
            <p className="empty-state__desc">
              Conversations open automatically once a freelancer is shortlisted or invited to a project.
            </p>
          </div>
        </section>
      ) : (
        <section className="wsc-chat-shell" aria-label="Full-height messaging workspace">
          <aside className="wsc-chat-list" aria-label="Conversations list">
            <div style={{ padding: "0.85rem 1rem", borderBottom: "1px solid var(--wsc-border-subtle)", display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <Radio size={14} style={{ color: realtimeLive ? "#00d6c9" : "#94a3b8" }} />
              <span style={{ fontFamily: "var(--ws-mono)", fontSize: "0.68rem", letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--wsc-text-muted)" }}>
                Active Threads
              </span>
            </div>
            {convos.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveId(c.id)}
                className={`wsc-chat-item ${activeId === c.id ? "is-active" : ""}`}
              >
                <div className="req-section__title-row" style={{ justifyContent: "space-between", width: "100%" }}>
                  <strong style={{ fontSize: "0.9rem" }}>{c.shared_project_title}</strong>
                  {c.unread_count > 0 && (
                    <StatusBadge label={`${c.unread_count}`} variant="accent" className="status-badge--compact" />
                  )}
                </div>
                <span style={{ fontFamily: "var(--ws-mono)", fontSize: "0.66rem", color: "var(--wsc-cyan-light)" }}>
                  {c.workflow_status}
                </span>
                {c.latest_message?.body && (
                  <span style={{ fontSize: "0.78rem", color: "var(--wsc-text-dim)" }}>
                    {c.latest_message.body.slice(0, 62)}
                  </span>
                )}
              </button>
            ))}
          </aside>

          <div className="wsc-chat-pane">
            <header style={{ padding: "1rem 1.25rem", borderBottom: "1px solid var(--wsc-border-subtle)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
              <div>
                <h3 className="card-title">{activeConvo?.shared_project_title || "Select a conversation"}</h3>
                <p className="card-subtitle" style={{ fontFamily: "var(--ws-mono)", fontSize: "0.7rem" }}>
                  {activeConvo?.workflow_status || ""}
                </p>
              </div>
              {activeId && (
                <label className="btn btn--secondary btn--sm file-upload-btn" style={{ cursor: "pointer" }}>
                  <Paperclip size={14} />
                  <span>{uploading ? "Uploading…" : "Share File (≤10 MB)"}</span>
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv,.zip"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      handleUpload(f);
                    }}
                  />
                </label>
              )}
            </header>

            <div className="wsc-chat-messages">
              {messages.length === 0 ? (
                <p className="card-subtitle" style={{ margin: "auto", textAlign: "center" }}>
                  No messages in this channel yet. Start the conversation below.
                </p>
              ) : (
                messages.map((m) => {
                  const isMine = m.sender_user_id === user?.id;
                  return (
                    <motion.div
                      key={m.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.22 }}
                      className={`wsc-bubble ${isMine ? "wsc-bubble--mine" : ""}`}
                    >
                      <strong style={{ display: "block", fontSize: "0.72rem", fontFamily: "var(--ws-mono)", textTransform: "uppercase", letterSpacing: "0.06em", color: isMine ? "#6ef5eb" : "#a594ff", marginBottom: "0.2rem" }}>
                        {isMine ? "You" : m.sender_role}
                      </strong>
                      <span>{m.body}</span>
                      <span className="wsc-bubble__meta">
                        {new Date(m.created_at).toLocaleString()} {m.read_at ? "· Read" : isMine ? "· Sent" : ""}
                      </span>
                    </motion.div>
                  );
                })
              )}
            </div>

            {attachments.length > 0 && (
              <div style={{ padding: "0.7rem 1.25rem", borderTop: "1px solid var(--wsc-border-subtle)", background: "rgba(7,12,26,0.45)" }}>
                <span style={{ fontFamily: "var(--ws-mono)", fontSize: "0.66rem", letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--wsc-text-dim)" }}>
                  Shared Files ({attachments.length})
                </span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", marginTop: "0.45rem" }}>
                  {attachments.map((att) => (
                    <button
                      key={att.id}
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => handleDownload(att.id)}
                    >
                      <Download size={13} />
                      <span>{att.original_filename} ({Math.round(att.file_size_bytes / 1024)} KB)</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeId && (
              <form className="wsc-chat-composer inline-add-form" style={{ margin: 0 }} onSubmit={handleSend}>
                <input
                  className="text-input"
                  placeholder="Write a message to your project partner…"
                  value={draft}
                  maxLength={2000}
                  onChange={(e) => setDraft(e.target.value)}
                  disabled={sending}
                />
                <button type="submit" className="btn btn--primary btn--sm" disabled={sending || !draft.trim()}>
                  <Send size={14} />
                  <span>{sending ? "Sending…" : "Send"}</span>
                </button>
              </form>
            )}
          </div>
        </section>
      )}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
