"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import StatusBadge from "@/components/common/StatusBadge";
import { useAuth } from "@/components/providers/AuthProvider";
import { useWorkspaceUI } from "@/components/providers/WorkspaceUIProvider";
import { listNotifications, markAllNotificationsRead, markNotificationRead } from "@/lib/collabApi";
import { createClient } from "@/lib/supabase/client";

export default function NotificationsCenter() {
  const { user, getAccessToken } = useAuth();
  const { setUnreadCount } = useWorkspaceUI();
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) {
      setLoading(false);
      return;
    }
    const res = await listNotifications(token);
    if (res.ok) {
      const visible = (res.data?.notifications || []).filter((n) => {
        const cat = String(n.category || "").toLowerCase();
        const title = String(n.title || "").toLowerCase();
        const link = String(n.link_path || "").toLowerCase();
        return !cat.includes("milestone") && !cat.includes("dispute") && !link.includes("/milestones") && !link.includes("/disputes") && !title.includes("milestone") && !title.includes("dispute");
      });
      const nextUnread = visible.filter((n) => !n.is_read).length;
      setItems(visible);
      setUnread(nextUnread);
      setUnreadCount(nextUnread);
    }
    setLoading(false);
  }, [getAccessToken, setUnreadCount]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!user?.id) return;
    let channel;
    try {
      const supabase = createClient();
      channel = supabase
        .channel(`notif-${user.id}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` }, () => load())
        .subscribe();
    } catch {}
    return () => { if (channel) { try { createClient().removeChannel(channel); } catch {} } };
  }, [user?.id, load]);

  const handleRead = async (id) => {
    const token = await getAccessToken();
    if (!token) {
      setLoading(false);
      return;
    }
    await markNotificationRead(id, token);
    load();
  };

  const handleReadAll = async () => {
    const token = await getAccessToken();
    if (!token) {
      setLoading(false);
      return;
    }
    await markAllNotificationsRead(token);
    load();
  };

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Notifications ({unread} unread)</h2>
          <p className="card-subtitle">Invitations, responses, messages, meetings, approvals, and certificate reminders.</p>
        </div>
        {unread > 0 && (
          <button type="button" className="btn btn--secondary btn--sm" onClick={handleReadAll}>Mark All as Read</button>
        )}
      </div>
      {loading ? (
        <p className="card-subtitle">Loading notifications…</p>
      ) : items.length === 0 ? (
        <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No notifications yet. Activity alerts will appear here automatically.</p>
      ) : (
        <ul className="brief-item-list" style={{ marginTop: "0.75rem" }}>
          {items.map((n) => (
            <li key={n.id} className="brief-item-row">
              <div>
                <div className="req-section__title-row">
                  <strong>{n.title}</strong>
                  <StatusBadge label={n.category} variant={n.is_read ? "neutral" : "accent"} className="status-badge--compact" />
                </div>
                <p className="card-subtitle">{n.body}</p>
                <p className="card-subtitle">{new Date(n.created_at).toLocaleString()}</p>
              </div>
              <div className="platform-inline-actions">
                {n.link_path && <Link href={n.link_path} className="inline-link">Open →</Link>}
                {!n.is_read && <button type="button" className="btn btn--ghost btn--sm" onClick={() => handleRead(n.id)}>Mark Read</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
