"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  CheckCheck,
  Download,
  FileText,
  Lock,
  MessageSquare,
  Paperclip,
  Radio,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import StatusBadge from "@/components/common/StatusBadge";
import { useAuth } from "@/components/providers/AuthProvider";
import { listProjectMessages, sendProjectMessage } from "@/lib/api";
import {
  getAttachmentDownloadUrl,
  listSelectionAttachments,
  markMessagesRead,
  uploadSelectionAttachment,
} from "@/lib/collabApi";
import {
  listTeamClientMessages,
  sendTeamClientMessage,
} from "@/lib/teamsApi";
import { getParticipantInitials } from "@/lib/projectChat";
import { createClient } from "@/lib/supabase/client";

const ALLOWED_ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv,.zip";

function statusVariant(status) {
  if (status === "COMPLETED") return "confirmed";
  if (
    status === "ACCEPTED" ||
    status === "CONFIRMED" ||
    status === "WORK_IN_PROGRESS"
  ) {
    return "connected";
  }
  if (status === "SUBMITTED_FOR_REVIEW") return "connecting";
  if (status === "REVISION_REQUESTED") return "unclear";
  return "accent";
}

function formatFileSize(bytes) {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Project-scoped slide-over chat drawer supporting:
 *   - mode="selection": 1-to-1 Client <-> Freelancer conversation + private signed files
 *   - mode="team": Client <-> Team Leader channel (internal team chat stays strictly private)
 */
export default function ProjectChatDrawer({
  open,
  onClose,
  mode = "selection",
  selectionId = null,
  assignmentId = null,
  projectTitle = "Project Conversation",
  partnerName = "",
  partnerRoleLabel = "",
  workflowStatus = "",
  acceptanceNote = "",
  role = "freelancer",
  onUpdated,
  notify,
}) {
  const { user, getAccessToken } = useAuth();
  const [messages, setMessages] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadLabel, setUploadLabel] = useState("");
  const [downloadingId, setDownloadingId] = useState(null);
  const [error, setError] = useState("");
  const [realtimeLive, setRealtimeLive] = useState(false);

  const reqSeqRef = useRef(0);
  const scrollEndRef = useRef(null);
  const targetId = mode === "team" ? assignmentId : selectionId;

  const displayPartner =
    partnerName ||
    (mode === "team"
      ? role === "client"
        ? "Team Leader"
        : "Client"
      : role === "client"
        ? "Assigned Freelancer"
        : "Client");

  const resolvedPartnerRole =
    partnerRoleLabel ||
    (mode === "team"
      ? role === "client"
        ? "Team Leader · Primary Contact"
        : "Client"
      : role === "client"
        ? "Freelancer"
        : "Client");

  const loadThread = useCallback(
    async ({ reset = false } = {}) => {
      if (!open || !targetId) return;
      const seq = ++reqSeqRef.current;
      if (reset) {
        setMessages([]);
        setAttachments([]);
        setError("");
        setLoading(true);
      }
      try {
        const token = await getAccessToken();
        if (!token || seq !== reqSeqRef.current) return;

        if (mode === "team") {
          const mRes = await listTeamClientMessages(targetId, token);
          if (seq !== reqSeqRef.current) return;
          if (!mRes.ok) {
            setError(mRes.error || "Unable to load client-team conversation.");
          } else if (Array.isArray(mRes.data?.messages)) {
            setMessages(mRes.data.messages);
          }
          setAttachments([]);
        } else {
          const [mRes, aRes] = await Promise.all([
            listProjectMessages(targetId, token),
            listSelectionAttachments(targetId, token),
          ]);
          if (seq !== reqSeqRef.current) return;
          if (!mRes.ok) {
            setError(mRes.error || "Unable to load project messages.");
          } else if (Array.isArray(mRes.data?.messages)) {
            setMessages(mRes.data.messages);
          }
          if (aRes.ok && Array.isArray(aRes.data?.attachments)) {
            setAttachments(aRes.data.attachments);
          }
          // Mark partner messages read inside this exact project channel.
          await markMessagesRead(targetId, token);
          if (onUpdated && seq === reqSeqRef.current) {
            onUpdated();
          }
        }
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [open, targetId, mode, getAccessToken, onUpdated]
  );

  useEffect(() => {
    if (open && targetId) {
      loadThread({ reset: true });
    }
  }, [open, targetId, loadThread]);

  // Body scroll lock & Escape handler while open.
  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  // Auto-scroll to newest message when messages change.
  useEffect(() => {
    if (open && messages.length > 0 && scrollEndRef.current) {
      scrollEndRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [open, messages.length]);

  // Strictly scoped Supabase Realtime subscription for this exact project channel.
  useEffect(() => {
    if (!open || !targetId) {
      setRealtimeLive(false);
      return undefined;
    }
    let channel;
    try {
      const supabase = createClient();
      const table = mode === "team" ? "team_client_messages" : "project_messages";
      const filterCol = mode === "team" ? "assignment_id" : "selection_id";
      channel = supabase
        .channel(`drawer-${table}-${targetId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table,
            filter: `${filterCol}=eq.${targetId}`,
          },
          (payload) => {
            const row = payload?.new;
            if (!row || String(row[filterCol]) !== String(targetId)) return;
            setMessages((prev) => (prev.some((m) => m.id === row.id) ? prev : [...prev, row]));
            if (mode !== "team" && row.sender_user_id !== user?.id) {
              getAccessToken().then((tk) => {
                if (tk) {
                  markMessagesRead(targetId, tk).then(() => {
                    onUpdated?.();
                  });
                }
              });
            }
          }
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table,
            filter: `${filterCol}=eq.${targetId}`,
          },
          (payload) => {
            const row = payload?.new;
            if (!row || String(row[filterCol]) !== String(targetId)) return;
            setMessages((prev) => prev.map((m) => (m.id === row.id ? { ...m, ...row } : m)));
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
      setRealtimeLive(false);
    };
  }, [open, targetId, mode, user?.id, getAccessToken, onUpdated]);

  const handleSend = async (e) => {
    e?.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || !targetId || sending) return;
    setSending(true);
    setError("");
    try {
      const token = await getAccessToken();
      if (!token) {
        setError("Session expired. Please sign in again.");
        return;
      }
      const res =
        mode === "team"
          ? await sendTeamClientMessage(targetId, cleaned, token)
          : await sendProjectMessage(targetId, cleaned, token);
      if (!res.ok) {
        setError(res.error || "Unable to send message.");
        notify?.("error", res.error || "Unable to send message.");
        return;
      }
      setDraft("");
      if (res.data?.message?.id) {
        setMessages((prev) =>
          prev.some((m) => m.id === res.data.message.id) ? prev : [...prev, res.data.message]
        );
      } else {
        await loadThread();
      }
      onUpdated?.();
    } finally {
      setSending(false);
    }
  };

  const handleUpload = async (file) => {
    if (!file || !selectionId || mode === "team") return;
    if (file.size > 10 * 1024 * 1024) {
      setError("Attachment exceeds the 10 MB file size limit.");
      return;
    }
    setUploading(true);
    setUploadLabel(`Uploading ${file.name}…`);
    setError("");
    try {
      const token = await getAccessToken();
      if (!token) {
        setError("Session expired. Please sign in again.");
        return;
      }
      const res = await uploadSelectionAttachment(selectionId, file, token);
      if (!res.ok) {
        setError(res.error || "File upload failed.");
        notify?.("error", res.error || "File upload failed.");
        return;
      }
      notify?.("success", "File shared privately inside this project conversation.");
      await loadThread();
    } finally {
      setUploading(false);
      setUploadLabel("");
    }
  };

  const handleDownload = async (attachmentId) => {
    if (!attachmentId || downloadingId) return;
    setDownloadingId(attachmentId);
    setError("");
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await getAttachmentDownloadUrl(attachmentId, token);
      if (!res.ok || !res.data?.signed_url) {
        setError(res.error || "Unable to generate signed download link.");
        return;
      }
      window.open(res.data.signed_url, "_blank", "noopener,noreferrer");
    } finally {
      setDownloadingId(null);
    }
  };

  const handleComposerKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="ws-chat-drawer-root" role="dialog" aria-modal="true" aria-label={`Chat for ${projectTitle}`}>
          <motion.div
            key="ws-chat-backdrop"
            className="ws-chat-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            aria-hidden="true"
          />

          <motion.aside
            key="ws-chat-panel"
            className="ws-chat-drawer"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
          >
            {/* Header */}
            <header className="ws-chat-drawer__head">
              <div className="ws-chat-drawer__identity">
                <span className="ws-chat-avatar" aria-hidden="true">
                  {getParticipantInitials(displayPartner)}
                </span>
                <div style={{ minWidth: 0 }}>
                  <h2 className="ws-chat-drawer__project">{projectTitle}</h2>
                  <p className="ws-chat-drawer__partner">
                    <span>{displayPartner}</span>
                    <span aria-hidden="true">·</span>
                    <span>{resolvedPartnerRole}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={onClose}
                aria-label="Close project chat"
              >
                <X size={18} />
              </button>
            </header>

            <div className="ws-chat-drawer__status-bar">
              <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", flexWrap: "wrap" }}>
                {workflowStatus && (
                  <StatusBadge
                    label={workflowStatus}
                    variant={statusVariant(workflowStatus)}
                    className="status-badge--compact"
                  />
                )}
                <span className={`ws-chat-live ${realtimeLive ? "is-live" : ""}`}>
                  <Radio size={11} aria-hidden="true" />
                  <span>{realtimeLive ? "Realtime Live" : "Sync Ready"}</span>
                </span>
              </div>
              <span className="ws-chat-security-tag">
                <Lock size={11} aria-hidden="true" />
                <span>{mode === "team" ? "Client ↔ Leader Only" : "Private Project Channel"}</span>
              </span>
            </div>

            {mode === "team" && (
              <div className="ws-chat-banner">
                <ShieldCheck size={14} aria-hidden="true" />
                <span>
                  Client-facing channel with the Team Leader. Internal team discussions and internal team files remain completely private.
                </span>
              </div>
            )}

            {acceptanceNote && (
              <div className="ws-chat-banner ws-chat-banner--accent">
                <span>
                  <strong>Acceptance note:</strong> {acceptanceNote}
                </span>
              </div>
            )}

            {error && (
              <div className="notice-box notice-box--error" style={{ margin: "0.75rem 1rem 0" }} role="alert">
                <p>{error}</p>
              </div>
            )}

            {/* Messages */}
            <div className="ws-chat-drawer__messages" aria-live="polite">
              {loading ? (
                <div className="ws-chat-empty">Loading project conversation…</div>
              ) : messages.length === 0 ? (
                <div className="ws-chat-empty">
                  <div className="empty-state__icon">
                    <MessageSquare size={22} />
                  </div>
                  <h3>No messages yet</h3>
                  <p>
                    Start the conversation with <strong>{displayPartner}</strong> for{" "}
                    <strong>{projectTitle}</strong>. Messages stay strictly scoped to this project.
                  </p>
                </div>
              ) : (
                messages.map((m) => {
                  const isMine = String(m.sender_user_id) === String(user?.id);
                  const senderName = isMine
                    ? "You"
                    : m.sender_name || `${displayPartner} · ${String(m.sender_role || "").replace("_", " ")}`;
                  return (
                    <div
                      key={m.id}
                      className={`wsc-bubble ${isMine ? "wsc-bubble--mine" : ""}`}
                    >
                      <strong className="ws-chat-bubble__sender">{senderName}</strong>
                      <p className="ws-chat-bubble__body">{m.body}</p>
                      <span className="wsc-bubble__meta">
                        <span>{m.created_at ? new Date(m.created_at).toLocaleString() : ""}</span>
                        {isMine && mode !== "team" && (
                          <span className="ws-chat-receipt">
                            {m.read_at ? (
                              <>
                                <CheckCheck size={12} aria-hidden="true" /> Read
                              </>
                            ) : (
                              <>
                                <Check size={12} aria-hidden="true" /> Sent
                              </>
                            )}
                          </span>
                        )}
                      </span>
                    </div>
                  );
                })
              )}
              <div ref={scrollEndRef} />
            </div>

            {/* Project Shared Files (individual selections use private project-attachments bucket) */}
            {mode !== "team" && (
              <div className="ws-chat-files">
                <div className="ws-chat-files__head">
                  <span className="ws-chat-files__label">
                    <FileText size={12} aria-hidden="true" />
                    <span>Shared Project Files ({attachments.length})</span>
                  </span>
                  {uploading && (
                    <span className="ws-chat-files__progress">{uploadLabel}</span>
                  )}
                </div>
                {attachments.length === 0 ? (
                  <p className="ws-chat-files__empty">
                    No files shared yet. Attach PDF, images, text, CSV, or ZIP (max 10 MB, private signed links).
                  </p>
                ) : (
                  <div className="ws-chat-files__list">
                    {attachments.map((att) => {
                      const isMineFile = att.uploader_role === role;
                      return (
                        <button
                          key={att.id}
                          type="button"
                          className="btn btn--secondary btn--sm ws-chat-file-chip"
                          disabled={downloadingId === att.id}
                          onClick={() => handleDownload(att.id)}
                          title={`Download ${att.original_filename} (60s signed link)`}
                        >
                          <Download size={12} aria-hidden="true" />
                          <span className="ws-chat-file-chip__name">{att.original_filename}</span>
                          <span className="ws-chat-file-chip__meta">
                            {formatFileSize(att.file_size_bytes)} · {isMineFile ? "You" : displayPartner}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Composer */}
            <form className="ws-chat-composer" onSubmit={handleSend}>
              {mode !== "team" && (
                <label
                  className={`icon-btn ws-chat-attach-btn ${uploading ? "is-busy" : ""}`}
                  title="Attach file (max 10 MB, private storage)"
                  aria-label="Attach project file"
                >
                  <Paperclip size={16} />
                  <input
                    type="file"
                    accept={ALLOWED_ACCEPT}
                    hidden
                    disabled={uploading}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      handleUpload(f);
                    }}
                  />
                </label>
              )}
              <textarea
                rows={1}
                className="ws-chat-composer__input"
                maxLength={2000}
                placeholder={`Message ${displayPartner}… (Enter to send, Shift+Enter for new line)`}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleComposerKeyDown}
                disabled={sending}
                aria-label="Project message"
              />
              <button
                type="submit"
                className="btn btn--primary btn--sm ws-chat-send-btn"
                disabled={sending || !draft.trim()}
              >
                <Send size={14} aria-hidden="true" />
                <span>{sending ? "Sending…" : "Send"}</span>
              </button>
            </form>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
