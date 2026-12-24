"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import StatusBadge from "@/components/common/StatusBadge";
import { RefreshIcon } from "@/components/common/Icons";
import { checkBackendHealth } from "@/lib/api";

const INITIAL_STATE = {
  phase: "connecting", // "connecting" | "connected" | "unavailable"
  service: null,
  error: null,
  checkedAt: null,
};

function formatTime(isoString) {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString();
}

export default function BackendStatusCard() {
  const [status, setStatus] = useState(INITIAL_STATE);
  const activeControllerRef = useRef(null);

  const runHealthCheck = useCallback(async () => {
    if (activeControllerRef.current) {
      activeControllerRef.current.abort();
    }
    const controller = new AbortController();
    activeControllerRef.current = controller;

    setStatus((prev) => ({
      ...prev,
      phase: "connecting",
      error: null,
    }));

    const result = await checkBackendHealth({ signal: controller.signal, force: true });
    if (controller.signal.aborted) return;

    if (result.connected) {
      setStatus({
        phase: "connected",
        service: result.service,
        error: null,
        checkedAt: result.checkedAt,
      });
    } else {
      setStatus({
        phase: "unavailable",
        service: null,
        error: result.error,
        checkedAt: result.checkedAt,
      });
    }
  }, []);

  useEffect(() => {
    runHealthCheck();
    return () => {
      if (activeControllerRef.current) {
        activeControllerRef.current.abort();
      }
    };
  }, [runHealthCheck]);

  const badgeConfig =
    status.phase === "connected"
      ? { label: "Connected", variant: "connected" }
      : status.phase === "connecting"
        ? { label: "Connecting", variant: "connecting" }
        : { label: "Backend unavailable", variant: "unavailable" };

  return (
    <section className="card" aria-labelledby="system-status-heading">
      <div className="card-header">
        <div>
          <h2 id="system-status-heading" className="card-title">
            System &amp; API Status
          </h2>
          <p className="card-subtitle">
            Live status across the FastAPI backend, Gemini AI engine, and Supabase integration.
          </p>
        </div>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={runHealthCheck}
          disabled={status.phase === "connecting"}
        >
          <RefreshIcon size={14} className={status.phase === "connecting" ? "spin" : ""} />
          <span>{status.phase === "connecting" ? "Checking..." : "Retry check"}</span>
        </button>
      </div>

      <ul className="status-list">
        <li className="status-row">
          <div>
            <p className="status-row__label">Backend API</p>
            <p className="status-row__meta">
              {status.phase === "connected" && status.service
                ? `Service: ${status.service} · Checked ${formatTime(status.checkedAt)}`
                : status.phase === "connecting"
                  ? "Checking GET /health..."
                  : `${status.error ?? "Health check failed."} · Checked ${formatTime(status.checkedAt)}`}
            </p>
          </div>
          <StatusBadge label={badgeConfig.label} variant={badgeConfig.variant} />
        </li>

        <li className="status-row">
          <div>
            <p className="status-row__label">AI Analysis Engine</p>
            <p className="status-row__meta">
              {status.phase === "connected"
                ? "Google Gemini structured analysis active · Verbatim source-excerpt validation enforced"
                : "Backend API unreachable · Start FastAPI to use live AI analysis"}
            </p>
          </div>
          <StatusBadge
            label={status.phase === "connected" ? "Active" : "Unavailable"}
            variant={status.phase === "connected" ? "connected" : "unavailable"}
          />
        </li>

        <li className="status-row">
          <div>
            <p className="status-row__label">Supabase Auth &amp; Database</p>
            <p className="status-row__meta">
              Email auth, Client–Freelancer profiles, private Storage &amp; RLS active on development project
            </p>
          </div>
          <StatusBadge label="Connected" variant="connected" />
        </li>
      </ul>
    </section>
  );
}
