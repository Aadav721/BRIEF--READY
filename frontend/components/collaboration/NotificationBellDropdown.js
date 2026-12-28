"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, Check, CheckCheck, ExternalLink, X } from "lucide-react";
import StatusBadge from "@/components/common/StatusBadge";
import { useAuth } from "@/components/providers/AuthProvider";
import { useWorkspaceUI } from "@/components/providers/WorkspaceUIProvider";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/collabApi";
import { formatUnreadBadge } from "@/lib/navigation";
import {
  isVisibleNotification,
  sanitizeNotificationLink,
} from "@/lib/projectChat";
import { createClient } from "@/lib/supabase/client";

const MAX_DROPDOWN_ITEMS = 12;

export default function NotificationBellDropdown({ accountRole }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, getAccessToken } = useAuth();
  const { unreadCount, setUnreadCount } = useWorkspaceUI();

  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState("");
  const containerRef = useRef(null);

  const notifPageHref =
    accountRole === "client"
      ? "/client/notifications"
      : accountRole === "freelancer"
        ? "/freelancer/notifications"
        : null;

  const badgeLabel = formatUnreadBadge(unreadCount);

  const loadNotifications = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await listNotifications(token);
      if (!res.ok) {
        setError(res.error || "Unable to load notifications right now.");
        return;
      }
      const visible = (res.data?.notifications || []).filter(isVisibleNotification);
      const nextUnread = visible.filter((n) => !n.is_read).length;
      setItems(visible);
      setUnreadCount(nextUnread);
    } finally {
      setLoading(false);
    }
  }, [getAccessToken, setUnreadCount]);

  // Close on navigation.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Load fresh notifications whenever opened.
  useEffect(() => {
    if (open) {
      loadNotifications();
    }
  }, [open, loadNotifications]);

  // Live Realtime updates while the dropdown is open.
  useEffect(() => {
    if (!open || !user?.id) return undefined;
    let channel;
    try {
      const supabase = createClient();
      channel = supabase
        .channel(`bell-notif-${user.id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${user.id}`,
          },
          () => {
            loadNotifications();
          }
        )
        .subscribe();
    } catch {
      // Manual refresh remains available.
    }
    return () => {
      if (channel) {
        try {
          createClient().removeChannel(channel);
        } catch {}
      }
    };
  }, [open, user?.id, loadNotifications]);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const handleMarkRead = async (notifId) => {
    if (!notifId || busyId) return;
    setBusyId(notifId);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await markNotificationRead(notifId, token);
      if (res.ok) {
        setItems((prev) => {
          const next = prev.map((n) => (n.id === notifId ? { ...n, is_read: true } : n));
          setUnreadCount(next.filter((n) => !n.is_read).length);
          return next;
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAll) return;
    setMarkingAll(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await markAllNotificationsRead(token);
      if (res.ok) {
        setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
        setUnreadCount(0);
      } else {
        setError(res.error || "Unable to mark notifications as read.");
      }
    } finally {
      setMarkingAll(false);
    }
  };

  const handleOpenNotification = async (notif) => {
    const safePath = sanitizeNotificationLink(notif?.link_path);
    if (!notif?.is_read && notif?.id) {
      await handleMarkRead(notif.id);
    }
    setOpen(false);
    if (safePath) {
      router.push(safePath);
    }
  };

  if (!notifPageHref) return null;

  const recentItems = items.slice(0, MAX_DROPDOWN_ITEMS);
  const localUnread = items.filter((n) => !n.is_read).length;
  const effectiveUnread = items.length > 0 ? localUnread : unreadCount;

  return (
    <div ref={containerRef} className="ws-notif-menu">
      <button
        type="button"
        className={`icon-btn ws-notif-link ${open ? "is-active" : ""}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"
        }
        title={
          unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"
        }
      >
        <Bell size={16} />
        {badgeLabel && (
          <span className="ws-notif-badge" aria-hidden="true">
            {badgeLabel}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            key="ws-notif-popover"
            role="dialog"
            aria-label="Recent notifications"
            className="ws-notif-panel"
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="ws-notif-panel__head">
              <div>
                <h2 className="ws-notif-panel__title">Notifications</h2>
                <p className="ws-notif-panel__sub">
                  {effectiveUnread > 0
                    ? `${effectiveUnread} unread alert${effectiveUnread === 1 ? "" : "s"}`
                    : "All caught up"}
                </p>
              </div>
              <div className="ws-notif-panel__head-actions">
                {effectiveUnread > 0 && (
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={handleMarkAllRead}
                    disabled={markingAll}
                  >
                    <CheckCheck size={13} />
                    <span>{markingAll ? "Marking…" : "Mark all read"}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setOpen(false)}
                  aria-label="Close notifications"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            <div className="ws-notif-panel__body">
              {error && (
                <div className="notice-box notice-box--error" style={{ margin: "0.75rem" }}>
                  <p>{error}</p>
                </div>
              )}

              {loading && items.length === 0 ? (
                <div className="ws-notif-panel__empty">Loading notifications…</div>
              ) : recentItems.length === 0 ? (
                <div className="ws-notif-panel__empty">
                  <Bell size={20} style={{ opacity: 0.55 }} aria-hidden="true" />
                  <p>No notifications yet.</p>
                  <span>Project acceptances, replies, meetings, and team updates appear here.</span>
                </div>
              ) : (
                <ul className="ws-notif-list">
                  {recentItems.map((n) => {
                    const safeLink = sanitizeNotificationLink(n.link_path);
                    return (
                      <li
                        key={n.id}
                        className={`ws-notif-item ${n.is_read ? "" : "is-unread"}`}
                      >
                        <div className="ws-notif-item__main">
                          <div className="ws-notif-item__top">
                            <span className="ws-notif-item__title">{n.title}</span>
                            <StatusBadge
                              label={n.category}
                              variant={n.is_read ? "neutral" : "accent"}
                              className="status-badge--compact"
                            />
                          </div>
                          {n.body && <p className="ws-notif-item__body">{n.body}</p>}
                          <div className="ws-notif-item__meta">
                            <span>{new Date(n.created_at).toLocaleString()}</span>
                            <div className="ws-notif-item__actions">
                              {safeLink && (
                                <button
                                  type="button"
                                  className="ws-notif-action-btn"
                                  onClick={() => handleOpenNotification(n)}
                                >
                                  <span>Open</span>
                                  <ExternalLink size={11} aria-hidden="true" />
                                </button>
                              )}
                              {!n.is_read && (
                                <button
                                  type="button"
                                  className="ws-notif-action-btn"
                                  disabled={busyId === n.id}
                                  onClick={() => handleMarkRead(n.id)}
                                >
                                  <Check size={11} aria-hidden="true" />
                                  <span>{busyId === n.id ? "…" : "Mark read"}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="ws-notif-panel__foot">
              <Link
                href={notifPageHref}
                className="inline-link"
                onClick={() => setOpen(false)}
              >
                View all notifications →
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
