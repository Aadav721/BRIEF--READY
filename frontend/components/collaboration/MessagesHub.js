"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Download, FileText, MessageSquare, Paperclip, Radio, RefreshCw, Send } from "lucide-react";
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

const ACCEPTED_STATUSES = new Set([
  "ACCEPTED",
  "WORK_IN_PROGRESS",
  "SUBMITTED_FOR_REVIEW",
  "REVISION_REQUESTED",
  "COMPLETED",
]);

function isAcceptedConvo(c) {
  if (typeof c?.is_accepted === "boolean") return c.is_accepted;
  return ACCEPTED_STATUSES.has(String(c?.workflow_status || ""));
}

function partnerLabel(c) {
  if (!c) return "";
  const roleTag = c.counterparty_role === "client" ? "Client" : c.counterparty_role === "freelancer" ? "Freelancer" : "";
  const name = c.counterparty_name || c.shared_organization_name || roleTag || "Project Partner";
  if (roleTag && name.toLowerCase() !== roleTag.toLowerCase()) {
    return `${roleTag}: ${name}`;
  }
  return name;
}

export default function MessagesHub() {
  const { user, getAccessToken } = useAuth();
  const [convos, setConvos] = useState([]);
  const [activeId, setActiveId] = useState("");
  const [messages, setMessages] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [realtimeLive, setRealtimeLive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);
  const reqSeqRef = useRef(0);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 2800);
  }, []);

  const refreshConvos = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await listConversations(token);
    if (res.ok && Array.isArray(res.data?.conversations)) {
      const list = res.data.conversations;
      setConvos(list);
      setActiveId((prev) => {
        if (prev && list.some((c) => c.id === prev)) return prev;
        const firstAccepted = list.find((c) => isAcceptedConvo(c));
        return firstAccepted?.id || list[0]?.id || "";
      });
    }
    setLoading(false);
  }, [getAccessToken]);

  const loadThread = useCallback(
    async (selId, { reset = false } = {}) => {
      if (!selId) return;
      const seq = ++reqSeqRef.current;
      if (reset) {
        setMessages([]);
        setAttachments([]);
        setThreadLoading(true);
      }
      const token = await getAccessToken();
      if (!token || seq !== reqSeqRef.current) return;
      const [mRes, aRes] = await Promise.all([
        listProjectMessages(selId, token),
        listSelectionAttachments(selId, token),
      ]);
      if (seq !== reqSeqRef.current) return;
      if (mRes.ok && Array.isArray(mRes.data?.messages)) setMessages(mRes.data.messages);
      if (aRes.ok && Array.isArray(aRes.data?.attachments)) setAttachments(aRes.data.attachments);
      setThreadLoading(false);
      await markMessagesRead(selId, token);
      if (seq === reqSeqRef.current) refreshConvos();
    },
    [getAccessToken, refreshConvos]
  );

  useEffect(() => {
    refreshConvos();
  }, [refreshConvos]);

  useEffect(() => {
    if (activeId) {
      loadThread(activeId, { reset: true });
    } else {
      setMessages([]);
      setAttachments([]);
    }
  }, [activeId, loadThread]);

  // Supabase Realtime subscription strictly scoped to the selected project channel.
  useEffect(() => {
    if (!activeId) return undefined;
    let channel;
    try {
      const supabase = createClient();
      channel = supabase
        .channel(`chat-${activeId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "project_messages",
            filter: `selection_id=eq.${activeId}`,
          },
          (payload) => {
            if (payload?.new && payload.new.selection_id === activeId) {
              setMessages((prev) =>
                prev.some((m) => m.id === payload.new.id) ? prev : [...prev, payload.new]
              );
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
        try {
          createClient().removeChannel(channel);
        } catch {}
      }
    };
  }, [activeId, refreshConvos]);

  const acceptedConvos = useMemo(() => convos.filter((c) => isAcceptedConvo(c)), [convos]);
  const otherConvos = useMemo(() => convos.filter((c) => !isAcceptedConvo(c)), [convos]);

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

  const handleManualRefresh = async () => {
    await refreshConvos();
    if (activeId) await loadThread(activeId);
  };

  const activeConvo = convos.find((c) => c.id === activeId);

  const renderThreadButton = (c) => {
    const fileCount = Number(c.attachment_count || 0);
    const partner = partnerLabel(c);
    const previewSender = c.latest_message
      ? c.latest_message.sender_user_id === user?.id
        ? "You: "
        : `${c.counterparty_name || c.latest_message.sender_role}: `
      : "";

    return (
      <button
        key={c.id}
        type="button"
        onClick={() => setActiveId(c.id)}
        className={`wsc-chat-item ${activeId === c.id ? "is-active" : ""}`}
        aria-current={activeId === c.id ? "true" : undefined}
      >
        <div
          className="req-section__title-row"
          style={{ justifyContent: "space-between", width: "100%" }}
        >
          <strong style={{ fontSize: "0.9rem", textAlign: "left" }}>
            {c.shared_project_title}
          </strong>
          {c.unread_count > 0 && (
            <StatusBadge
              label={`${c.unread_count}`}
              variant="accent"
              className="status-badge--compact"
            />
          )}
        </div>
        <span style={{ fontSize: "0.75rem", color: "var(--wsc-text-muted)", textAlign: "left" }}>
          {partner}
          {c.shared_organization_name &&
          c.counterparty_name &&
          c.shared_organization_name.toLowerCase() !== c.counterparty_name.toLowerCase()
            ? ` · ${c.shared_organization_name}`
            : ""}
        </span>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            gap: "0.4rem",
          }}
        >
          <span
            style={{
              fontFamily: "var(--ws-mono)",
              fontSize: "0.66rem",
              color: "var(--wsc-cyan-light)",
            }}
          >
            {c.workflow_status}
          </span>
          <span
            style={{
              fontFamily: "var(--ws-mono)",
              fontSize: "0.66rem",
              color: "var(--wsc-text-dim)",
              display: "inline-flex",
              alignItems: "center",
              gap: "0.2rem",
            }}
          >
            <Paperclip size={11} aria-hidden="true" />
            {fileCount} {fileCount === 1 ? "file" : "files"}
          </span>
        </div>
        {c.latest_message?.body ? (
          <span
            style={{
              fontSize: "0.77rem",
              color: "var(--wsc-text-dim)",
              textAlign: "left",
            }}
          >
            {previewSender}
            {c.latest_message.body.slice(0, 56)}
          </span>
        ) : (
          <span style={{ fontSize: "0.74rem", color: "var(--wsc-text-dim)", fontStyle: "italic", textAlign: "left" }}>
            No messages yet
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="analysis-stack">
      <div
        className="mode-banner"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.75rem",
        }}
      >
        <div>
          <strong style={{ fontFamily: "var(--ws-display)", fontSize: "1rem" }}>
            Encrypted Project Channels ({convos.length})
          </strong>
          <p className="card-subtitle">
            Each accepted project and partner has its own private 1-to-1 thread and shared files panel.
          </p>
        </div>
        <div className="platform-inline-actions">
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={handleManualRefresh}
            disabled={loading}
          >
            <RefreshCw size={13} />
            <span>Refresh</span>
          </button>
          <StatusBadge
            label={realtimeLive ? "Realtime Live" : "Manual Sync Ready"}
            variant={realtimeLive ? "connected" : "neutral"}
            className="status-badge--compact"
          />
        </div>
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
            <div
              style={{
                padding: "0.85rem 1rem",
                borderBottom: "1px solid var(--wsc-border-subtle)",
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
              }}
            >
              <Radio size={14} style={{ color: realtimeLive ? "#00d6c9" : "#94a3b8" }} />
              <span
                style={{
                  fontFamily: "var(--ws-mono)",
                  fontSize: "0.68rem",
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  color: "var(--wsc-text-muted)",
                }}
              >
                Project Channels
              </span>
            </div>

            {acceptedConvos.length > 0 && (
              <>
                <div
                  style={{
                    padding: "0.6rem 1rem 0.35rem",
                    fontFamily: "var(--ws-mono)",
                    fontSize: "0.64rem",
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    color: "#6ef5eb",
                  }}
                >
                  Accepted Projects ({acceptedConvos.length})
                </div>
                {acceptedConvos.map(renderThreadButton)}
              </>
            )}

            {otherConvos.length > 0 && (
              <>
                <div
                  style={{
                    padding: "0.75rem 1rem 0.35rem",
                    fontFamily: "var(--ws-mono)",
                    fontSize: "0.64rem",
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    color: "var(--wsc-text-dim)",
                    borderTop: acceptedConvos.length > 0 ? "1px solid var(--wsc-border-subtle)" : "none",
                  }}
                >
                  Invited / Other ({otherConvos.length})
                </div>
                {otherConvos.map(renderThreadButton)}
              </>
            )}
          </aside>

          <div className="wsc-chat-pane">
            <header
              style={{
                padding: "1rem 1.25rem",
                borderBottom: "1px solid var(--wsc-border-subtle)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "1rem",
                flexWrap: "wrap",
              }}
            >
              <div>
                <h3 className="card-title">
                  {activeConvo?.shared_project_title || "Select a project channel"}
                </h3>
                <p
                  className="card-subtitle"
                  style={{ fontFamily: "var(--ws-mono)", fontSize: "0.7rem" }}
                >
                  {activeConvo
                    ? `${partnerLabel(activeConvo)}${
                        activeConvo.shared_organization_name &&
                        activeConvo.counterparty_name &&
                        activeConvo.shared_organization_name.toLowerCase() !==
                          activeConvo.counterparty_name.toLowerCase()
                          ? ` · ${activeConvo.shared_organization_name}`
                          : ""
                      } · ${activeConvo.workflow_status}`
                    : ""}
                </p>
              </div>
              {activeId && (
                <label
                  className="btn btn--secondary btn--sm file-upload-btn"
                  style={{ cursor: "pointer" }}
                >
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

            {activeConvo?.freelancer_response_note && (
              <div
                style={{
                  padding: "0.6rem 1.25rem",
                  borderBottom: "1px solid var(--wsc-border-subtle)",
                  background: "rgba(0, 214, 201, 0.06)",
                  fontSize: "0.82rem",
                  color: "var(--wsc-text-muted)",
                }}
              >
                <strong style={{ color: "#6ef5eb" }}>Acceptance Note:</strong>{" "}
                {activeConvo.freelancer_response_note}
              </div>
            )}

            <div className="wsc-chat-messages">
              {threadLoading ? (
                <p className="card-subtitle" style={{ margin: "auto", textAlign: "center" }}>
                  Loading project messages…
                </p>
              ) : messages.length === 0 ? (
                <p className="card-subtitle" style={{ margin: "auto", textAlign: "center" }}>
                  No messages in this project channel yet. Start the conversation below.
                </p>
              ) : (
                messages.map((m) => {
                  const isMine = m.sender_user_id === user?.id;
                  const senderHeading = isMine
                    ? "You"
                    : `${activeConvo?.counterparty_name || m.sender_role} · ${String(
                        m.sender_role || ""
                      ).toUpperCase()}`;
                  return (
                    <motion.div
                      key={m.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.22 }}
                      className={`wsc-bubble ${isMine ? "wsc-bubble--mine" : ""}`}
                    >
                      <strong
                        style={{
                          display: "block",
                          fontSize: "0.72rem",
                          fontFamily: "var(--ws-mono)",
                          textTransform: "uppercase",
                          letterSpacing: "0.06em",
                          color: isMine ? "#6ef5eb" : "#a594ff",
                          marginBottom: "0.2rem",
                        }}
                      >
                        {senderHeading}
                      </strong>
                      <span>{m.body}</span>
                      <span className="wsc-bubble__meta">
                        {new Date(m.created_at).toLocaleString()}{" "}
                        {m.read_at ? "· Read" : isMine ? "· Sent" : ""}
                      </span>
                    </motion.div>
                  );
                })
              )}
            </div>

            {activeId && (
              <div
                style={{
                  padding: "0.8rem 1.25rem",
                  borderTop: "1px solid var(--wsc-border-subtle)",
                  background: "rgba(7,12,26,0.5)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "0.5rem",
                    flexWrap: "wrap",
                  }}
                >
                  <span
                    style={{
                      fontFamily: "var(--ws-mono)",
                      fontSize: "0.68rem",
                      letterSpacing: "0.1em",
                      textTransform: "uppercase",
                      color: "#6ef5eb",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.35rem",
                    }}
                  >
                    <FileText size={12} aria-hidden="true" />
                    Shared Files for This Project ({attachments.length})
                  </span>
                </div>

                {attachments.length === 0 ? (
                  <p className="card-subtitle" style={{ marginTop: "0.35rem", fontSize: "0.78rem" }}>
                    No files shared for this project yet. Use &ldquo;Share File (≤10 MB)&rdquo; above to upload PDF, images, docs, or ZIP.
                  </p>
                ) : (
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "0.5rem",
                      marginTop: "0.5rem",
                    }}
                  >
                    {attachments.map((att) => {
                      const fromPartner =
                        att.uploader_role === activeConvo?.counterparty_role;
                      const who = fromPartner
                        ? activeConvo?.counterparty_name || att.uploader_role
                        : "You";
                      return (
                        <button
                          key={att.id}
                          type="button"
                          className="btn btn--secondary btn--sm"
                          onClick={() => handleDownload(att.id)}
                          title={`Uploaded by ${who} on ${new Date(att.created_at).toLocaleString()}`}
                        >
                          <Download size={13} />
                          <span>
                            {att.original_filename} · {Math.max(1, Math.round(att.file_size_bytes / 1024))} KB · {who}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeId && (
              <form
                className="wsc-chat-composer inline-add-form"
                style={{ margin: 0 }}
                onSubmit={handleSend}
              >
                <input
                  className="text-input"
                  placeholder={`Message ${activeConvo?.counterparty_name || "your project partner"}…`}
                  value={draft}
                  maxLength={2000}
                  onChange={(e) => setDraft(e.target.value)}
                  disabled={sending}
                />
                <button
                  type="submit"
                  className="btn btn--primary btn--sm"
                  disabled={sending || !draft.trim()}
                >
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
