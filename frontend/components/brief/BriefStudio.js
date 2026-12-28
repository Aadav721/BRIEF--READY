"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  PlusCircle,
  RefreshCw,
  Rocket,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import RequirementSection from "@/components/analysis/RequirementSection";
import ClarificationQuestions from "@/components/analysis/ClarificationQuestions";
import DeliverablesChecklist from "@/components/brief/DeliverablesChecklist";
import CopyButton from "@/components/common/CopyButton";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import OrbitalSculpture3D from "@/components/workspace/OrbitalSculpture3D";
import {
  AnimatedCounter,
  OrbitalProgressRing,
} from "@/components/workspace/MotionPrimitives";
import { useAuth } from "@/components/providers/AuthProvider";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import {
  analyzeProjectRequest,
  approveClientProjectBrief,
  createClientProject,
  listClientProjects,
  updateClientProject,
} from "@/lib/api";
import {
  buildBriefSnapshot,
  computeBriefCompleteness,
  formatBriefAsMarkdown,
  slugifyFilename,
  TBC,
} from "@/lib/briefFormatter";
import {
  EXAMPLE_REQUEST_TEXT,
  SAMPLE_CLARIFICATION_QUESTIONS,
  SAMPLE_CONFIRMED_REQUIREMENTS,
  SAMPLE_MISSING_INFORMATION,
  SAMPLE_PREVIEW_SOURCE_LABEL,
  SAMPLE_UNCLEAR_REQUIREMENTS,
} from "@/lib/samplePreview";

const MAX_REQUEST_CHARS = 20000;
const MIN_REQUEST_CHARS = 10;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function SectionHeading({ number, title, subtitle, badge = null }) {
  return (
    <div className="bs-section-head">
      <div>
        <span className="bs-section-eyebrow">Section {number}</span>
        <div className="req-section__title-row">
          <h2 className="bs-section-title">{title}</h2>
          {badge}
        </div>
        {subtitle && <p className="card-subtitle">{subtitle}</p>}
      </div>
    </div>
  );
}

