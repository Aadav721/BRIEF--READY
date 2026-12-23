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

    const result = await checkBackendHealth({ signal: controller.signal });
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
            Live verification against the Phase 1 FastAPI health endpoint (GET /health).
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
              Provider-agnostic interface prepared · Scheduled for Phase 3
            </p>
          </div>
          <StatusBadge label="Not connected" variant="neutral" />
        </li>

        <li className="status-row">
          <div>
            <p className="status-row__label">Supabase Database</p>
            <p className="status-row__meta">
              Schema plan prepared · Persistence scheduled for Phase 4
            </p>
          </div>
          <StatusBadge label="Not connected" variant="neutral" />
        </li>
      </ul>
    </section>
  );
}
