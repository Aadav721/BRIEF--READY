"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  Edit3,
  FileText,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import RequirementSection from "@/components/analysis/RequirementSection";
import ClarificationQuestions from "@/components/analysis/ClarificationQuestions";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import OrbitalSculpture3D from "@/components/workspace/OrbitalSculpture3D";
import {
  AnimatedCounter,
  MagneticWrap,
} from "@/components/workspace/MotionPrimitives";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import {
  EXAMPLE_REQUEST_TEXT,
  SAMPLE_CLARIFICATION_QUESTIONS,
  SAMPLE_CONFIRMED_REQUIREMENTS,
  SAMPLE_MISSING_INFORMATION,
  SAMPLE_PREVIEW_SOURCE_LABEL,
  SAMPLE_UNCLEAR_REQUIREMENTS,
} from "@/lib/samplePreview";

export default function AnalysisWorkspace() {
  const {
    projectTitle,
    rawRequest,
    hasSessionDraft,
    analysisResult,
    analysisMode,
    setAnalysisMode,
    aiQuestions,
    customQuestions,
    addCustomQuestion,
    editQuestion,
    removeQuestion,
  } = useWorkspace();

  const [toast, setToast] = useState(null);
  const isSample = analysisMode === "sample";
  const isLiveAi = !isSample && Boolean(analysisResult);

  const showToast = useCallback((result) => {
    setToast({
      type: result.ok ? "success" : "error",
      message: result.message,
    });
    window.setTimeout(() => setToast(null), 2600);
  }, []);

  const confirmedItems = isSample
    ? SAMPLE_CONFIRMED_REQUIREMENTS
    : analysisResult?.confirmed_requirements ?? [];
  const unclearItems = isSample
    ? SAMPLE_UNCLEAR_REQUIREMENTS
    : analysisResult?.unclear_requirements ?? [];
  const missingItems = isSample
    ? SAMPLE_MISSING_INFORMATION
    : analysisResult?.missing_requirements ?? [];

  const totalItems = Math.max(1, confirmedItems.length + unclearItems.length + missingItems.length);
  const meta = analysisResult?.metadata;

  return (
    <div className="analysis-stack">
      {/* Split Intelligence Hero with Live Interconnected Neural Sphere */}
      <section className="wsc-hero wsc-hero--compact" aria-label="AI requirement intelligence overview">
        <div style={{ width: "100%" }}>
          <span className="wsc-eyebrow">
            <span className="wsc-eyebrow__dot" aria-hidden="true" />
            {isSample ? "Illustrative Layout Preview" : isLiveAi ? "Live AI Requirement Graph" : "Awaiting Analysis"}
          </span>
          <h2 className="wsc-hero__title">
            <AnimatedCounter value={confirmedItems.length} /> confirmed ·{" "}
            <em><AnimatedCounter value={unclearItems.length + missingItems.length} /> flagged</em>
          </h2>
          <p className="wsc-hero__copy">
            Node weights dynamically mirror your real classification balance: cyan for verbatim
            confirmed scope, amber for vague phrases, and rose for missing information.
          </p>

          <div className="wsc-dist-bar" style={{ marginTop: "1.1rem" }} role="img" aria-label="Requirement classification ratio">
            {confirmedItems.length > 0 && (
              <div className="wsc-dist-bar__seg" style={{ width: `${(confirmedItems.length / totalItems) * 100}%`, background: "#00d6c9" }} />
            )}
            {unclearItems.length > 0 && (
              <div className="wsc-dist-bar__seg" style={{ width: `${(unclearItems.length / totalItems) * 100}%`, background: "#f59e0b" }} />
            )}
            {missingItems.length > 0 && (
              <div className="wsc-dist-bar__seg" style={{ width: `${(missingItems.length / totalItems) * 100}%`, background: "#f43f5e" }} />
            )}
          </div>
          <div className="wsc-dist-legend">
            <span className="wsc-dist-legend__item"><span className="wsc-dist-legend__dot" style={{ background: "#00d6c9" }} />Confirmed ({confirmedItems.length})</span>
            <span className="wsc-dist-legend__item"><span className="wsc-dist-legend__dot" style={{ background: "#f59e0b" }} />Unclear ({unclearItems.length})</span>
            <span className="wsc-dist-legend__item"><span className="wsc-dist-legend__dot" style={{ background: "#f43f5e" }} />Missing ({missingItems.length})</span>
          </div>
        </div>

        <OrbitalSculpture3D
          variant="neural"
          size={215}
          confirmedCount={confirmedItems.length}
          unclearCount={unclearItems.length}
          missingCount={missingItems.length}
          label="Live Node Weights"
        />
      </section>

      <section className="mode-banner" aria-label="Analysis mode selection">
        <div className="mode-banner__info">
          <div className="mode-banner__title-row">
            {isSample ? (
              <StatusBadge label={SAMPLE_PREVIEW_SOURCE_LABEL} variant="accent" />
            ) : isLiveAi ? (
              <>
                <StatusBadge
                  label={`Live AI · ${meta.provider} / ${meta.model}`}
                  variant="confirmed"
                />
                {meta.excerpt_validation_passed && (
                  <StatusBadge
                    label="Excerpts Verified Verbatim"
                    variant="confirmed"
                    className="status-badge--compact"
                  />
                )}
              </>
            ) : (
              <StatusBadge label="No Live Analysis Run Yet" variant="neutral" />
            )}
          </div>

          <p className="mode-banner__text">
            {isSample
              ? `Showing an illustrative layout preview for the example request: "${EXAMPLE_REQUEST_TEXT}" This is static sample UI data—NOT live AI output for your text.`
              : isLiveAi
                ? `Structured analysis generated by ${meta.provider} (${meta.model}, prompt v${meta.prompt_version}). Every CONFIRMED and UNCLEAR excerpt matched your original request verbatim.`
                : "Submit a project request on the New Request page to run real AI requirement analysis via the FastAPI backend. No fabricated results are shown here."}
          </p>
        </div>

        <div className="mode-toggle" role="group" aria-label="Toggle live or sample preview mode">
          <button
            type="button"
            className={`mode-toggle__btn ${!isSample ? "is-active" : ""}`}
            onClick={() => setAnalysisMode("live")}
            style={{ position: "relative" }}
          >
            <span style={{ position: "relative", zIndex: 1 }}>
              {analysisResult ? "Live AI Analysis" : "Live Mode (Empty)"}
            </span>
          </button>
          <button
            type="button"
            className={`mode-toggle__btn ${isSample ? "is-active" : ""}`}
            onClick={() => setAnalysisMode("sample")}
            style={{ position: "relative" }}
          >
            <Sparkles size={14} />
            <span>Preview Sample Layout</span>
          </button>
        </div>
      </section>

      {isLiveAi && meta?.warnings?.length > 0 && (
        <div className="notice-box notice-box--info" role="status">
          <ShieldCheck size={16} />
          <p>{meta.warnings.join(" ")}</p>
        </div>
      )}

      <section className="card original-request-card" aria-labelledby="original-request-heading">
        <div className="card-header">
          <div>
            <h2 id="original-request-heading" className="card-title">
              Original Client Request
            </h2>
            <p className="card-subtitle">
              {isSample
                ? "Illustrative example request — separate from your live session."
                : projectTitle
                  ? `Project: ${projectTitle}`
                  : "Preserved verbatim throughout your workflow."}
            </p>
          </div>
          <Link href="/create" className="btn btn--secondary btn--sm">
            <Edit3 size={14} />
            <span>{!isSample && hasSessionDraft ? "Edit / Re-analyse" : "Add Request"}</span>
          </Link>
        </div>

        {isSample ? (
          <blockquote className="original-request-quote">{EXAMPLE_REQUEST_TEXT}</blockquote>
        ) : hasSessionDraft ? (
          <blockquote className="original-request-quote">{rawRequest}</blockquote>
        ) : (
          <div className="inline-empty">
            <AlertTriangle size={16} />
            <span>
              No client request submitted in this session yet.{" "}
              <Link href="/create" className="inline-link">
                Paste a project request
              </Link>{" "}
              to run real AI analysis.
            </span>
          </div>
        )}

        {isLiveAi && analysisResult?.project_summary && (
          <div className="analysis-summary-box">
            <span className="analysis-summary-box__label">AI Summary (strictly from request)</span>
            <p>{analysisResult.project_summary}</p>
          </div>
        )}
      </section>

      <motion.div
        className="analysis-sections-grid"
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <RequirementSection
          tone="confirmed"
          title="Confirmed Requirements"
          description="Explicitly stated by the client with a verified verbatim source excerpt."
          items={confirmedItems}
          emptyTitle={isLiveAi ? "No confirmed requirements detected." : "No confirmed requirements yet."}
          emptyDescription={
            isLiveAi
              ? "The AI did not classify any item as explicitly confirmed."
              : "Submit a request on the New Request page to populate verified explicit requirements."
          }
          isSample={isSample}
          isLiveAi={isLiveAi}
        />

        <RequirementSection
          tone="unclear"
          title="Unclear Requirements"
          description="Mentioned by the client but vague, ambiguous, or needing clarification."
          items={unclearItems}
          emptyTitle={isLiveAi ? "No unclear requirements detected." : "No unclear items analysed yet."}
          emptyDescription={
            isLiveAi
              ? "The AI did not flag any ambiguous phrases in this request."
              : "Vague terms (like “modern” or “quickly”) will be flagged here with an explanation of why clarification is needed."
          }
          isSample={isSample}
          isLiveAi={isLiveAi}
        />

        <RequirementSection
          tone="missing"
          title="Missing Information"
          description="Important deadlines, deliverables, responsibilities, or details omitted completely."
          items={missingItems}
          emptyTitle={isLiveAi ? "No missing details flagged." : "No missing details analysed yet."}
          emptyDescription={
            isLiveAi
              ? "No omitted requirements were flagged."
              : "Omitted deadlines, target audience, deliverables, and ownership details will be surfaced here—never invented as facts."
          }
          isSample={isSample}
          isLiveAi={isLiveAi}
        />
      </motion.div>

      <ClarificationQuestions
        aiQuestions={aiQuestions}
        sampleQuestions={SAMPLE_CLARIFICATION_QUESTIONS}
        customQuestions={customQuestions}
        isSampleMode={isSample}
        onAddQuestion={addCustomQuestion}
        onEditQuestion={editQuestion}
        onRemoveQuestion={removeQuestion}
        onCopyResult={showToast}
      />

      <div className="workspace-next-bar">
        <div className="workspace-next-bar__copy">
          <FileText size={18} />
          <div>
            <strong>Ready to review and edit your project brief?</strong>
            <p>
              {isLiveAi
                ? "Your live AI brief fields, deliverables, and clarifications are already populated in the editor."
                : "Organise confirmed items, track deliverables, and leave unresolved fields marked “To Be Confirmed.”"}
            </p>
          </div>
        </div>
        <MagneticWrap>
          <Link href="/brief" className="btn btn--primary">
            <span>Open Project Brief Editor</span>
            <ArrowRight size={16} />
          </Link>
        </MagneticWrap>
      </div>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
