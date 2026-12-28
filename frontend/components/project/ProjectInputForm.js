"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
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
import { OrbitalProgressRing } from "@/components/workspace/MotionPrimitives";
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

const MIN_TITLE_CHARS = 2;
const MAX_TITLE_CHARS = 200;
const MIN_REQUEST_CHARS = 10;
const MAX_REQUEST_CHARS = 20000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function SectionHeading({ number, title, subtitle }) {
  return (
    <div className="bs-section-head">
      <div>
        <span className="bs-section-eyebrow">{number}</span>
        <h2 className="bs-section-title">{title}</h2>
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
}) {
  const [draft, setDraft] = useState("");

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!draft.trim()) return;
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

      {items.length === 0 ? (
        <p className="tbc-line">{emptyText}</p>
      ) : (
        <ul className="brief-item-list">
          {items.map((item) => {
            const originClass =
              item.origin === "ai" ? "origin-tag--ai" : "origin-tag--user";
            const originLabel =
              item.origin === "ai" ? "AI-suggested" : "User-created";

            return (
              <li key={item.id} className="brief-item-row">
                <div className="brief-item-row__text">
                  <span>{item.text}</span>
                  <span className={`origin-tag ${originClass}`}>{originLabel}</span>
                </div>
                <button
                  type="button"
                  className="icon-btn icon-btn--danger"
                  onClick={() => onRemove(item.id)}
                  aria-label={`Remove ${item.text}`}
                >
                  <Trash2 size={15} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function ProjectInputForm() {
  const router = useRouter();
  const { getAccessToken } = useAuth();
  const {
    linkedProjectId,
    projectTitle,
    rawRequest,
    hydrated,
    analysisResult,
    aiQuestions,
    customQuestions,
    briefDraft,
    submitProjectRequest,
    applyLiveAnalysis,
    clearProjectRequest,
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

  const [titleError, setTitleError] = useState("");
  const [requestError, setRequestError] = useState("");
  const [analysisError, setAnalysisError] = useState("");
  const [actionError, setActionError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [progressStage, setProgressStage] = useState(0);

  const [projects, setProjects] = useState([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [approving, setApproving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [decisionDraft, setDecisionDraft] = useState("");
  const [toast, setToast] = useState(null);

  const submittingRef = useRef(false);
  const abortControllerRef = useRef(null);
  const projectsFetchedRef = useRef(false);

  const showToast = useCallback((result) => {
    setToast({
      type: result.ok ? "success" : "error",
      message: result.message,
    });
    window.setTimeout(() => setToast(null), 3200);
  }, []);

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
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  // Load client projects ONCE so Save Project Draft / Approve / Publish reuse real Supabase rows.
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

  const isLiveAi = Boolean(analysisResult);
  const confirmedItems = analysisResult?.confirmed_requirements ?? [];
  const unclearItems = analysisResult?.unclear_requirements ?? [];
  const missingItems = analysisResult?.missing_requirements ?? [];
  const meta = analysisResult?.metadata;

  const trimmedTitle = (projectTitle || "").trim();
  const charCount = (rawRequest || "").length;
  const trimmedRequestLength = (rawRequest || "").trim().length;
  const isNearLimit = charCount > MAX_REQUEST_CHARS * 0.9;
  const isOverLimit = charCount > MAX_REQUEST_CHARS;

  const isRequestModifiedSinceAnalysis = Boolean(
    analysisResult?.original_request &&
      (rawRequest || "").trim() !== analysisResult.original_request.trim()
  );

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
    if (isRequestModifiedSinceAnalysis) {
      warnings.push(
        "The request text was modified after the last AI analysis. Click Regenerate Analysis to re-verify verbatim excerpts."
      );
    }
    if (isLiveAi && Array.isArray(meta?.warnings)) {
      warnings.push(...meta.warnings.filter(Boolean));
    }
    if ((briefDraft.deliverables || []).length === 0) {
      warnings.push("No deliverables added yet — unresolved deliverables stay marked To Be Confirmed.");
    }
    if (completeness.unresolvedFields.length > 0) {
      warnings.push(
        `${completeness.unresolvedFields.length} brief field(s) remain marked "${TBC}". Unknown information is never assumed.`
      );
    }
    return warnings;
  }, [
    isRequestModifiedSinceAnalysis,
    isLiveAi,
    meta,
    briefDraft.deliverables,
    completeness.unresolvedFields.length,
  ]);

  const markdownBrief = useMemo(
    () =>
      formatBriefAsMarkdown({
        projectTitle: trimmedTitle || projectTitle,
        rawRequest,
        briefDraft,
        isSamplePreview: false,
        isAiGenerated: Boolean(briefDraft.isAiGenerated),
        metadata: analysisResult?.metadata,
      }),
    [trimmedTitle, projectTitle, rawRequest, briefDraft, analysisResult]
  );

  const validateProjectInputs = () => {
    let valid = true;
    const t = (projectTitle || "").trim();
    const r = (rawRequest || "").trim();

    if (!t) {
      setTitleError("Project title is required.");
      valid = false;
    } else if (t.length < MIN_TITLE_CHARS) {
      setTitleError(`Project title must be at least ${MIN_TITLE_CHARS} characters.`);
      valid = false;
    } else if (t.length > MAX_TITLE_CHARS) {
      setTitleError(`Project title cannot exceed ${MAX_TITLE_CHARS} characters.`);
      valid = false;
    } else {
      setTitleError("");
    }

    if (!r) {
      setRequestError("Client project request is required.");
      valid = false;
    } else if (r.length < MIN_REQUEST_CHARS) {
      setRequestError(
        `Please enter at least ${MIN_REQUEST_CHARS} non-whitespace characters so requirements can be reviewed.`
      );
      valid = false;
    } else if ((rawRequest || "").length > MAX_REQUEST_CHARS) {
      setRequestError(
        `Project request exceeds the maximum limit of ${MAX_REQUEST_CHARS.toLocaleString()} characters.`
      );
      valid = false;
    } else {
      setRequestError("");
    }

    return valid;
  };

  const handleAnalyzeSubmit = async (event) => {
    event.preventDefault();
    if (submittingRef.current) return;
    setAnalysisError("");
    setActionError("");

    if (!validateProjectInputs()) {
      return;
    }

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

      const cleanTitle = (projectTitle || "").trim();
      const cleanRequest = (rawRequest || "").trim();

      submitProjectRequest({ projectTitle: cleanTitle, rawRequest: cleanRequest });

      const response = await analyzeProjectRequest({
        originalRequest: cleanRequest,
        projectTitle: cleanTitle,
        accessToken,
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      if (response.status === 401) {
        router.replace("/login?next=%2Fcreate&error=session_expired");
        return;
      }

      if (response.status === 403) {
        setAnalysisError(
          response.error ||
            "Brief generation and AI requirement analysis are restricted to Client accounts."
        );
        return;
      }

      if (!response.ok || !response.analysis) {
        setAnalysisError(
          response.error ||
            "AI analysis failed safely. Please try again. No fabricated results were substituted."
        );
        return;
      }

      applyLiveAnalysis({
        projectTitle: cleanTitle,
        analysis: response.analysis,
      });
      showToast({
        ok: true,
        message: "AI requirement analysis complete — structured brief populated below.",
      });
      const el = document.getElementById("section-02-analysis");
      if (el && typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleClear = () => {
    setTitleError("");
    setRequestError("");
    setAnalysisError("");
    setActionError("");
    clearProjectRequest();
    resetBriefDraft();
  };

  const handleDownloadMarkdown = () => {
    try {
      const blob = new Blob([markdownBrief], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = slugifyFilename(trimmedTitle || projectTitle);
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      showToast({ ok: true, message: "Exported project brief as Markdown (.md)." });
    } catch {
      showToast({ ok: false, message: "Unable to export Markdown file in this browser." });
    }
  };

  const buildProjectPayload = () => {
    const cleanTitle = (projectTitle || "").trim();
    const cleanDescription = (rawRequest || briefDraft.overview || "").trim();
    const rawDeadline = (briefDraft.deadline || "").trim();
    const isoDeadline = ISO_DATE_RE.test(rawDeadline) ? rawDeadline : null;
    const rawBudget = (briefDraft.budget || "").trim();
    const budgetNote =
      rawBudget && rawBudget.toLowerCase() !== TBC.toLowerCase() ? rawBudget.slice(0, 120) : "";

    return {
      title: cleanTitle.slice(0, MAX_TITLE_CHARS),
      description: cleanDescription.slice(0, MAX_REQUEST_CHARS),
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
    if (savingDraft) return;
    setActionError("");
    if (!validateProjectInputs()) {
      setActionError("Complete the mandatory Project Title and Client Project Request in Section 01 before saving.");
      return;
    }
    const payload = buildProjectPayload();
    setSavingDraft(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        router.replace("/login?next=%2Fcreate&error=session_expired");
        return;
      }
      const res = linkedProject
        ? await updateClientProject(linkedProject.id, payload, token)
        : await createClientProject({ ...payload, status: "DRAFT" }, token);

      if (res.status === 401) {
        router.replace("/login?next=%2Fcreate&error=session_expired");
        return;
      }
      if (res.status === 403) {
        setActionError(res.error || "Saving projects is restricted to Client accounts.");
        return;
      }
      if (!res.ok || !res.data?.project) {
        setActionError(res.error || "Unable to save project draft. No changes were confirmed.");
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
        message: linkedProject
          ? "Project draft updated in Supabase."
          : "Project draft saved to Supabase. View it anytime in My Projects.",
      });
    } finally {
      setSavingDraft(false);
    }
  };

  const handleApproveOrPublish = async (publishOpen) => {
    if (!linkedProject || approving || publishing) return;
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
        router.replace("/login?next=%2Fcreate&error=session_expired");
        return;
      }
      const snapshot = buildBriefSnapshot({
        projectTitle: trimmedTitle,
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
        router.replace("/login?next=%2Fcreate&error=session_expired");
        return;
      }
      if (!res.ok) {
        setActionError(
          res.error || (publishOpen ? "Unable to publish project." : "Unable to approve project brief.")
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
          ? "Project brief approved and project published to eligible freelancers."
          : "Project brief approved. Project stays private until published.",
      });
    } finally {
      setApproving(false);
      setPublishing(false);
    }
  };

  const handleResetBrief = () => {
    if (
      !window.confirm(
        "Reset this brief draft back to empty To Be Confirmed defaults? Your saved Supabase projects remain untouched."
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
      {/* 01 — PROJECT INFORMATION */}
      <section id="section-01-project" className="bs-section" aria-label="Project Information">
        <SectionHeading
          number="01 — PROJECT INFORMATION"
          title="Define Your Project"
          subtitle="Enter a required project title and the client's project request to run verified AI analysis and build a structured brief."
        />

        <form className="card input-card" onSubmit={handleAnalyzeSubmit} noValidate>
          <div className="form-group">
            <label htmlFor="project-title" className="form-label">
              Project Title <span className="form-required">*</span>
            </label>
            <input
              id="project-title"
              name="project_title"
              type="text"
              required
              minLength={MIN_TITLE_CHARS}
              maxLength={MAX_TITLE_CHARS}
              className={`text-input ${titleError ? "has-error" : ""}`}
              value={projectTitle}
              onChange={(e) => {
                updateProjectTitle(e.target.value);
                if (titleError) setTitleError("");
              }}
              aria-required="true"
              aria-invalid={Boolean(titleError)}
              aria-describedby={titleError ? "title-error" : undefined}
              disabled={submitting || !hydrated}
            />
            {titleError && (
              <div id="title-error" className="form-error" role="alert">
                <AlertTriangle size={15} />
                <span>{titleError}</span>
              </div>
            )}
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
                {charCount.toLocaleString()} / {MAX_REQUEST_CHARS.toLocaleString()}
              </span>
            </div>

            <textarea
              id="client-request"
              name="original_request"
              required
              minLength={MIN_REQUEST_CHARS}
              maxLength={MAX_REQUEST_CHARS}
              className={`text-area ${requestError ? "has-error" : ""}`}
              rows={9}
              value={rawRequest}
              onChange={(e) => {
                updateRawRequest(e.target.value);
                if (requestError) setRequestError("");
              }}
              aria-required="true"
              aria-invalid={Boolean(requestError)}
              aria-describedby={requestError ? "request-error" : undefined}
              disabled={submitting || !hydrated}
            />

            {requestError && (
              <div id="request-error" className="form-error" role="alert">
                <AlertTriangle size={15} />
                <span>{requestError}</span>
              </div>
            )}
          </div>

          {analysisError && (
            <div className="notice-box notice-box--error" role="alert">
              <AlertTriangle size={16} />
              <p>{analysisError}</p>
            </div>
          )}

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
                className="btn btn--ghost btn--sm"
                onClick={handleClear}
                disabled={submitting || (!projectTitle && !rawRequest && !analysisResult)}
              >
                <Trash2 size={15} />
                <span>Clear</span>
              </button>
            </div>

            <button type="submit" className="btn btn--primary" disabled={submitting || !hydrated}>
              {submitting ? (
                <>
                  <span className="btn-spinner" aria-hidden="true" />
                  <span>Analysing with AI…</span>
                </>
              ) : (
                <>
                  <Sparkles size={16} />
                  <span>{isLiveAi ? "Regenerate Analysis" : "Analyse Request"}</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>

          {isRequestModifiedSinceAnalysis && (
            <details className="bs-source-details">
              <summary>View verbatim request from last AI analysis (modified since run)</summary>
              <blockquote className="original-request-quote">
                {analysisResult.original_request}
              </blockquote>
            </details>
          )}
        </form>
      </section>

      <hr className="bs-divider" />

      {/* 02 — AI REQUIREMENT ANALYSIS */}
      <section id="section-02-analysis" className="bs-section" aria-label="AI Requirement Analysis">
        <SectionHeading
          number="02 — AI REQUIREMENT ANALYSIS"
          title="Verified Requirement Breakdown"
          subtitle="Evidence-backed classification of explicit client statements, ambiguous terms, and missing scope details."
        />

        {isLiveAi && meta && (
          <div className="badge-row">
            <StatusBadge
              label={`Live AI · ${meta.provider} / ${meta.model}`}
              variant="confirmed"
              className="status-badge--compact"
            />
            {meta.excerpt_validation_passed && (
              <StatusBadge
                label="Excerpts Verified Verbatim"
                variant="confirmed"
                className="status-badge--compact"
              />
            )}
          </div>
        )}

        {isLiveAi && analysisResult?.project_summary && (
          <div className="card analysis-summary-box" style={{ margin: 0 }}>
            <span className="analysis-summary-box__label">AI Summary (strictly from request)</span>
            <p>{analysisResult.project_summary}</p>
          </div>
        )}

        <div className="analysis-sections-grid">
          <RequirementSection
            tone="confirmed"
            title="Confirmed Requirements"
            description="Explicitly stated by the client with a verified verbatim source excerpt."
            items={confirmedItems}
            emptyTitle={isLiveAi ? "No confirmed requirements detected." : "No confirmed requirements yet."}
            emptyDescription={
              isLiveAi
                ? "The AI did not classify any item as explicitly confirmed."
                : "Run AI analysis in Section 01 to extract verbatim confirmed requirements."
            }
            isSample={false}
            isLiveAi={isLiveAi}
          />

          <RequirementSection
            tone="unclear"
            title="Unclear Requirements"
            description="Mentioned vaguely and requiring clarification before locking scope."
            items={unclearItems}
            emptyTitle={isLiveAi ? "No unclear requirements detected." : "No unclear items analysed yet."}
            emptyDescription={
              isLiveAi
                ? "The AI did not flag any ambiguous phrases in this request."
                : "Ambiguous phrases appear here with an explanation of what needs clarification."
            }
            isSample={false}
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
                : "Omitted scope items are surfaced here — never invented as facts."
            }
            isSample={false}
            isLiveAi={isLiveAi}
          />
        </div>

        <ClarificationQuestions
          aiQuestions={aiQuestions}
          sampleQuestions={[]}
          customQuestions={customQuestions}
          isSampleMode={false}
          onAddQuestion={addCustomQuestion}
          onEditQuestion={editQuestion}
          onRemoveQuestion={removeQuestion}
          onCopyResult={showToast}
        />
      </section>

      <hr className="bs-divider" />

      {/* 03 — STRUCTURED PROJECT BRIEF */}
      <section id="section-03-brief" className="bs-section" aria-label="Structured Project Brief">
        <SectionHeading
          number="03 — STRUCTURED PROJECT BRIEF"
          title="Structured Brief Specification"
          subtitle={`Refine every brief field directly. Unresolved information remains labelled "${TBC}".`}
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
                value={briefDraft.overview}
                onChange={(e) => updateBriefField("overview", e.target.value)}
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
                value={briefDraft.objectives}
                onChange={(e) => updateBriefField("objectives", e.target.value)}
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
                value={briefDraft.targetAudience ?? TBC}
                onChange={(e) => updateBriefField("targetAudience", e.target.value)}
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
                value={briefDraft.deadline ?? TBC}
                onChange={(e) => updateBriefField("deadline", e.target.value)}
              />
            </div>

            <div className="form-group">
              <label htmlFor="brief-budget" className="form-label">
                Budget
              </label>
              <input
                id="brief-budget"
                type="text"
                className="text-input"
                value={briefDraft.budget ?? TBC}
                onChange={(e) => updateBriefField("budget", e.target.value)}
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
                value={briefDraft.constraints ?? TBC}
                onChange={(e) => updateBriefField("constraints", e.target.value)}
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
                value={briefDraft.responsibilities ?? TBC}
                onChange={(e) => updateBriefField("responsibilities", e.target.value)}
              />
            </div>
          </div>
        </div>

        <EditableListSection
          id="features-heading"
          title="Required Pages & Features"
          subtitle="Screens, flows, and functional capabilities included in the build."
          placeholder="Add a page or feature..."
          emptyText={`${TBC} — no required pages or features listed yet.`}
          items={briefDraft.features}
          onAdd={(text) => addBriefListItem("features", text)}
          onRemove={(id) => removeBriefListItem("features", id)}
          accentTone="accent"
        />

        <EditableListSection
          id="scope-heading"
          title="Functional Requirements & Scope"
          subtitle="Explicitly agreed functional requirements and scope areas."
          placeholder="Add a functional requirement..."
          emptyText={`${TBC} — no functional requirements listed yet.`}
          items={briefDraft.scope}
          onAdd={(text) => addBriefListItem("scope", text)}
          onRemove={(id) => removeBriefListItem("scope", id)}
          accentTone="accent"
        />

        <EditableListSection
          id="technical-reqs-heading"
          title="Technical Requirements"
          subtitle="Stack, integrations, security, hosting, or compatibility requirements."
          placeholder="Add a technical requirement..."
          emptyText={`${TBC} — no technical requirements confirmed yet.`}
          items={briefDraft.technicalRequirements}
          onAdd={(text) => addBriefListItem("technicalRequirements", text)}
          onRemove={(id) => removeBriefListItem("technicalRequirements", id)}
          accentTone="confirmed"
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
          subtitle="Measurable conditions confirming the work is ready for handoff."
          placeholder="Add an acceptance criterion..."
          emptyText={`${TBC} — acceptance criteria are not defined yet.`}
          items={briefDraft.acceptanceCriteria}
          onAdd={(text) => addBriefListItem("acceptanceCriteria", text)}
          onRemove={(id) => removeBriefListItem("acceptanceCriteria", id)}
          accentTone="confirmed"
        />

        <EditableListSection
          id="dependencies-heading"
          title="Dependencies"
          subtitle="External APIs, accounts, approvals, or client inputs required."
          placeholder="Add a dependency..."
          emptyText={`${TBC} — no dependencies logged yet.`}
          items={briefDraft.dependencies}
          onAdd={(text) => addBriefListItem("dependencies", text)}
          onRemove={(id) => removeBriefListItem("dependencies", id)}
          accentTone="unclear"
        />
      </section>

      <hr className="bs-divider" />

      {/* 04 — REVIEW AND EDIT */}
      <section id="section-04-review" className="bs-section" aria-label="Review and Edit">
        <SectionHeading
          number="04 — REVIEW AND EDIT"
          title="Brief Completeness & Validation"
          subtitle={`Jump to any unresolved field marked "${TBC}" and review validation notes before saving or publishing.`}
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
                  Confirmed: <strong>{confirmedItems.length}</strong> · Unresolved:{" "}
                  <strong>{completeness.unresolvedFields.length}</strong> · Missing:{" "}
                  <strong>{missingItems.length}</strong>
                </p>
              </div>
            </div>

            <div className="bs-check-grid" style={{ marginTop: "1rem" }}>
              {completeness.checks.map((item) => (
                <a
                  key={item.key}
                  href={item.anchor}
                  className={`bs-status-chip ${item.done ? "is-done" : "is-tbc"}`}
                >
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
              <h3 className="card-title">Decision Notes ({manualPendingDecisions.length})</h3>
              <form
                className="inline-add-form"
                onSubmit={handleAddDecision}
                style={{ marginTop: "0.65rem" }}
              >
                <input
                  type="text"
                  className="text-input"
                  placeholder="Add an unresolved decision note..."
                  value={decisionDraft}
                  onChange={(e) => setDecisionDraft(e.target.value)}
                  aria-label="Add unresolved decision note"
                />
                <button type="submit" className="btn btn--secondary btn--sm">
                  <PlusCircle size={15} />
                  <span>Add</span>
                </button>
              </form>
              {manualPendingDecisions.length > 0 && (
                <ul className="brief-item-list" style={{ marginTop: "0.5rem" }}>
                  {manualPendingDecisions.map((item) => (
                    <li key={item.id} className="brief-item-row">
                      <span>{item.text}</span>
                      <button
                        type="button"
                        className="icon-btn icon-btn--danger"
                        onClick={() => removeBriefListItem("pendingClarifications", item.id)}
                        aria-label={`Remove ${item.text}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </section>

      <hr className="bs-divider" />

      {/* 05 — SAVE AND PUBLISH */}
      <section id="section-05-save" className="bs-section" aria-label="Save and Publish">
        <SectionHeading
          number="05 — SAVE AND PUBLISH"
          title="Save Draft, Approve & Publish"
          subtitle="Persist your project securely to Supabase PostgreSQL under your Client account, then approve and publish when ready."
        />

        <div className="card analysis-stack">
          <div className="card-header" style={{ paddingBottom: "0.85rem", marginBottom: 0 }}>
            <div>
              <h3 className="card-title">Target Client Project</h3>
              <p className="card-subtitle">
                {linkedProject
                  ? `Linked to "${linkedProject.title}" (${linkedProject.status}${linkedProject.brief_approved ? " · Brief Approved" : " · Pending Approval"})`
                  : "Saving creates a private draft record in Supabase linked to your Client account."}
              </p>
            </div>
            {projectsLoaded && (
              <select
                className="select-input"
                style={{ maxWidth: "280px" }}
                value={linkedProjectId || ""}
                onChange={(e) => setLinkedProjectId(e.target.value)}
                aria-label="Target Client Project"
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
              onClick={handleSaveDraft}
              disabled={savingDraft || submitting}
            >
              <Save size={14} />
              <span>{savingDraft ? "Saving…" : "Save Project Draft"}</span>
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
              onClick={handleResetBrief}
            >
              <RefreshCw size={14} />
              <span>Reset</span>
            </button>

            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => handleApproveOrPublish(false)}
              disabled={!linkedProject || approving || publishing}
              title={!linkedProject ? "Save Project Draft first to approve." : undefined}
            >
              <ShieldCheck size={14} />
              <span>
                {approving
                  ? "Approving…"
                  : linkedProject?.brief_approved
                    ? "Brief Approved"
                    : "Approve Project Brief"}
              </span>
            </button>

            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => handleApproveOrPublish(true)}
              disabled={!linkedProject || approving || publishing}
              title={!linkedProject ? "Save Project Draft first to publish." : undefined}
            >
              <Rocket size={14} />
              <span>{publishing ? "Publishing…" : "Publish Project"}</span>
            </button>
          </div>

          <p className="card-subtitle">
            {linkedProject ? (
              <>
                View or manage this saved record in{" "}
                <Link href="/client/projects" className="inline-link">
                  My Projects
                </Link>
                .
              </>
            ) : (
              <>
                Save your draft first to enable <strong>Approve Project Brief</strong> and{" "}
                <strong>Publish Project</strong>. Saved projects appear in{" "}
                <Link href="/client/projects" className="inline-link">
                  My Projects
                </Link>
                .
              </>
            )}
          </p>

          <details className="bs-source-details">
            <summary>
              <FileText
                size={14}
                style={{ display: "inline", verticalAlign: "-2px", marginRight: "0.35rem" }}
              />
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
