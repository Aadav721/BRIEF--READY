"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  Sparkles,
  Trash2,
} from "lucide-react";
import OrbitalSculpture3D from "@/components/workspace/OrbitalSculpture3D";
import { MagneticWrap } from "@/components/workspace/MotionPrimitives";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { useAuth } from "@/components/providers/AuthProvider";
import { analyzeProjectRequest } from "@/lib/api";
import { EXAMPLE_REQUEST_TEXT } from "@/lib/samplePreview";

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
  const [progressStage, setProgressStage] = useState(0);

  const submittingRef = useRef(false);
  const abortControllerRef = useRef(null);

  useEffect(() => {
    if (!submitting) {
      setProgressStage(0);
      return undefined;
    }
    const t1 = window.setTimeout(() => setProgressStage(1), 1800);
    const t2 = window.setTimeout(() => setProgressStage(2), 4200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [submitting]);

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
    if (submittingRef.current) return;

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

      submitProjectRequest({ projectTitle: title, rawRequest: requestText });

      const response = await analyzeProjectRequest({
        originalRequest: requestText.trim(),
        projectTitle: title,
        accessToken,
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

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
    <div className="analysis-stack">
      <section className="wsc-hero wsc-hero--compact" aria-label="AI ingestion studio">
        <div>
          <span className="wsc-eyebrow">
            <span className="wsc-eyebrow__dot" aria-hidden="true" />
            Neural Requirement Intake
          </span>
          <h2 className="wsc-hero__title">
            {submitting ? <em>Decomposing your request…</em> : <>Feed raw context. Extract <em>proof.</em></>}
          </h2>
          <p className="wsc-hero__copy">
            Paste client emails, chat logs, or discovery notes below. BriefReady verifies every
            CONFIRMED and UNCLEAR excerpt verbatim before displaying results.
          </p>
        </div>

        <OrbitalSculpture3D
          variant="neural"
          size={190}
          processing={submitting}
          activeStage={progressStage}
          label={submitting ? `Stage ${progressStage + 1} / 3` : "Neural Ready"}
        />
      </section>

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
                style={{ fontFamily: "var(--ws-mono)" }}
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
              Your original text remains visible throughout Analysis and the Project Brief Editor.
            </p>

            {error && (
              <div id="request-error" className="form-error" role="alert">
                <AlertTriangle size={15} />
                <span>{error}</span>
              </div>
            )}
          </div>

          <AnimatePresence>
            {submitting && (
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8 }}
                className="wsc-ai-progress"
                role="status"
                aria-live="polite"
              >
                <div className="wsc-ai-progress__steps">
                  <strong style={{ fontFamily: "var(--ws-display)", color: "#6ef5eb" }}>
                    {progressStage === 0
                      ? "Stage 1/3 · Verifying session & submitting to FastAPI…"
                      : progressStage === 1
                        ? "Stage 2/3 · Classifying Confirmed, Unclear & Missing requirements…"
                        : "Stage 3/3 · Validating verbatim source excerpts against your input…"}
                  </strong>
                  <div className="wsc-ai-progress__bar" aria-hidden="true">
                    <div
                      className="wsc-ai-progress__fill"
                      style={{ width: progressStage === 0 ? "32%" : progressStage === 1 ? "68%" : "92%" }}
                    />
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="input-actions">
            <div className="input-actions__left">
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={handleLoadExample}
                disabled={submitting}
              >
                <Sparkles size={15} />
                <span>Example request</span>
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={handleClear}
                disabled={submitting || (!title && !requestText)}
              >
                <Trash2 size={15} />
                <span>Clear</span>
              </button>
            </div>

            <MagneticWrap>
              <button type="submit" className="btn btn--primary" disabled={submitting}>
                {submitting ? (
                  <>
                    <span className="btn-spinner" aria-hidden="true" />
                    <span>Analysing with AI...</span>
                  </>
                ) : (
                  <>
                    <span>Analyse Request</span>
                    <ArrowRight size={16} />
                  </>
                )}
              </button>
            </MagneticWrap>
          </div>

          <div className="notice-box notice-box--info">
            <Sparkles size={16} />
            <p>
              <strong>AI Verification Guarantee:</strong> Requests are sent to{" "}
              <code>POST /api/v1/analysis</code>. Every <em>CONFIRMED</em> and <em>UNCLEAR</em>{" "}
              quote is verified verbatim against your input before results are displayed.
            </p>
          </div>
        </form>

        <aside className="input-side">
          <div className="card">
            <h2 className="card-title">Classification Telemetry</h2>
            <p className="card-subtitle">
              Assumptions and guesses are never promoted into confirmed requirements.
            </p>

            <ul className="legend-list">
              <li className="legend-item">
                <span className="legend-item__icon legend-item__icon--confirmed">
                  <CheckCircle2 size={16} />
                </span>
                <div>
                  <strong style={{ color: "#6ef5eb" }}>CONFIRMED</strong>
                  <p>Explicitly stated by the client with a verbatim source excerpt.</p>
                </div>
              </li>
              <li className="legend-item">
                <span className="legend-item__icon legend-item__icon--unclear">
                  <AlertTriangle size={16} />
                </span>
                <div>
                  <strong style={{ color: "#fcd34d" }}>UNCLEAR</strong>
                  <p>Mentioned vaguely and requires further explanation before estimating.</p>
                </div>
              </li>
              <li className="legend-item">
                <span className="legend-item__icon legend-item__icon--missing">
                  <HelpCircle size={16} />
                </span>
                <div>
                  <strong style={{ color: "#fda4af" }}>MISSING</strong>
                  <p>Important scope details omitted completely from the request.</p>
                </div>
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
