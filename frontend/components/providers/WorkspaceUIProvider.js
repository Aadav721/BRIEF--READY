"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { checkBackendHealth } from "@/lib/api";
import { useAuth } from "@/components/providers/AuthProvider";

const WorkspaceUIContext = createContext(null);

export function WorkspaceUIProvider({ children }) {
  const { user, platformProfile } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [apiState, setApiState] = useState("connecting");
  const sidebarScrollTopRef = useRef(0);
  const lastUserIdRef = useRef(null);
  const healthCheckedRef = useRef(false);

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

  // Reset sidebar scroll strictly on sign-out or user switch — NEVER on normal route navigation.
  useEffect(() => {
    const uid = user?.id ?? null;
    if (lastUserIdRef.current !== uid) {
      if (lastUserIdRef.current && lastUserIdRef.current !== uid) {
        sidebarScrollTopRef.current = 0;
      }
      if (!uid) {
        sidebarScrollTopRef.current = 0;
      }
      lastUserIdRef.current = uid;
    }
  }, [user?.id, platformProfile?.account_role]);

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
      saveSidebarScrollTop,
      getSidebarScrollTop,
    }),
    [collapsed, toggleCollapsed, apiState, saveSidebarScrollTop, getSidebarScrollTop]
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
