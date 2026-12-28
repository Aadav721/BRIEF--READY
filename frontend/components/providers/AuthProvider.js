"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createClient, isSupabaseClientConfigured } from "@/lib/supabase/client";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { getPlatformIdentity } from "@/lib/api";
import { shouldClearProfileOnError, shouldShowProfileLoading } from "@/lib/navigation";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const { clearWorkspace, bindDraftOwner } = useWorkspace();
  const [user, setUser] = useState(null);
  const [platformProfile, setPlatformProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState(null);
  const [loading, setLoading] = useState(true);
  const supabaseRef = useRef(null);
  const lastUserIdRef = useRef(null);
  const loadedProfileUserIdRef = useRef(null);
  const platformProfileRef = useRef(null);
  const profileInFlightRef = useRef(null);
  const configured = isSupabaseClientConfigured();

  const updatePlatformProfile = useCallback((nextProfile, ownerUserId = null) => {
    platformProfileRef.current = nextProfile;
    loadedProfileUserIdRef.current = nextProfile ? ownerUserId : null;
    setPlatformProfile(nextProfile);
  }, []);

  const loadPlatformProfile = useCallback(
    async (supabaseClient, targetUserId = null, { forceRefresh = false } = {}) => {
      if (profileInFlightRef.current && !forceRefresh) {
        return profileInFlightRef.current;
      }
      const client = supabaseClient ?? supabaseRef.current ?? createClient();
      if (!client) {
        updatePlatformProfile(null, null);
        setProfileError(null);
        return null;
      }

      const resolvedTargetId = targetUserId ?? lastUserIdRef.current;
      const showSpinner = shouldShowProfileLoading({
        loadedUserId: loadedProfileUserIdRef.current,
        nextUserId: resolvedTargetId,
        hasLoadedProfile: Boolean(platformProfileRef.current),
      });
      if (showSpinner) {
        setProfileLoading(true);
      }

      const task = (async () => {
        try {
          const { data } = await client.auth.getSession();
          const token = data?.session?.access_token;
          const sessionUserId = data?.session?.user?.id ?? resolvedTargetId;
          if (!token) {
            updatePlatformProfile(null, null);
            setProfileError(null);
            return null;
          }
          const res = await getPlatformIdentity(token);
          if (res.ok && res.data) {
            updatePlatformProfile(res.data, sessionUserId);
            setProfileError(null);
            return res.data;
          }

          // Only wipe an already-verified profile on definitive auth/missing-profile responses.
          // Transient network errors / 5xx cold-start timeouts must NEVER switch the sidebar to "Choose Role".
          const hasMatchingLoadedProfile =
            Boolean(platformProfileRef.current) &&
            loadedProfileUserIdRef.current === sessionUserId;
          if (shouldClearProfileOnError(res.status) || !hasMatchingLoadedProfile) {
            updatePlatformProfile(null, null);
            if (!shouldClearProfileOnError(res.status)) {
              setProfileError(res.error || "Unable to verify account permissions right now.");
            } else {
              setProfileError(null);
            }
          }
          return hasMatchingLoadedProfile && !shouldClearProfileOnError(res.status)
            ? platformProfileRef.current
            : null;
        } catch {
          const hasMatchingLoadedProfile =
            Boolean(platformProfileRef.current) &&
            loadedProfileUserIdRef.current === resolvedTargetId;
          if (!hasMatchingLoadedProfile) {
            updatePlatformProfile(null, null);
            setProfileError("Unable to reach the server to verify your workspace role.");
          }
          return hasMatchingLoadedProfile ? platformProfileRef.current : null;
        } finally {
          setProfileLoading(false);
          profileInFlightRef.current = null;
        }
      })();
      profileInFlightRef.current = task;
      return task;
    },
    [updatePlatformProfile]
  );

  useEffect(() => {
    if (!configured) {
      setLoading(false);
      return undefined;
    }

    const supabase = createClient();
    supabaseRef.current = supabase;
    if (!supabase) {
      setLoading(false);
      return undefined;
    }

    let active = true;

    const applyAuthenticatedUser = (nextUser, { isBackgroundEvent = false } = {}) => {
      if (!nextUser) {
        lastUserIdRef.current = null;
        setUser(null);
        setProfileError(null);
        updatePlatformProfile(null, null);
        clearWorkspace();
        return;
      }
      const isDifferentUser = Boolean(lastUserIdRef.current && lastUserIdRef.current !== nextUser.id);
      if (isDifferentUser) {
        clearWorkspace();
        updatePlatformProfile(null, null);
        setProfileError(null);
      }
      lastUserIdRef.current = nextUser.id;
      setUser(nextUser);
      bindDraftOwner(nextUser.id);

      // Avoid refetching profile on silent TOKEN_REFRESHED / USER_UPDATED when already verified for this user.
      const alreadyVerifiedSameUser =
        !isDifferentUser &&
        loadedProfileUserIdRef.current === nextUser.id &&
        Boolean(platformProfileRef.current);
      if (isBackgroundEvent && alreadyVerifiedSameUser) {
        return;
      }
      loadPlatformProfile(supabase, nextUser.id);
    };

    // Validate initial user identity against Supabase Auth server (never trust raw session alone).
    supabase.auth
      .getUser()
      .then(({ data, error }) => {
        if (!active) return;
        applyAuthenticatedUser(error || !data?.user ? null : data.user, { isBackgroundEvent: false });
      })
      .catch(() => {
        if (active) applyAuthenticatedUser(null, { isBackgroundEvent: false });
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      const nextUser = session?.user ?? null;
      if (event === "SIGNED_OUT" || !nextUser) {
        applyAuthenticatedUser(null, { isBackgroundEvent: false });
        return;
      }
      const isBackgroundEvent =
        event === "TOKEN_REFRESHED" ||
        event === "INITIAL_SESSION" ||
        event === "USER_UPDATED" ||
        (event === "SIGNED_IN" && lastUserIdRef.current === nextUser.id);
      applyAuthenticatedUser(nextUser, { isBackgroundEvent });
    });

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [configured, bindDraftOwner, clearWorkspace, loadPlatformProfile, updatePlatformProfile]);

  const getAccessToken = useCallback(async () => {
    const supabase = supabaseRef.current ?? createClient();
    if (!supabase) return null;
    const { data, error } = await supabase.auth.getSession();
    if (error || !data?.session?.access_token) {
      return null;
    }
    return data.session.access_token;
  }, []);

  const signOut = useCallback(async () => {
    const supabase = supabaseRef.current ?? createClient();
    try {
      if (supabase) {
        // Use local scope so signing out one visitor never revokes concurrent demo visitors' sessions.
        await supabase.auth.signOut({ scope: "local" });
      }
      if (typeof fetch === "function") {
        await fetch("/api/demo-auth", { method: "DELETE", credentials: "same-origin" }).catch(() => {});
      }
    } finally {
      lastUserIdRef.current = null;
      setUser(null);
      setProfileError(null);
      updatePlatformProfile(null, null);
      clearWorkspace();
    }
  }, [clearWorkspace, updatePlatformProfile]);

  const refreshPlatformProfile = useCallback(
    () => loadPlatformProfile(supabaseRef.current, lastUserIdRef.current, { forceRefresh: true }),
    [loadPlatformProfile]
  );

  const value = useMemo(
    () => ({
      user,
      platformProfile,
      profileLoading,
      profileError,
      loading,
      isConfigured: configured,
      getAccessToken,
      refreshPlatformProfile,
      signOut,
    }),
    [
      user,
      platformProfile,
      profileLoading,
      profileError,
      loading,
      configured,
      getAccessToken,
      refreshPlatformProfile,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return ctx;
}
