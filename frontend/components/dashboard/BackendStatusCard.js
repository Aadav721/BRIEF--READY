"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import StatusBadge from "@/components/common/StatusBadge";
import { RefreshIcon } from "@/components/common/Icons";
import { checkBackendHealth, getBackendHealthDetails } from "@/lib/api";
import { isSupabaseClientConfigured } from "@/lib/supabase/client";

const INITIAL_STATE = {
  phase: "connecting", // "connecting" | "waking" | "connected" | "unavailable"
  service: null,
  error: null,
  checkedAt: null,
  ai: null,
  supabaseBackend: null,
};

function formatTime(isoString) {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString();
}

export default function BackendStatusCard() {
  const [status, setStatus] = useState(INITIAL_STATE);
  const requestSeqRef = useRef(0);
  const clientSupabaseReady = isSupabaseClientConfigured();

  const runHealthCheck = useCallback(async ({ force = false } = {}) => {
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;

    setStatus((prev) => ({
      ...prev,
      phase: "connecting",
      error: null,
    }));

    const result = await checkBackendHealth({
      force,
      onRetry: () => {
        if (requestSeqRef.current !== seq) return;
        setStatus((prev) => ({
          ...prev,
          phase: "waking",
          error: null,
        }));
      },
    });
    if (requestSeqRef.current !== seq) return;

    if (!result.connected) {
      setStatus({
        phase: "unavailable",
        service: null,
        error: result.error,
        checkedAt: result.checkedAt,
        ai: null,
        supabaseBackend: null,
      });
      return;
    }

    const details = await getBackendHealthDetails({ force });
    if (requestSeqRef.current !== seq) return;

    setStatus({
      phase: "connected",
      service: result.service,
      error: null,
      checkedAt: result.checkedAt,
      ai: details.ok ? details.ai : null,
      supabaseBackend: details.ok ? details.supabase : null,
    });
  }, []);

  useEffect(() => {
    // Reuse any in-flight/cached probe initiated by WorkspaceShell on mount.
    runHealthCheck({ force: false });
    return () => {
      requestSeqRef.current += 1;
    };
  }, [runHealthCheck]);

  const backendBadge =
    status.phase === "connected"
      ? { label: "Connected", variant: "connected" }
      : status.phase === "waking"
        ? { label: "Waking server…", variant: "connecting" }
        : status.phase === "connecting"
          ? { label: "Connecting", variant: "connecting" }
          : { label: "Backend unavailable", variant: "unavailable" };

  const aiBadge =
    status.phase === "connecting" || status.phase === "waking"
      ? { label: "Checking", variant: "connecting" }
      : status.phase !== "connected"
        ? { label: "Status unknown", variant: "neutral" }
        : status.ai === null
          ? { label: "Configured", variant: "connected" }
          : status.ai.configured
            ? { label: "Active", variant: "connected" }
            : { label: "Not configured", variant: "unavailable" };

  const aiMeta =
    status.phase === "connecting" || status.phase === "waking"
      ? "Checking server-side AI provider configuration…"
      : status.phase !== "connected"
        ? "Cannot verify AI status while the backend API is waking or unreachable — this does not indicate Gemini is down."
        : status.ai === null
          ? "Backend connected; detailed AI status unavailable on this response."
          : status.ai.configured
            ? `Provider: ${status.ai.provider} · Structured analysis & verbatim excerpt checks active`
            : "Server-side AI credentials are not configured on the backend.";

  const supabaseHealthy =
    clientSupabaseReady &&
    (status.supabaseBackend === null || status.supabaseBackend.authConfigured);
  const supabaseBadge = supabaseHealthy
    ? { label: "Connected", variant: "connected" }
    : clientSupabaseReady
      ? { label: "Client only", variant: "connecting" }
      : { label: "Not configured", variant: "unavailable" };

  const supabaseMeta =
    status.phase === "connected" && status.supabaseBackend?.databaseConfigured
      ? "Email auth, Client–Freelancer profiles, private Storage & PostgreSQL RLS active"
      : clientSupabaseReady
        ? "Browser Auth active · Backend DB status will confirm once the API finishes connecting"
        : "Supabase client configuration is unavailable.";

  const checking = status.phase === "connecting" || status.phase === "waking";

  return (
    <section className="card" aria-labelledby="system-status-heading">
      <div className="card-header">
        <div>
          <h2 id="system-status-heading" className="card-title">
            System &amp; API Status
          </h2>
          <p className="card-subtitle">
            Independent live status across the FastAPI backend, AI engine, and Supabase.
          </p>
        </div>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={() => runHealthCheck({ force: true })}
          disabled={checking}
        >
          <RefreshIcon size={14} className={checking ? "spin" : ""} />
          <span>{checking ? "Checking..." : "Retry check"}</span>
        </button>
      </div>

      <ul className="status-list">
        <li className="status-row">
          <div>
            <p className="status-row__label">Backend API</p>
            <p className="status-row__meta">
              {status.phase === "connected" && status.service
                ? `Service: ${status.service} · Checked ${formatTime(status.checkedAt)}`
                : status.phase === "waking"
                  ? "Backend is waking up from idle sleep — retrying automatically (free-tier cold start can take ~50s)…"
                  : status.phase === "connecting"
                    ? "Checking GET /health..."
                    : `${status.error ?? "Health check failed."} · Checked ${formatTime(status.checkedAt)}`}
            </p>
          </div>
          <StatusBadge label={backendBadge.label} variant={backendBadge.variant} />
        </li>

        <li className="status-row">
          <div>
            <p className="status-row__label">AI Analysis Engine</p>
            <p className="status-row__meta">{aiMeta}</p>
          </div>
          <StatusBadge label={aiBadge.label} variant={aiBadge.variant} />
        </li>

        <li className="status-row">
          <div>
            <p className="status-row__label">Supabase Auth &amp; Database</p>
            <p className="status-row__meta">{supabaseMeta}</p>
          </div>
          <StatusBadge label={supabaseBadge.label} variant={supabaseBadge.variant} />
        </li>
      </ul>
    </section>
  );
}