function EditableListSection({
  id,
  title,
  subtitle,
  placeholder,
  emptyText,
  items = [],
  onAdd,
  onRemove,
  accentTone = "neutral",
  disabled = false,
}) {
  const [draft, setDraft] = useState("");

  const handleSubmit = (event) => {
    event.preventDefault();
    if (disabled || !draft.trim()) return;
    onAdd(draft.trim());
    setDraft("");
  };

  return (
    <section className="card" aria-labelledby={id}>
      <div className="card-header">
        <div>
          <div className="req-section__title-row">
            <h3 id={id} className="card-title">
              {title}
            </h3>
            <StatusBadge
              label={items.length === 0 ? TBC : `${items.length}`}
              variant={items.length === 0 ? "neutral" : accentTone}
              className="status-badge--compact"
            />
          </div>
          <p className="card-subtitle">{subtitle}</p>
        </div>
      </div>

      {!disabled && (
        <form className="inline-add-form" onSubmit={handleSubmit}>
          <input
            type="text"
            className="text-input"
            placeholder={placeholder}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label={`Add item to ${title}`}
          />
          <button type="submit" className="btn btn--secondary btn--sm">
            <PlusCircle size={15} />
            <span>Add</span>
          </button>
        </form>
      )}

      {items.length === 0 ? (
        <p className="tbc-line">{emptyText}</p>
      ) : (
        <ul className="brief-item-list">
          {items.map((item) => {
            const originClass =
              item.origin === "sample"
                ? "origin-tag--sample"
                : item.origin === "ai"
                  ? "origin-tag--ai"
                  : "origin-tag--user";
            const originLabel =
              item.origin === "sample"
                ? "Sample Preview"
                : item.origin === "ai"
                  ? "AI-suggested"
                  : "User-created";

            return (
              <li key={item.id} className="brief-item-row">
                <div className="brief-item-row__text">
                  <span>{item.text}</span>
                  <span className={`origin-tag ${originClass}`}>{originLabel}</span>
                </div>
                {!disabled && (
                  <button
                    type="button"
                    className="icon-btn icon-btn--danger"
                    onClick={() => onRemove(item.id)}
                    aria-label={`Remove ${item.text}`}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function BriefStudio() {
  const router = useRouter();
  const { getAccessToken } = useAuth();
  const {
    linkedProjectId,
    projectTitle,
    rawRequest,
    hasSessionDraft,
    analysisResult,
    analysisMode,
    aiQuestions,
    customQuestions,
    briefDraft,
    setAnalysisMode,
    applyLiveAnalysis,
    updateProjectTitle,
    updateRawRequest,
    setLinkedProjectId,
    updateBriefField,
    addBriefListItem,
    removeBriefListItem,
    addDeliverable,
    toggleDeliverable,
    editDeliverable,
    removeDeliverable,
    addCustomQuestion,
    editQuestion,
    removeQuestion,
    resetBriefDraft,
  } = useWorkspace();

  const [projects, setProjects] = useState([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [approving, setApproving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [actionError, setActionError] = useState("");
  const [toast, setToast] = useState(null);
  const [decisionDraft, setDecisionDraft] = useState("");

  const projectsFetchedRef = useRef(false);

  const isSample = analysisMode === "sample";
  const isLiveAi = !isSample && Boolean(analysisResult);

  const showToast = useCallback((result) => {
    setToast({
      type: result.ok ? "success" : "error",
      message: result.message,
    });
    window.setTimeout(() => setToast(null), 3000);
  }, []);

  // Load client projects ONCE so Save Draft / Approve Brief / Publish Project reuse real records.
  useEffect(() => {
    if (projectsFetchedRef.current) return;
    projectsFetchedRef.current = true;
    let active = true;
    (async () => {
      const token = await getAccessToken();
      if (!active || !token) {
        if (active) setProjectsLoaded(true);
        return;
      }
      const res = await listClientProjects(token);
      if (!active) return;
      if (res.ok && Array.isArray(res.data?.projects)) {
        setProjects(res.data.projects);
      }
      setProjectsLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, [getAccessToken]);

  const linkedProject = useMemo(
    () => projects.find((p) => p.id === linkedProjectId) || null,
    [projects, linkedProjectId]
  );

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

  const isRequestModifiedSinceAnalysis = Boolean(
    !isSample &&
      analysisResult?.original_request &&
      rawRequest.trim() !== analysisResult.original_request.trim()
  );

  // Filter out auto-duplicated [Missing]/[Unclear] rows when Section 02 already displays live analysis buckets.
  const manualPendingDecisions = useMemo(() => {
    const items = briefDraft.pendingClarifications || [];
    if (!isLiveAi) return items;
    return items.filter(
      (item) =>
        item.origin !== "ai" ||
        (!String(item.text || "").startsWith("[Missing]") &&
          !String(item.text || "").startsWith("[Unclear]"))
    );
  }, [briefDraft.pendingClarifications, isLiveAi]);

  const completeness = useMemo(
    () =>
      computeBriefCompleteness({
        projectTitle,
        briefDraft,
        confirmedCount: confirmedItems.length,
      }),
    [projectTitle, briefDraft, confirmedItems.length]
  );

  const validationWarnings = useMemo(() => {
    const warnings = [];
    if (isSample) {
      warnings.push(
        "Illustrative sample preview is active — Save Draft, Approve Brief, and Publish Project are disabled until you switch back to Live Mode."
      );
    }
    if (isRequestModifiedSinceAnalysis) {
      warnings.push(
        "The request text was edited after the last AI analysis. Click Regenerate Analysis to re-verify verbatim excerpts."
      );
    }
    if (isLiveAi && Array.isArray(meta?.warnings)) {
      warnings.push(...meta.warnings.filter(Boolean));
    }
    if (!isSample && (briefDraft.deliverables || []).length === 0) {
      warnings.push("No deliverables added yet — unresolved deliverables stay marked To Be Confirmed.");
    }
    if (!isSample && completeness.unresolvedFields.length > 0) {
      warnings.push(
        `${completeness.unresolvedFields.length} brief field(s) remain marked "${TBC}". Unknown information is never assumed.`
      );
    }
    return warnings;
  }, [isSample, isRequestModifiedSinceAnalysis, isLiveAi, meta, briefDraft.deliverables, completeness.unresolvedFields.length]);

  const markdownBrief = useMemo(
    () =>
      formatBriefAsMarkdown({
        projectTitle,
        rawRequest: isSample ? EXAMPLE_REQUEST_TEXT : rawRequest,
        briefDraft,
        isSamplePreview: isSample || briefDraft.isSampleLoaded,
        isAiGenerated: !isSample && briefDraft.isAiGenerated,
        metadata: isSample ? null : analysisResult?.metadata,
      }),
    [projectTitle, rawRequest, briefDraft, isSample, analysisResult]
  );

  const handleDownloadMarkdown = () => {
    try {
      const blob = new Blob([markdownBrief], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = slugifyFilename(projectTitle);
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      showToast({ ok: true, message: "Exported project brief as Markdown (.md)." });
    } catch {
      showToast({ ok: false, message: "Unable to export Markdown file in this browser." });
    }
  };

  const handleRegenerateAnalysis = async () => {
    if (isSample || regenerating) return;
    const trimmed = rawRequest.trim();
    if (trimmed.length < MIN_REQUEST_CHARS) {
      setActionError(`Enter at least ${MIN_REQUEST_CHARS} characters in Section 01 before running AI analysis.`);
      return;
    }
    if (rawRequest.length > MAX_REQUEST_CHARS) {
      setActionError(`Project request exceeds ${MAX_REQUEST_CHARS.toLocaleString()} characters.`);
      return;
    }
    setActionError("");
    setRegenerating(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        router.replace("/login?next=%2Fbrief-studio&error=session_expired");
        return;
      }
      const response = await analyzeProjectRequest({
        originalRequest: trimmed,
        projectTitle,
        accessToken: token,
      });
      if (response.status === 401) {
        router.replace("/login?next=%2Fbrief-studio&error=session_expired");
        return;
      }
      if (response.status === 403) {
        setActionError(response.error || "AI requirement analysis is restricted to Client accounts.");
        return;
      }
      if (!response.ok || !response.analysis) {
        setActionError(response.error || "Unable to regenerate AI analysis. Your current draft was preserved.");
        return;
      }
      applyLiveAnalysis({ projectTitle, analysis: response.analysis });
      showToast({ ok: true, message: "AI requirement analysis regenerated and excerpts re-verified." });
    } finally {
      setRegenerating(false);
    }
  };

  const buildProjectPayload = () => {
    const cleanTitle = (projectTitle || analysisResult?.project_title || "Untitled Project").trim();
    const cleanDescription = (rawRequest || briefDraft.overview || "").trim();
    const rawDeadline = (briefDraft.deadline || "").trim();
    const isoDeadline = ISO_DATE_RE.test(rawDeadline) ? rawDeadline : null;
    const rawBudget = (briefDraft.budget || "").trim();
    const budgetNote = rawBudget && rawBudget.toLowerCase() !== TBC.toLowerCase() ? rawBudget.slice(0, 120) : "";

    return {
      title: cleanTitle.slice(0, 200),
      description: cleanDescription.slice(0, 20000),
      deliverables: (briefDraft.deliverables || []).slice(0, 50).map((d, idx) => ({
        id: d.id || `del-${Date.now()}-${idx}`,
        title: String(d.text || "").slice(0, 200),
        status: d.completed ? "completed" : "pending",
      })),
      deadline: isoDeadline,
      budget_note: budgetNote,
      brief_snapshot: buildBriefSnapshot({
        projectTitle: cleanTitle,
        rawRequest: cleanDescription,
        analysisResult,
        briefDraft,
      }),
    };
  };

  const handleSaveDraft = async () => {
    if (isSample || savingDraft) return;
    const payload = buildProjectPayload();
    if (payload.title.length < 2) {
      setActionError("Enter a project title (at least 2 characters) in Section 01 before saving.");
      return;
    }
    if (payload.description.length < 10) {
      setActionError("Enter a project request or overview (at least 10 characters) before saving a draft.");
      return;
    }
    setActionError("");
    setSavingDraft(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        router.replace("/login?next=%2Fbrief-studio&error=session_expired");
        return;
      }
      const res = linkedProject
        ? await updateClientProject(linkedProject.id, payload, token)
        : await createClientProject({ ...payload, status: "DRAFT" }, token);

      if (res.status === 401) {
        router.replace("/login?next=%2Fbrief-studio&error=session_expired");
        return;
      }
      if (!res.ok || !res.data?.project) {
        setActionError(res.error || "Unable to save project draft.");
        return;
      }
      const saved = res.data.project;
      setLinkedProjectId(saved.id);
      setProjects((prev) => {
        const exists = prev.some((p) => p.id === saved.id);
        return exists ? prev.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev];
      });
      showToast({
        ok: true,
        message: linkedProject ? "Project draft updated in Supabase." : "Draft saved as a Client Project.",
      });
    } finally {
      setSavingDraft(false);
    }
  };

  const handleApproveOrPublish = async (publishOpen) => {
    if (isSample || !linkedProject || approving || publishing) return;
    if (
      publishOpen &&
      !window.confirm(
        `Approve this brief and publish "${linkedProject.title}" as OPEN to eligible freelancers?`
      )
    ) {
      return;
    }
    setActionError("");
    if (publishOpen) setPublishing(true);
    else setApproving(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        router.replace("/login?next=%2Fbrief-studio&error=session_expired");
        return;
      }
      const snapshot = buildBriefSnapshot({
        projectTitle,
        rawRequest,
        analysisResult,
        briefDraft,
      });
      const res = await approveClientProjectBrief(
        linkedProject.id,
        { publish_open: publishOpen, approved_brief_snapshot: snapshot },
        token
      );
      if (res.status === 401) {
        router.replace("/login?next=%2Fbrief-studio&error=session_expired");
        return;
      }
      if (!res.ok) {
        setActionError(
          res.error || (publishOpen ? "Unable to publish project." : "Unable to approve brief.")
        );
        return;
      }
      const updated = res.data?.project;
      if (updated) {
        setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      } else {
        setProjects((prev) =>
          prev.map((p) =>
            p.id === linkedProject.id
              ? { ...p, brief_approved: true, status: publishOpen ? "OPEN" : p.status }
              : p
          )
        );
      }
      showToast({
        ok: true,
        message: publishOpen
          ? "Brief approved and project published to eligible freelancers."
          : "Brief approved. Project remains private until you publish it.",
      });
    } finally {
      setApproving(false);
      setPublishing(false);
    }
  };

  const handleReset = () => {
    if (
      !window.confirm(
        "Reset the structured brief draft back to empty To Be Confirmed defaults? Your saved Supabase projects remain untouched."
      )
    ) {
      return;
    }
    resetBriefDraft();
    setActionError("");
    showToast({ ok: true, message: "Brief draft reset to To Be Confirmed defaults." });
  };

  const handleAddDecision = (event) => {
    event.preventDefault();
    if (!decisionDraft.trim()) return;
    addBriefListItem("pendingClarifications", decisionDraft.trim());
    setDecisionDraft("");
  };

  return (
    <div className="brief-stack bs-studio">
      {/* Compact Unified Studio Masthead */}
      <section className="wsc-hero wsc-hero--compact" aria-label="Brief Studio summary">
        <div className="bs-masthead-main">
          <OrbitalProgressRing
            percent={completeness.percent}
            size={84}
            stroke={7}
            sublabel="DEFINED"
          />
          <div style={{ flex: 1, minWidth: "220px" }}>
            <span className="wsc-eyebrow">
              <span className="wsc-eyebrow__dot" aria-hidden="true" />
              {isSample
                ? "Illustrative Sample Preview"
                : isLiveAi
                  ? "Live AI Brief Studio"
                  : "Unified Draft Workspace"}
            </span>
            <h2 className="wsc-hero__title" style={{ fontSize: "clamp(1.35rem, 2.4vw, 1.9rem)" }}>
              <AnimatedCounter value={confirmedItems.length} /> confirmed ·{" "}
              <em>
                <AnimatedCounter value={unclearItems.length + missingItems.length} /> flagged
              </em>
            </h2>
            <p className="wsc-hero__copy">
              One continuous workspace from verbatim client request and Gemini analysis through
              structured brief, validation, approval, and project publishing.
            </p>
            <div
              className="wsc-dist-bar"
              style={{ marginTop: "0.9rem" }}
              role="img"
              aria-label="Requirement classification ratio"
            >
              {confirmedItems.length > 0 && (
                <div
                  className="wsc-dist-bar__seg"
                  style={{ width: `${(confirmedItems.length / totalItems) * 100}%`, background: "#00d6c9" }}
                />
              )}
              {unclearItems.length > 0 && (
                <div
                  className="wsc-dist-bar__seg"
                  style={{ width: `${(unclearItems.length / totalItems) * 100}%`, background: "#f59e0b" }}
                />
              )}
              {missingItems.length > 0 && (
                <div
                  className="wsc-dist-bar__seg"
                  style={{ width: `${(missingItems.length / totalItems) * 100}%`, background: "#f43f5e" }}
                />
              )}
            </div>
            <div className="wsc-dist-legend">
              <span className="wsc-dist-legend__item">
                <span className="wsc-dist-legend__dot" style={{ background: "#00d6c9" }} />
                Confirmed ({confirmedItems.length})
              </span>
              <span className="wsc-dist-legend__item">
                <span className="wsc-dist-legend__dot" style={{ background: "#f59e0b" }} />
                Unclear ({unclearItems.length})
              </span>
              <span className="wsc-dist-legend__item">
                <span className="wsc-dist-legend__dot" style={{ background: "#f43f5e" }} />
                Missing ({missingItems.length})
              </span>
            </div>
          </div>
        </div>
        <OrbitalSculpture3D
          variant="neural"
          size={180}
          confirmedCount={confirmedItems.length}
          unclearCount={unclearItems.length}
          missingCount={missingItems.length}
          label="Live Node Weights"
        />
      </section>

      {/* Single Mode Banner */}
      <section className="mode-banner" aria-label="Studio mode">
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
              ? `Viewing illustrative sample output for "${EXAMPLE_REQUEST_TEXT}". This is static preview data — NOT live AI output for your project.`
              : isLiveAi
                ? `Generated by ${meta.provider} (${meta.model}, prompt v${meta.prompt_version}). Unresolved items stay labelled "${TBC}".`
                : "Edit your draft below or submit a request via New Request to populate Gemini requirement classifications."}
          </p>
        </div>

        <div className="mode-toggle" role="group" aria-label="Toggle live or sample preview mode">
          <button
            type="button"
            className={`mode-toggle__btn ${!isSample ? "is-active" : ""}`}
            onClick={() => setAnalysisMode("live")}
          >
            <span>{analysisResult ? "Live Workspace" : "Live Draft"}</span>
          </button>
          <button
            type="button"
            className={`mode-toggle__btn ${isSample ? "is-active" : ""}`}
            onClick={() => setAnalysisMode("sample")}
          >
            <Sparkles size={14} />
            <span>Preview Sample</span>
          </button>
        </div>
      </section>

      {/* SECTION 01 — ORIGINAL CLIENT REQUEST */}
      <section id="section-01-request" className="bs-section" aria-label="Original Client Request">
        <SectionHeading
          number="01"
          title="Original Client Request"
          subtitle="Source wording and project title preserved verbatim throughout Brief Studio."
        />
        <div className="card">
          <div className="brief-form-grid">
            <div className="form-group brief-span-full">
              <label htmlFor="studio-title" className="form-label">
                Project Title
              </label>
              <input
                id="studio-title"
                type="text"
                className="text-input"
                placeholder={TBC}
                value={isSample ? "Sample Website Request (Preview)" : projectTitle}
                onChange={(e) => updateProjectTitle(e.target.value)}
                disabled={isSample}
              />
            </div>

            <div className="form-group brief-span-full">
              <div className="form-label-row">
                <label htmlFor="studio-raw-request" className="form-label">
                  Client Request Wording
                </label>
                {!isSample && (
                  <span className="char-counter" style={{ fontFamily: "var(--ws-mono)" }}>
                    {rawRequest.length.toLocaleString()} / {MAX_REQUEST_CHARS.toLocaleString()}
                  </span>
                )}
              </div>

              {isSample ? (
                <blockquote className="original-request-quote">{EXAMPLE_REQUEST_TEXT}</blockquote>
              ) : (
                <>
                  <textarea
                    id="studio-raw-request"
                    className="text-area"
                    rows={5}
                    placeholder="Paste or refine the original client request here — or start from New Request."
                    value={rawRequest}
                    onChange={(e) => updateRawRequest(e.target.value)}
                    maxLength={MAX_REQUEST_CHARS}
                  />
                  {!hasSessionDraft && (
                    <div className="inline-empty" style={{ marginTop: "0.65rem" }}>
                      <AlertTriangle size={15} />
                      <span>
                        No request submitted in this session yet.{" "}
                        <Link href="/create" className="inline-link">
                          Open New Request
                        </Link>{" "}
                        to run your first AI analysis.
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {isRequestModifiedSinceAnalysis && (
            <details className="bs-source-details">
              <summary>View verbatim source text from last AI analysis (modified since run)</summary>
              <blockquote className="original-request-quote">
                {analysisResult.original_request}
              </blockquote>
            </details>
          )}
        </div>
      </section>

      <hr className="bs-divider" />

      {/* SECTION 02 — AI REQUIREMENT ANALYSIS */}
      <section id="section-02-analysis" className="bs-section" aria-label="AI Requirement Analysis">
        <SectionHeading
          number="02"
          title="AI Requirement Analysis"
          subtitle="Evidence-backed classification of explicit facts, ambiguous phrases, missing details, and clarification questions."
        />

        {isLiveAi && analysisResult?.project_summary && (
          <div className="card analysis-summary-box" style={{ margin: 0 }}>
            <span className="analysis-summary-box__label">AI Summary (strictly from request)</span>
            <p>{analysisResult.project_summary}</p>
          </div>
        )}

        <motion.div
          className="analysis-sections-grid"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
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
                : "Run AI analysis from New Request or Section 05 to populate explicit requirements."
            }
            isSample={isSample}
            isLiveAi={isLiveAi}
          />
          <RequirementSection
            tone="unclear"
            title="Unclear Requirements"
            description="Mentioned vaguely and needing clarification before locking scope."
            items={unclearItems}
            emptyTitle={isLiveAi ? "No unclear requirements detected." : "No unclear items analysed yet."}
            emptyDescription={
              isLiveAi
                ? "The AI did not flag any ambiguous phrases in this request."
                : "Vague terms are surfaced here with an explanation of why clarification is needed."
            }
            isSample={isSample}
            isLiveAi={isLiveAi}
          />
          <RequirementSection
            tone="missing"
            title="Missing Information"
            description="Important deadlines, deliverables, or responsibilities omitted completely."
            items={missingItems}
            emptyTitle={isLiveAi ? "No missing details flagged." : "No missing details analysed yet."}
            emptyDescription={
              isLiveAi
                ? "No omitted requirements were flagged."
                : "Omitted scope items appear here — never invented as facts."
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
      </section>

      <hr className="bs-divider" />

      {/* SECTION 03 — STRUCTURED PROJECT BRIEF */}
      <section id="section-03-brief" className="bs-section" aria-label="Structured Project Brief">
        <SectionHeading
          number="03"
          title="Structured Project Brief"
          subtitle={`Edit every structured brief section directly. Unresolved fields remain explicitly labelled "${TBC}".`}
        />

        <div className="card">
          <div className="brief-form-grid">
            <div className="form-group">
              <label htmlFor="brief-overview" className="form-label">
                Project Overview
              </label>
              <textarea
                id="brief-overview"
                className="text-area"
                rows={4}
                placeholder={TBC}
                value={briefDraft.overview}
                onChange={(e) => updateBriefField("overview", e.target.value)}
                disabled={isSample}
              />
            </div>

            <div className="form-group">
              <label htmlFor="brief-objective" className="form-label">
                Objectives
              </label>
              <textarea
                id="brief-objective"
                className="text-area"
                rows={4}
                placeholder={TBC}
                value={briefDraft.objectives}
                onChange={(e) => updateBriefField("objectives", e.target.value)}
                disabled={isSample}
              />
            </div>

            <div className="form-group">
              <label htmlFor="brief-audience" className="form-label">
                Target Audience
              </label>
              <input
                id="brief-audience"
                type="text"
                className="text-input"
                placeholder={TBC}
                value={briefDraft.targetAudience ?? TBC}
                onChange={(e) => updateBriefField("targetAudience", e.target.value)}
                disabled={isSample}
              />
            </div>

            <div className="form-group">
              <label htmlFor="brief-deadline" className="form-label">
                Timeline &amp; Deadline
              </label>
              <input
                id="brief-deadline"
                type="text"
                className="text-input"
                placeholder="YYYY-MM-DD or To Be Confirmed"
                value={briefDraft.deadline ?? TBC}
                onChange={(e) => updateBriefField("deadline", e.target.value)}
                disabled={isSample}
              />
            </div>

            <div className="form-group">
              <label htmlFor="brief-budget" className="form-label">
                Budget <span className="form-optional">(optional)</span>
              </label>
              <input
                id="brief-budget"
                type="text"
                className="text-input"
                placeholder={TBC}
                value={briefDraft.budget ?? TBC}
                onChange={(e) => updateBriefField("budget", e.target.value)}
                disabled={isSample}
              />
            </div>

            <div className="form-group">
              <label htmlFor="brief-constraints" className="form-label">
                Constraints
              </label>
              <input
                id="brief-constraints"
                type="text"
                className="text-input"
                placeholder={TBC}
                value={briefDraft.constraints ?? TBC}
                onChange={(e) => updateBriefField("constraints", e.target.value)}
                disabled={isSample}
              />
            </div>

            <div className="form-group brief-span-full">
              <label htmlFor="brief-responsibilities" className="form-label">
                Responsibilities
              </label>
              <textarea
                id="brief-responsibilities"
                className="text-area"
                rows={2}
                placeholder={TBC}
                value={briefDraft.responsibilities ?? TBC}
                onChange={(e) => updateBriefField("responsibilities", e.target.value)}
                disabled={isSample}
              />
            </div>
          </div>
        </div>

        <EditableListSection
          id="features-heading"
          title="Required Pages & Features"
          subtitle="Specific screens, flows, and functional capabilities included in the build."
          placeholder="Add a page or feature..."
          emptyText={`${TBC} — no required pages or features listed yet.`}
          items={briefDraft.features}
          onAdd={(text) => addBriefListItem("features", text)}
          onRemove={(id) => removeBriefListItem("features", id)}
          accentTone="accent"
          disabled={isSample}
        />

        <EditableListSection
          id="scope-heading"
          title="Functional Requirements & Scope"
          subtitle="Explicitly agreed functional scope areas included in this project."
          placeholder="Add a functional requirement..."
          emptyText={`${TBC} — no functional scope items listed yet.`}
          items={briefDraft.scope}
          onAdd={(text) => addBriefListItem("scope", text)}
          onRemove={(id) => removeBriefListItem("scope", id)}
          accentTone="accent"
          disabled={isSample}
        />

        <EditableListSection
          id="technical-reqs-heading"
          title="Technical Requirements"
          subtitle="Stack preferences, integrations, hosting, security, or browser/device targets."
          placeholder="Add a technical requirement..."
          emptyText={`${TBC} — no technical requirements confirmed yet.`}
          items={briefDraft.technicalRequirements}
          onAdd={(text) => addBriefListItem("technicalRequirements", text)}
          onRemove={(id) => removeBriefListItem("technicalRequirements", id)}
          accentTone="confirmed"
          disabled={isSample}
        />

        <EditableListSection
          id="content-reqs-heading"
          title="Content Requirements"
          subtitle="Copy, brand assets, media, or documentation needed before launch."
          placeholder="Add a content requirement..."
          emptyText={`${TBC} — content ownership and assets are not confirmed yet.`}
          items={briefDraft.contentRequirements}
          onAdd={(text) => addBriefListItem("contentRequirements", text)}
          onRemove={(id) => removeBriefListItem("contentRequirements", id)}
          accentTone="neutral"
          disabled={isSample}
        />

        <DeliverablesChecklist
          items={briefDraft.deliverables}
          onAdd={addDeliverable}
          onToggle={toggleDeliverable}
          onEdit={editDeliverable}
          onRemove={removeDeliverable}
        />

        <EditableListSection
          id="acceptance-heading"
          title="Acceptance Criteria"
          subtitle="Measurable conditions confirming the work is ready for review and handoff."
          placeholder="Add an acceptance criterion..."
          emptyText={`${TBC} — acceptance criteria are not defined yet.`}
          items={briefDraft.acceptanceCriteria}
          onAdd={(text) => addBriefListItem("acceptanceCriteria", text)}
          onRemove={(id) => removeBriefListItem("acceptanceCriteria", id)}
          accentTone="confirmed"
          disabled={isSample}
        />

        <EditableListSection
          id="dependencies-heading"
          title="Dependencies"
          subtitle="External APIs, accounts, approvals, or client inputs required to stay on schedule."
          placeholder="Add a dependency..."
          emptyText={`${TBC} — no external dependencies logged yet.`}
          items={briefDraft.dependencies}
          onAdd={(text) => addBriefListItem("dependencies", text)}
          onRemove={(id) => removeBriefListItem("dependencies", id)}
          accentTone="unclear"
          disabled={isSample}
        />
      </section>

      <hr className="bs-divider" />

      {/* SECTION 04 — COMPLETENESS & VALIDATION */}
      <section id="section-04-validation" className="bs-section" aria-label="Completeness and Validation">
        <SectionHeading
          number="04"
          title="Completeness & Validation"
          subtitle={`Tracks verified fields versus unresolved "${TBC}" items. Missing details are never converted into assumed facts.`}
        />

        <div className="bs-validation-grid">
          <div className="card">
            <div className="bs-completeness-row">
              <OrbitalProgressRing
                percent={completeness.percent}
                size={84}
                stroke={7}
                sublabel="READY"
              />
              <div>
                <h3 className="card-title">
                  {completeness.doneCount} / {completeness.totalCount} Core Sections Defined
                </h3>
                <p className="card-subtitle">
                  Confirmed requirements verified: <strong>{confirmedItems.length}</strong> · Unresolved
                  fields: <strong>{completeness.unresolvedFields.length}</strong> · AI missing items:{" "}
                  <strong>{missingItems.length}</strong>
                </p>
              </div>
            </div>

            <div className="bs-check-grid" style={{ marginTop: "1rem" }}>
              {completeness.checks.map((item) => (
                <a key={item.key} href={item.anchor} className={`bs-status-chip ${item.done ? "is-done" : "is-tbc"}`}>
                  {item.done ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                  <span>{item.label}</span>
                  <small>{item.done ? "Defined" : TBC}</small>
                </a>
              ))}
            </div>
          </div>

          <div className="card analysis-stack">
            <div>
              <h3 className="card-title">Validation Warnings</h3>
              {validationWarnings.length === 0 ? (
                <p className="tbc-line" style={{ marginTop: "0.45rem" }}>
                  No validation warnings detected.
                </p>
              ) : (
                <ul className="plain-list" style={{ marginTop: "0.45rem" }}>
                  {validationWarnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h3 className="card-title">Missing Decisions &amp; Manual Notes ({manualPendingDecisions.length})</h3>
              <p className="card-subtitle">
                AI missing/unclear items are shown once in Section 02; log any extra decision notes here.
              </p>
              {!isSample && (
                <form className="inline-add-form" onSubmit={handleAddDecision} style={{ marginTop: "0.65rem" }}>
                  <input
                    type="text"
                    className="text-input"
                    placeholder="e.g., Confirm payment gateway selection"
                    value={decisionDraft}
                    onChange={(e) => setDecisionDraft(e.target.value)}
                    aria-label="Add missing decision note"
                  />
                  <button type="submit" className="btn btn--secondary btn--sm">
                    <PlusCircle size={15} />
                    <span>Add</span>
                  </button>
                </form>
              )}
              {manualPendingDecisions.length === 0 ? (
                <p className="tbc-line" style={{ marginTop: "0.5rem" }}>
                  {missingItems.length > 0
                    ? `${missingItems.length} AI-flagged missing item(s) tracked in Section 02.`
                    : `${TBC} — no extra missing decisions logged yet.`}
                </p>
              ) : (
                <ul className="brief-item-list" style={{ marginTop: "0.5rem" }}>
                  {manualPendingDecisions.map((item) => (
                    <li key={item.id} className="brief-item-row">
                      <span>{item.text}</span>
                      {!isSample && (
                        <button
                          type="button"
                          className="icon-btn icon-btn--danger"
                          onClick={() => removeBriefListItem("pendingClarifications", item.id)}
                          aria-label={`Remove ${item.text}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </section>

      <hr className="bs-divider" />

      {/* SECTION 05 — REVIEW & ACTIONS */}
      <section id="section-05-actions" className="bs-section" aria-label="Review and Actions">
        <SectionHeading
          number="05"
          title="Review & Actions"
          subtitle="Regenerate analysis, save your draft to Supabase, export or copy Markdown, approve the brief, or publish the project."
        />

        <div className="card analysis-stack">
          <div className="card-header" style={{ paddingBottom: "0.85rem", marginBottom: 0 }}>
            <div>
              <h3 className="card-title">Linked Client Project</h3>
              <p className="card-subtitle">
                {linkedProject
                  ? `Linked to "${linkedProject.title}" (${linkedProject.status}${linkedProject.brief_approved ? " · Brief Approved" : " · Pending Approval"})`
                  : "Saving a draft creates a private Client Project record in Supabase without publishing it."}
              </p>
            </div>
            {projectsLoaded && (
              <select
                className="select-input"
                style={{ maxWidth: "280px" }}
                value={linkedProjectId || ""}
                onChange={(e) => setLinkedProjectId(e.target.value)}
                aria-label="Link to Client Project"
                disabled={isSample}
              >
                <option value="">New draft project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.status})
                  </option>
                ))}
              </select>
            )}
          </div>

          {actionError && (
            <div className="notice-box notice-box--error" role="alert">
              <AlertTriangle size={16} />
              <p>{actionError}</p>
            </div>
          )}

          <div className="bs-actions-bar">
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={handleRegenerateAnalysis}
              disabled={isSample || regenerating}
            >
              <Sparkles size={14} />
              <span>{regenerating ? "Regenerating…" : "Regenerate Analysis"}</span>
            </button>

            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={handleSaveDraft}
              disabled={isSample || savingDraft}
            >
              <Save size={14} />
              <span>{savingDraft ? "Saving…" : "Save Draft"}</span>
            </button>

            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={handleDownloadMarkdown}
            >
              <Download size={14} />
              <span>Export Brief</span>
            </button>

            <CopyButton
              text={markdownBrief}
              label="Copy Brief"
              copiedLabel="Brief Copied"
              variant="secondary"
              onResult={showToast}
            />

            <button
              type="button"
              className="btn btn--ghost btn--sm brief-reset-btn"
              onClick={handleReset}
            >
              <RefreshCw size={14} />
              <span>Reset</span>
            </button>

            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => handleApproveOrPublish(false)}
              disabled={isSample || !linkedProject || approving || publishing}
              title={!linkedProject ? "Save Draft first to approve this brief." : undefined}
            >
              <ShieldCheck size={14} />
              <span>
                {approving
                  ? "Approving…"
                  : linkedProject?.brief_approved
                    ? "Brief Approved"
                    : "Approve Brief"}
              </span>
            </button>

            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => handleApproveOrPublish(true)}
              disabled={isSample || !linkedProject || approving || publishing}
              title={!linkedProject ? "Save Draft first to publish this project." : undefined}
            >
              <Rocket size={14} />
              <span>{publishing ? "Publishing…" : "Publish Project"}</span>
            </button>
          </div>

          {!linkedProject && !isSample && (
            <p className="card-subtitle">
              Tip: Click <strong>Save Draft</strong> to persist this brief as a private Client Project, then{" "}
              <strong>Approve Brief</strong> or <strong>Publish Project</strong>. You can also manage all saved projects in{" "}
              <Link href="/client/projects" className="inline-link">
                My Projects
              </Link>
              .
            </p>
          )}

          <details className="bs-source-details">
            <summary>
              <FileText size={14} style={{ display: "inline", verticalAlign: "-2px", marginRight: "0.35rem" }} />
              Preview Generated Markdown Output
            </summary>
            <pre className="markdown-preview" style={{ marginTop: "0.75rem" }}>
              {markdownBrief}
            </pre>
          </details>
        </div>
      </section>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
