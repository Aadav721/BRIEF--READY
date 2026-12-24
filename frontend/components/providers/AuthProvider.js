"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createClient, isSupabaseClientConfigured } from "@/lib/supabase/client";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";

import { getPlatformIdentity } from "@/lib/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const { clearWorkspace, bindDraftOwner } = useWorkspace();
  const [user, setUser] = useState(null);
  const [platformProfile, setPlatformProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const supabaseRef = useRef(null);
  const lastUserIdRef = useRef(null);
  const profileInFlightRef = useRef(null);
  const configured = isSupabaseClientConfigured();

  const loadPlatformProfile = useCallback(async (supabaseClient) => {
    if (profileInFlightRef.current) {
      return profileInFlightRef.current;
    }
    const client = supabaseClient ?? supabaseRef.current ?? createClient();
    if (!client) {
      setPlatformProfile(null);
      return null;
    }
    setProfileLoading(true);
    const task = (async () => {
      try {
        const { data } = await client.auth.getSession();
        const token = data?.session?.access_token;
        if (!token) {
          setPlatformProfile(null);
          return null;
        }
        const res = await getPlatformIdentity(token);
        if (res.ok && res.data) {
          setPlatformProfile(res.data);
          return res.data;
        }
        setPlatformProfile(null);
        return null;
      } catch {
        setPlatformProfile(null);
        return null;
      } finally {
        setProfileLoading(false);
        profileInFlightRef.current = null;
      }
    })();
    profileInFlightRef.current = task;
    return task;
  }, []);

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

    const applyAuthenticatedUser = (nextUser) => {
      if (!nextUser) {
        lastUserIdRef.current = null;
        setUser(null);
        setPlatformProfile(null);
        clearWorkspace();
        return;
      }
      if (lastUserIdRef.current && lastUserIdRef.current !== nextUser.id) {
        clearWorkspace();
        setPlatformProfile(null);
      }
      lastUserIdRef.current = nextUser.id;
      setUser(nextUser);
      bindDraftOwner(nextUser.id);
      loadPlatformProfile(supabase);
    };

    // Validate initial user identity against Supabase Auth server (never trust raw session alone).
    supabase.auth
      .getUser()
      .then(({ data, error }) => {
        if (!active) return;
        applyAuthenticatedUser(error || !data?.user ? null : data.user);
      })
      .catch(() => {
        if (active) applyAuthenticatedUser(null);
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
        applyAuthenticatedUser(null);
        return;
      }
      applyAuthenticatedUser(nextUser);
    });

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [configured, bindDraftOwner, clearWorkspace]);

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
        await supabase.auth.signOut();
      }
    } finally {
      setUser(null);
      setPlatformProfile(null);
      clearWorkspace();
    }
  }, [clearWorkspace]);

  const refreshPlatformProfile = useCallback(
    () => loadPlatformProfile(supabaseRef.current),
    [loadPlatformProfile]
  );

  const value = useMemo(
    () => ({
      user,
      platformProfile,
      profileLoading,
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
