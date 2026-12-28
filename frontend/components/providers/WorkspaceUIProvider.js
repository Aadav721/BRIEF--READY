"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { checkBackendHealth } from "@/lib/api";
import { listNotifications } from "@/lib/collabApi";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/components/providers/AuthProvider";

const WorkspaceUIContext = createContext(null);

export function WorkspaceUIProvider({ children }) {
  const { user, platformProfile, getAccessToken } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [apiState, setApiState] = useState("connecting");
  const [unreadCount, setUnreadCount] = useState(0);
  const sidebarScrollTopRef = useRef(0);
  const lastUserIdRef = useRef(null);
  const healthCheckedRef = useRef(false);
  const accountRole = platformProfile?.account_role ?? null;
  const userId = user?.id ?? null;

  // Restore sidebar collapsed state once on app mount (supports both legacy and workspace keys).
  useEffect(() => {
    try {
      const saved =
        window.localStorage.getItem("br_ws_collapsed") ??
        window.localStorage.getItem("br_sidebar_collapsed");
      if (saved === "1") {
        setCollapsed(true);
      }
    } catch {
      // Ignore storage access errors.
    }
  }, []);

  // Reset sidebar scroll & unread badge strictly on sign-out or user switch — NEVER on normal route navigation.
  useEffect(() => {
    const uid = userId;
    if (lastUserIdRef.current !== uid) {
      if (lastUserIdRef.current && lastUserIdRef.current !== uid) {
        sidebarScrollTopRef.current = 0;
      }
      if (!uid) {
        sidebarScrollTopRef.current = 0;
      }
      setUnreadCount(0);
      lastUserIdRef.current = uid;
    }
  }, [userId, accountRole]);

  const refreshUnreadCount = useCallback(async () => {
    if (!userId || (accountRole !== "client" && accountRole !== "freelancer")) {
      setUnreadCount(0);
      return;
    }
    const token = await getAccessToken();
    if (!token) return;
    const res = await listNotifications(token);
    if (res.ok && typeof res.data?.unread_count === "number") {
      setUnreadCount(res.data.unread_count);
    }
  }, [userId, accountRole, getAccessToken]);

  useEffect(() => {
    if (!userId || (accountRole !== "client" && accountRole !== "freelancer")) {
      setUnreadCount(0);
      return undefined;
    }
    refreshUnreadCount();
    let channel;
    try {
      const supabase = createClient();
      channel = supabase
        .channel(`ws-notif-badge-${userId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
          () => {
            refreshUnreadCount();
          }
        )
        .subscribe();
    } catch {
      // Ignore realtime initialization errors; manual/navigation sync still works.
    }
    return () => {
      if (channel) {
        try {
          createClient().removeChannel(channel);
        } catch {
          // Ignore cleanup errors.
        }
      }
    };
  }, [userId, accountRole, refreshUnreadCount]);

  // Run backend health check once per workspace session (deduplicated & cached inside api.js).
  useEffect(() => {
    if (healthCheckedRef.current) return undefined;
    healthCheckedRef.current = true;
    let active = true;
    checkBackendHealth({
      onRetry: () => {
        if (active) setApiState("connecting");
      },
    }).then((result) => {
      if (!active) return;
      setApiState(result.connected ? "connected" : "unavailable");
    });
    return () => {
      active = false;
    };
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("br_ws_collapsed", next ? "1" : "0");
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }, []);

  const saveSidebarScrollTop = useCallback((value) => {
    if (Number.isFinite(value) && value >= 0) {
      sidebarScrollTopRef.current = value;
    }
  }, []);

  const getSidebarScrollTop = useCallback(() => sidebarScrollTopRef.current, []);

  const value = useMemo(
    () => ({
      collapsed,
      toggleCollapsed,
      apiState,
      unreadCount,
      setUnreadCount,
      refreshUnreadCount,
      saveSidebarScrollTop,
      getSidebarScrollTop,
    }),
    [collapsed, toggleCollapsed, apiState, unreadCount, refreshUnreadCount, saveSidebarScrollTop, getSidebarScrollTop]
  );

  return (
    <WorkspaceUIContext.Provider value={value}>
      {children}
    </WorkspaceUIContext.Provider>
  );
}

export function useWorkspaceUI() {
  const ctx = useContext(WorkspaceUIContext);
  if (!ctx) {
    throw new Error("useWorkspaceUI must be used inside WorkspaceUIProvider.");
  }
  return ctx;
}
