"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { useAuth } from "@/components/providers/AuthProvider";
import { analyzeProjectRequest } from "@/lib/api";
import { EXAMPLE_REQUEST_TEXT } from "@/lib/samplePreview";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  HelpCircleIcon,
  SparklesIcon,
  TrashIcon,
} from "@/components/common/Icons";

const MIN_CHARS = 10;
const MAX_CHARS = 20000;

export default function ProjectInputForm() {
  const router = useRouter();
  const { getAccessToken } = useAuth();
  const {
    projectTitle,
    rawRequest,
    hydrated,
    submitProjectRequest,
    applyLiveAnalysis,
    clearProjectRequest,
  } = useWorkspace();

  const [title, setTitle] = useState("");
  const [requestText, setRequestText] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submittingRef = useRef(false);
  const abortControllerRef = useRef(null);

  useEffect(() => {
    if (!hydrated) return;
    if (!requestText && rawRequest) setRequestText(rawRequest);
    if (!title && projectTitle) setTitle(projectTitle);
    // Sync only once when sessionStorage hydrates on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const charCount = requestText.length;
  const trimmedLength = requestText.trim().length;
  const isNearLimit = charCount > MAX_CHARS * 0.9;
  const isOverLimit = charCount > MAX_CHARS;

  const handleLoadExample = () => {
    setTitle("Client Website Request (Example)");
    setRequestText(EXAMPLE_REQUEST_TEXT);
    setError("");
  };

  const handleClear = () => {
    setTitle("");
    setRequestText("");
    setError("");
    clearProjectRequest();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    // Prevent accidental duplicate submissions.
    if (submittingRef.current) {
      return;
    }

    if (trimmedLength === 0) {
      setError("Please paste or enter a client project request before continuing.");
      return;
    }
    if (trimmedLength < MIN_CHARS) {
      setError(
        `Please enter at least ${MIN_CHARS} non-whitespace characters so requirements can be reviewed.`
      );
      return;
    }
    if (isOverLimit) {
      setError(
        `Project request exceeds the maximum limit of ${MAX_CHARS.toLocaleString()} characters.`
      );
      return;
    }

    setError("");
    setSubmitting(true);
    submittingRef.current = true;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const accessToken = await getAccessToken();
      if (!accessToken) {
        router.replace("/login?next=%2Fcreate&error=session_expired");
        return;
      }

      // Persist the original request only after confirming an active session token.
      submitProjectRequest({ projectTitle: title, rawRequest: requestText });

      const response = await analyzeProjectRequest({
        originalRequest: requestText.trim(),
        projectTitle: title,
        accessToken,
        signal: controller.signal,
      });

      if (controller.signal.aborted) {
        return;
      }

      if (response.status === 401) {
        router.replace("/login?next=%2Fcreate&error=session_expired");
        return;
      }

      if (response.status === 403) {
        setError(
          response.error ||
            "Brief generation and AI requirement analysis are restricted to Client accounts."
        );
        return;
      }

      if (!response.ok || !response.analysis) {
        setError(
          response.error ||
            "AI analysis failed. No sample or fabricated results were substituted."
        );
        return;
      }

      applyLiveAnalysis({
        projectTitle: title,
        analysis: response.analysis,
      });
      router.push("/analysis");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="input-layout">
      <form className="card input-card" onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label htmlFor="project-title" className="form-label">
            Project Title <span className="form-optional">(optional)</span>
          </label>
          <input
            id="project-title"
            type="text"
            className="text-input"
            maxLength={200}
            placeholder="e.g., Customer Portal & Checkout Website"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={submitting}
          />
        </div>

        <div className="form-group">
          <div className="form-label-row">
            <label htmlFor="client-request" className="form-label">
              Client Project Request <span className="form-required">*</span>
            </label>
            <span
              className={`char-counter ${isOverLimit ? "is-error" : isNearLimit ? "is-warn" : ""}`}
              aria-live="polite"
            >
              {charCount.toLocaleString()} / {MAX_CHARS.toLocaleString()}
            </span>
          </div>

          <textarea
            id="client-request"
            className={`text-area ${error ? "has-error" : ""}`}
            rows={10}
            placeholder="Paste the email, chat message, or project notes you received from your client..."
            value={requestText}
            onChange={(e) => {
              setRequestText(e.target.value);
              if (error) setError("");
            }}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "request-error" : "request-hint"}
            disabled={submitting}
          />

          <p id="request-hint" className="form-hint">
            Your original text stays visible throughout the Analysis and Project Brief workflow
            (stored in this browser session only until Phase 4 adds Supabase persistence).
          </p>

          {error && (
            <div id="request-error" className="form-error" role="alert">
              <AlertTriangleIcon size={15} />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="input-actions">
          <div className="input-actions__left">
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={handleLoadExample}
              disabled={submitting}
            >
              <SparklesIcon size={15} />
              <span>Example request</span>
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={handleClear}
              disabled={submitting || (!title && !requestText)}
            >
              <TrashIcon size={15} />
              <span>Clear</span>
            </button>
          </div>

          <button type="submit" className="btn btn--primary" disabled={submitting}>
            {submitting ? (
              <>
                <span className="btn-spinner" aria-hidden="true" />
                <span>Analysing with AI...</span>
              </>
            ) : (
              <>
                <span>Analyse Request</span>
                <ArrowRightIcon size={16} />
              </>
            )}
          </button>
        </div>

        <div className="notice-box notice-box--info">
          <SparklesIcon size={16} />
          <p>
            <strong>AI Verification Guarantee:</strong> Requests are sent to the FastAPI
            backend (<code>POST /api/v1/analysis</code>). Every <em>CONFIRMED</em> and{" "}
            <em>UNCLEAR</em> quote is verified verbatim against your input before results are
            shown. Always review the final brief before sharing with a client.
          </p>
        </div>
      </form>

      <aside className="input-side">
        <div className="card">
          <h2 className="card-title">How BriefReady Classifies Requests</h2>
          <p className="card-subtitle">
            Assumptions and guesses are never promoted into confirmed requirements.
          </p>

          <ul className="legend-list">
            <li className="legend-item">
              <span className="legend-item__icon legend-item__icon--confirmed">
                <CheckCircleIcon size={16} />
              </span>
              <div>
                <strong>CONFIRMED</strong>
                <p>Explicitly stated by the client with a verbatim source excerpt.</p>
              </div>
            </li>
            <li className="legend-item">
              <span className="legend-item__icon legend-item__icon--unclear">
                <AlertTriangleIcon size={16} />
              </span>
              <div>
                <strong>UNCLEAR</strong>
                <p>Mentioned vaguely and requires further explanation before estimating.</p>
              </div>
            </li>
            <li className="legend-item">
              <span className="legend-item__icon legend-item__icon--missing">
                <HelpCircleIcon size={16} />
              </span>
              <div>
                <strong>MISSING</strong>
                <p>Important scope details omitted completely from the request.</p>
              </div>
            </li>
          </ul>
        </div>
      </aside>
    </div>
  );
}
