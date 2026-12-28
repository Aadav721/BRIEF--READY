"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Lock,
  PlusCircle,
  RefreshCw,
  Rocket,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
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
  listSelections,
  requestBriefSuggestion,
  updateClientProject,
} from "@/lib/api";
import { canEditProjectBrief } from "@/lib/projectBriefEdit";
import {
  buildBriefSnapshot,
  computeBriefCompleteness,
  formatBriefAsMarkdown,
  normalizeEditableValue,
  slugifyFilename,
  TBC,
} from "@/lib/briefFormatter";

const MIN_TITLE_CHARS = 2;
const MAX_TITLE_CHARS = 200;
const MIN_REQUEST_CHARS = 10;
const MAX_REQUEST_CHARS = 20000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const STATUS_VARIANT = {
  "CLIENT APPROVED": "confirmed",
  "CLIENT PROVIDED": "connected",
  "AI SUGGESTED": "accent",
  "FREELANCER PROPOSED": "connecting",
  "MUTUALLY AGREED": "confirmed",
  UNRESOLVED: "unclear",
};

function SectionHeading({ number, title, subtitle, badge = null }) {
  return (
    <div className="bs-section-head">
      <div>
        <span className="bs-section-eyebrow">{number}</span>
        <div className="req-section__title-row">
          <h2 className="bs-section-title">{title}</h2>
          {badge}
        </div>
        {subtitle && <p className="card-subtitle">{subtitle}</p>}
      </div>
    </div>
  );
}

function OptionalListField({
  id,
  fieldKey,
  label,
  subtitle,
  placeholder,
  items = [],
  optional = false,
  onAdd,
  onRemove,
  onSuggest,
  suggestBusy = false,
}) {
  const [draft, setDraft] = useState("");
  const [aiSuggestion, setAiSuggestion] = useState(null);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!draft.trim()) return;
    onAdd(draft.trim(), "user");
    setDraft("");
  };

  const handleGetSuggestion = async () => {
    if (!onSuggest || suggestBusy) return;
    const res = await onSuggest({
      category: "technical",
      fieldKey,
      itemLabel: label,
      currentContext: items.map((i) => i.text).join("; "),
    });
    if (res) {
      setAiSuggestion(res);
    }
  };

  return (
    <section className="card" aria-labelledby={id}>
      <div className="card-header">
        <div>
          <div className="req-section__title-row">
            <h3 id={id} className="card-title">
              {label}
            </h3>
            {optional ? (
              <StatusBadge
                label="OPTIONAL — CAN BE PROPOSED BY FREELANCER"
                variant="neutral"
                className="status-badge--compact"
              />
            ) : (
              <StatusBadge
                label={items.length === 0 ? "UNRESOLVED" : `${items.length} added`}
                variant={items.length === 0 ? "unclear" : "confirmed"}
                className="status-badge--compact"
              />
            )}
          </div>
          {subtitle && <p className="card-subtitle">{subtitle}</p>}
        </div>
        {optional && onSuggest && (
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={handleGetSuggestion}
            disabled={suggestBusy}
          >
            <Sparkles size={14} />
            <span>{suggestBusy ? "Thinking…" : "GET AI SUGGESTION"}</span>
          </button>
        )}
      </div>

      {aiSuggestion && (
        <div className="notice-box notice-box--info" style={{ marginBottom: "0.75rem", flexDirection: "column", alignItems: "flex-start", gap: "0.45rem" }}>
          <div className="req-section__title-row">
            <StatusBadge label="AI SUGGESTED" variant="accent" className="status-badge--compact" />
            <span className="card-subtitle">Advisory only — edit or ignore freely.</span>
          </div>
          <p style={{ margin: 0 }}>{aiSuggestion.suggestion}</p>
          {aiSuggestion.rationale && (
            <p className="card-subtitle" style={{ margin: 0 }}>{aiSuggestion.rationale}</p>
          )}
          <div className="platform-inline-actions">
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => {
                onAdd(aiSuggestion.suggestion, "ai");
                setAiSuggestion(null);
              }}
            >
              Use Suggestion
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => {
                setDraft(aiSuggestion.suggestion);
                setAiSuggestion(null);
              }}
            >
              Edit Suggestion
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setAiSuggestion(null)}
            >
              Ignore
            </button>
          </div>
        </div>
      )}

      <form className="inline-add-form" onSubmit={handleSubmit}>
        <input
          type="text"
          className="text-input"
          placeholder={placeholder}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label={`Add item to ${label}`}
        />
        <button type="submit" className="btn btn--secondary btn--sm">
          <PlusCircle size={15} />
          <span>Add</span>
        </button>
      </form>

      {items.length > 0 && (
        <ul className="brief-item-list" style={{ marginTop: "0.65rem" }}>
          {items.map((item) => {
            const labelText = item.origin === "ai" ? "AI SUGGESTED" : "CLIENT PROVIDED";
            const badgeVar = item.origin === "ai" ? "accent" : "connected";
            return (
              <li key={item.id} className="brief-item-row">
                <div className="brief-item-row__text">
                  <span>{item.text}</span>
                  <StatusBadge
                    label={labelText}
                    variant={badgeVar}
                    className="status-badge--compact"
                  />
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
    unlockedStep,
    reviewConfirmed,
    briefReviewed,
    reviewItems,
    briefDraft,
    submitProjectRequest,
    applyLiveAnalysis,
    clearProjectRequest,
    updateProjectTitle,
    updateRawRequest,
    setLinkedProjectId,
    updateReviewItem,
    confirmReviewAndUnlockBrief,
    unlockSavePublishStep,
    updateBriefField,
    addBriefListItem,
    removeBriefListItem,
    addDeliverable,
    toggleDeliverable,
    editDeliverable,
    removeDeliverable,
    resetBriefDraft,
    loadSavedProject,
  } = useWorkspace();

  const [titleError, setTitleError] = useState("");
  const [requestError, setRequestError] = useState("");
  const [analysisError, setAnalysisError] = useState("");
  const [actionError, setActionError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [progressStage, setProgressStage] = useState(0);
  const [suggestBusyKey, setSuggestBusyKey] = useState(null);
  const [techApproachSuggestion, setTechApproachSuggestion] = useState(null);
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);

  const [projects, setProjects] = useState([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [approving, setApproving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishedNotice, setPublishedNotice] = useState(null);
  const [toast, setToast] = useState(null);

  const submittingRef = useRef(false);
  const abortControllerRef = useRef(null);
  const projectsFetchedRef = useRef(false);
  const queryHydratedRef = useRef("");
  const [editProjectId, setEditProjectId] = useState("");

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
    const t1 = window.setTimeout(() => setProgressStage(1), 1600);
    const t2 = window.setTimeout(() => setProgressStage(2), 4000);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [submitting]);

  useEffect(() => {
    return () => {
      if (abortControllerRef.current) abortControllerRef.current.abort();
    };
  }, []);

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

  useEffect(() => {
    if (typeof window === "undefined") return;
    const pid = new URLSearchParams(window.location.search).get("projectId") || "";
    setEditProjectId(pid.trim());
  }, []);

  useEffect(() => {
    if (!hydrated || !projectsLoaded || !editProjectId) return;
    if (queryHydratedRef.current === editProjectId) return;
    queryHydratedRef.current = editProjectId;

    let active = true;
    (async () => {
      const target = projects.find((p) => p.id === editProjectId);
      if (!target) {
        if (active) setActionError("Saved project not found or you do not have access to edit its brief.");
        return;
      }
      const token = await getAccessToken();
      if (!active || !token) return;
      const selRes = await listSelections(token);
      if (!active) return;
      if (!selRes.ok) {
        setActionError("Unable to verify freelancer assignment status right now. Please try again.");
        return;
      }
      const projSels = Array.isArray(selRes.data?.selections)
        ? selRes.data.selections.filter((s) => s.project_id === target.id)
        : [];
      if (!canEditProjectBrief(target, projSels)) {
        setActionError(
          "This project brief cannot be edited because a freelancer has already been invited or assigned."
        );
        return;
      }
      loadSavedProject(target);
      showToast({
        ok: true,
        message: `Loaded "${target.title}" for brief editing.`,
      });
      window.setTimeout(() => scrollToSection("section-03-brief"), 180);
    })();

    return () => {
      active = false;
    };
  }, [hydrated, projectsLoaded, editProjectId, projects, getAccessToken, loadSavedProject, showToast]);

  const linkedProject = useMemo(
    () => projects.find((p) => p.id === linkedProjectId) || null,
    [projects, linkedProjectId]
  );

  const confirmedReview = reviewItems?.confirmed ?? [];
  const unclearReview = reviewItems?.unclear ?? [];
  const missingReview = reviewItems?.missing ?? [];

  const trimmedTitle = (projectTitle || "").trim();
  const charCount = (rawRequest || "").length;
  const isNearLimit = charCount > MAX_REQUEST_CHARS * 0.9;
  const isOverLimit = charCount > MAX_REQUEST_CHARS;

  const isRequestModifiedSinceAnalysis = Boolean(
    analysisResult?.original_request &&
      (rawRequest || "").trim() !== analysisResult.original_request.trim()
  );

  const acceptedAiSuggestionsCount = useMemo(
    () =>
      [...unclearReview, ...missingReview].filter(
        (i) => i.acceptedAiSuggestion && (i.editableValue || "").trim().length > 0
      ).length,
    [unclearReview, missingReview]
  );

  const unresolvedDecisionsCount = useMemo(
    () =>
      [...unclearReview, ...missingReview].filter(
        (i) => !i.ignored && i.status === "UNRESOLVED"
      ).length,
    [unclearReview, missingReview]
  );

  const optionalTechnicalSummary = useMemo(() => {
    const entries = [
      ["Functional Requirements", (briefDraft.functionalRequirements || []).length > 0],
      ["Dependencies", (briefDraft.dependencies || []).length > 0],
      ["Technical Requirements", (briefDraft.technicalRequirements || []).length > 0],
      ["Technical Constraints", (briefDraft.technicalConstraints || []).length > 0],
      ["Implementation Approach", Boolean((briefDraft.implementationApproach || "").trim())],
      ["Acceptance Criteria", (briefDraft.acceptanceCriteria || []).length > 0],
      ["Testing Requirements", (briefDraft.testingRequirements || []).length > 0],
      ["Integration Requirements", (briefDraft.integrationRequirements || []).length > 0],
      ["Special Requirements", (briefDraft.specialRequirements || []).length > 0],
    ];
    return {
      filled: entries.filter(([, done]) => done).length,
      total: entries.length,
    };
  }, [briefDraft]);

  const completeness = useMemo(
    () =>
      computeBriefCompleteness({
        projectTitle,
        briefDraft,
        confirmedCount: confirmedReview.length,
      }),
    [projectTitle, briefDraft, confirmedReview.length]
  );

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

  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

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

  const handleContinueToReview = async (event) => {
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
            "Unable to process your project request right now. No fabricated results were substituted."
        );
        return;
      }

      applyLiveAnalysis({
        projectTitle: cleanTitle,
        analysis: response.analysis,
      });
      showToast({
        ok: true,
        message: "Ready for your review in Section 02.",
      });
      window.setTimeout(() => scrollToSection("section-02-review"), 120);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleRequestSuggestion = async ({ category, fieldKey, itemLabel, currentContext }) => {
    const busyId = `${category}:${fieldKey}`;
    setSuggestBusyKey(busyId);
    try {
      const token = await getAccessToken();
      if (!token) {
        router.replace("/login?next=%2Fcreate&error=session_expired");
        return null;
      }
      const res = await requestBriefSuggestion(
        {
          project_title: trimmedTitle || "Untitled Project",
          original_request: (rawRequest || "").trim(),
          category,
          field_key: fieldKey,
          item_label: itemLabel,
          current_context: currentContext || "",
        },
        token
      );
      if (res.status === 401) {
        router.replace("/login?next=%2Fcreate&error=session_expired");
        return null;
      }
      if (!res.ok || !res.data?.suggestion) {
        showToast({ ok: false, message: res.error || "Unable to fetch AI suggestion right now." });
        return null;
      }
      return res.data;
    } finally {
      setSuggestBusyKey(null);
    }
  };

  const handleReviewItemSuggest = async (bucket, item) => {
    const suggestion = await handleRequestSuggestion({
      category: bucket,
      fieldKey: `${bucket}_${item.id}`,
      itemLabel: item.requirement,
      currentContext: item.issue || item.reason || item.originalWording || "",
    });
    if (suggestion) {
      updateReviewItem(bucket, item.id, {
        aiSuggestion: suggestion,
        status: item.status === "CLIENT APPROVED" ? item.status : "AI SUGGESTED",
      });
    }
  };

  const handleConfirmReview = () => {
    confirmReviewAndUnlockBrief();
    showToast({
      ok: true,
      message: "Review confirmed — Structured Project Brief unlocked in Section 03.",
    });
    window.setTimeout(() => scrollToSection("section-03-brief"), 120);
  };

  const handleUnlockSavePublish = () => {
    unlockSavePublishStep();
    showToast({
      ok: true,
      message: "Ready to save, approve, or publish in Section 05.",
    });
    window.setTimeout(() => scrollToSection("section-05-save"), 120);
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
    const rawDeadline = normalizeEditableValue(briefDraft.deadline).trim();
    const isoDeadline = ISO_DATE_RE.test(rawDeadline) ? rawDeadline : null;
    const rawBudget = normalizeEditableValue(briefDraft.budget).trim();

    return {
      title: cleanTitle.slice(0, MAX_TITLE_CHARS),
      description: cleanDescription.slice(0, MAX_REQUEST_CHARS),
      deliverables: (briefDraft.deliverables || []).slice(0, 50).map((d, idx) => ({
        id: d.id || `del-${Date.now()}-${idx}`,
        title: String(d.text || "").slice(0, 200),
        status: d.completed ? "completed" : "pending",
      })),
      deadline: isoDeadline,
      budget_note: rawBudget.slice(0, 120),
      brief_snapshot: buildBriefSnapshot({
        projectTitle: cleanTitle,
        rawRequest: cleanDescription,
        analysisResult,
        briefDraft,
        reviewItems,
      }),
    };
  };

  const handleSaveDraft = async () => {
    if (savingDraft) return;
    setActionError("");
    if (!validateProjectInputs()) {
      setActionError("Complete the mandatory Project Title and Client Project Request in Section 01 before saving.");
      scrollToSection("section-01-project");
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
    if (!validateProjectInputs()) {
      setActionError("Complete mandatory Project Title and Request before approving or publishing.");
      return;
    }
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
        reviewItems,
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
      const publishedTitle = updated?.title || linkedProject.title;
      const publishedId = updated?.id || linkedProject.id;
      if (updated) {
        setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      }
      if (publishOpen) {
        // Clear the New Project workspace after publishing so the page resets cleanly to Step 01.
        // The published project remains accessible anytime from My Projects.
        setTitleError("");
        setRequestError("");
        setAnalysisError("");
        setActionError("");
        setSuggestBusyKey(null);
        setTechApproachSuggestion(null);
        setShowOptionalDetails(false);
        setEditProjectId("");
        queryHydratedRef.current = "";
        clearProjectRequest();
        setPublishedNotice({ id: publishedId, title: publishedTitle });
        if (typeof window !== "undefined") {
          if (window.location.search) {
            window.history.replaceState(null, "", "/create");
          }
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
        showToast({
          ok: true,
          message: `"${publishedTitle}" published! Workspace cleared — open it anytime in My Projects.`,
        });
      } else {
        showToast({
          ok: true,
          message: "Project brief approved. Project remains private until published.",
        });
      }
    } finally {
      setApproving(false);
      setPublishing(false);
    }
  };

  const handleClearAll = () => {
    if (!window.confirm("Start over and clear this unsaved draft? Saved Supabase projects remain untouched.")) {
      return;
    }
    setTitleError("");
    setRequestError("");
    setAnalysisError("");
    setActionError("");
    clearProjectRequest();
    resetBriefDraft();
  };

  const steps = [
    { step: 1, label: "01 Project Information", target: "section-01-project", unlocked: true, done: unlockedStep >= 2 },
    { step: 2, label: "02 Review & Edit", target: "section-02-review", unlocked: unlockedStep >= 2, done: reviewConfirmed },
    { step: 3, label: "03 Structured Brief", target: "section-03-brief", unlocked: unlockedStep >= 3, done: briefReviewed },
    { step: 5, label: "05 Save, Approve & Publish", target: "section-05-save", unlocked: unlockedStep >= 5, done: Boolean(linkedProject?.brief_approved) },
  ];

  const renderClarificationCard = (bucket, item) => {
    const busyKey = `${bucket}:${bucket}_${item.id}`;
    const isBusy = suggestBusyKey === busyKey;
    const isIgnored = Boolean(item.ignored);
    return (
      <article key={item.id} className="project-row-card analysis-stack">
        <div className="card-header" style={{ paddingBottom: "0.65rem", marginBottom: 0 }}>
          <div>
            <div className="req-section__title-row">
              <strong>{item.requirement}</strong>
              <StatusBadge
                label={isIgnored ? "IGNORED" : item.status}
                variant={isIgnored ? "neutral" : STATUS_VARIANT[item.status] || "unclear"}
                className="status-badge--compact"
              />
            </div>
            {item.originalWording && (
              <p className="card-subtitle">Original wording: &ldquo;{item.originalWording}&rdquo;</p>
            )}
            {item.issue && <p className="card-subtitle">What is unclear: {item.issue}</p>}
            {item.reason && <p className="card-subtitle">Why it may matter: {item.reason}</p>}
          </div>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => handleReviewItemSuggest(bucket, item)}
            disabled={isBusy}
          >
            <Sparkles size={14} />
            <span>{isBusy ? "Thinking…" : "GET AI SUGGESTION"}</span>
          </button>
        </div>

        {item.aiSuggestion && (
          <div className="notice-box notice-box--info" style={{ flexDirection: "column", alignItems: "flex-start", gap: "0.4rem" }}>
            <StatusBadge label="AI SUGGESTED" variant="accent" className="status-badge--compact" />
            {item.aiSuggestion.suggested_question && (
              <p style={{ margin: 0 }}>
                <strong>Suggested question:</strong> &ldquo;{item.aiSuggestion.suggested_question}&rdquo;
              </p>
            )}
            <p style={{ margin: 0 }}>{item.aiSuggestion.suggestion}</p>
            {item.aiSuggestion.rationale && (
              <p className="card-subtitle" style={{ margin: 0 }}>{item.aiSuggestion.rationale}</p>
            )}
            <div className="platform-inline-actions">
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() =>
                  updateReviewItem(bucket, item.id, {
                    editableValue: item.aiSuggestion.suggestion,
                    acceptedAiSuggestion: true,
                    ignored: false,
                    status: "CLIENT APPROVED",
                  })
                }
              >
                Use Suggestion
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() =>
                  updateReviewItem(bucket, item.id, {
                    editableValue: item.aiSuggestion.suggestion,
                    acceptedAiSuggestion: true,
                    ignored: false,
                    status: "AI SUGGESTED",
                  })
                }
              >
                Edit Suggestion
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() =>
                  updateReviewItem(bucket, item.id, {
                    aiSuggestion: null,
                    ignored: true,
                    status: "UNRESOLVED",
                  })
                }
              >
                Ignore Suggestion
              </button>
            </div>
          </div>
        )}

        <div className="form-group">
          <label htmlFor={`rev-input-${item.id}`} className="form-label">
            Your Answer / Clarification (optional)
          </label>
          <input
            id={`rev-input-${item.id}`}
            type="text"
            className="text-input"
            placeholder="Add your answer or leave empty as unresolved"
            value={item.editableValue || ""}
            onChange={(e) => {
              const val = e.target.value;
              updateReviewItem(bucket, item.id, {
                editableValue: val,
                ignored: false,
                status: val.trim() ? "CLIENT APPROVED" : "UNRESOLVED",
              });
            }}
          />
        </div>
      </article>
    );
  };

  return (
    <div className="brief-stack bs-studio">
      {/* Sequential Progress Stepper */}
      <nav className="bs-stepper" aria-label="Project creation progress">
        {steps.map((s) => (
          <button
            key={s.step}
            type="button"
            className={`bs-step-pill ${s.done ? "is-done" : s.unlocked ? "is-unlocked" : "is-locked"}`}
            disabled={!s.unlocked}
            onClick={() => scrollToSection(s.target)}
          >
            {s.done ? <CheckCircle2 size={14} /> : s.unlocked ? <Sparkles size={14} /> : <Lock size={13} />}
            <span>{s.label}</span>
          </button>
        ))}
      </nav>

      {unlockedStep < 5 && actionError && (
        <div className="notice-box notice-box--error" role="alert">
          <AlertTriangle size={16} />
          <p>{actionError}</p>
        </div>
      )}

      {publishedNotice && (
        <div className="notice-box notice-box--info" role="status" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}>
          <p style={{ margin: 0 }}>
            <strong>&ldquo;{publishedNotice.title}&rdquo;</strong> has been published to eligible freelancers and this page has been cleared. Open or manage it anytime from{" "}
            <Link href="/client/projects" className="inline-link">
              My Projects →
            </Link>
          </p>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => setPublishedNotice(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 01 — PROJECT INFORMATION */}
      <section id="section-01-project" className="bs-section" aria-label="Project Information">
        <SectionHeading
          number="01 — PROJECT INFORMATION"
          title="Tell Us About Your Project"
          subtitle="Describe what you want to build in plain language. No technical knowledge required."
        />

        <form className="card input-card" onSubmit={handleContinueToReview} noValidate>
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
                if (publishedNotice) setPublishedNotice(null);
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
                      ? "Preparing your project details…"
                      : progressStage === 1
                        ? "Organising confirmed, unclear, and missing details…"
                        : "Verifying every quote against your original wording…"}
                  </strong>
                  <div className="wsc-ai-progress__bar" aria-hidden="true">
                    <div
                      className="wsc-ai-progress__fill"
                      style={{ width: progressStage === 0 ? "30%" : progressStage === 1 ? "68%" : "92%" }}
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
                onClick={handleClearAll}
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
                  <span>Processing…</span>
                </>
              ) : (
                <>
                  <span>{unlockedStep >= 2 && isRequestModifiedSinceAnalysis ? "UPDATE & CONTINUE TO REVIEW" : "CONTINUE TO REVIEW"}</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      {/* 02 — REVIEW AND EDIT */}
      {unlockedStep >= 2 && (
        <>
          <hr className="bs-divider" />
          <section id="section-02-review" className="bs-section" aria-label="Review and Edit">
            <SectionHeading
              number="02 — REVIEW AND EDIT"
              title="Review Extracted Details"
              subtitle="Check what was clearly stated, edit anything needed, and optionally request AI suggestions for unclear or missing details."
              badge={
                reviewConfirmed ? (
                  <StatusBadge label="CLIENT APPROVED" variant="confirmed" className="status-badge--compact" />
                ) : null
              }
            />

            {isRequestModifiedSinceAnalysis && (
              <div className="notice-box notice-box--info" role="status">
                <AlertTriangle size={16} />
                <p>
                  You edited Section 01 after the last review. Downstream approvals were reset —
                  click <strong>UPDATE &amp; CONTINUE TO REVIEW</strong> in Section 01 to refresh, or continue editing below.
                </p>
              </div>
            )}

            {/* A. Confirmed Details */}
            <div className="card analysis-stack">
              <div className="card-header">
                <div>
                  <h3 className="card-title">A. Confirmed Details ({confirmedReview.length})</h3>
                  <p className="card-subtitle">Explicitly provided in your original wording. Edit or approve each item.</p>
                </div>
              </div>
              {confirmedReview.length === 0 ? (
                <p className="card-subtitle">No explicit confirmed details were extracted yet.</p>
              ) : (
                <div className="analysis-stack">
                  {confirmedReview.map((item) => (
                    <article key={item.id} className="project-row-card analysis-stack">
                      <div className="req-section__title-row" style={{ justifyContent: "space-between" }}>
                        <StatusBadge
                          label={item.status}
                          variant={STATUS_VARIANT[item.status] || "connected"}
                          className="status-badge--compact"
                        />
                        <button
                          type="button"
                          className={`btn btn--sm ${item.status === "CLIENT APPROVED" ? "btn--secondary" : "btn--ghost"}`}
                          onClick={() =>
                            updateReviewItem("confirmed", item.id, {
                              status: item.status === "CLIENT APPROVED" ? "CLIENT PROVIDED" : "CLIENT APPROVED",
                            })
                          }
                        >
                          <CheckCircle2 size={14} />
                          <span>{item.status === "CLIENT APPROVED" ? "Approved" : "Approve"}</span>
                        </button>
                      </div>
                      <input
                        type="text"
                        className="text-input"
                        aria-label="Edit confirmed requirement"
                        value={item.editableValue || ""}
                        onChange={(e) =>
                          updateReviewItem("confirmed", item.id, {
                            editableValue: e.target.value,
                            status: "CLIENT PROVIDED",
                          })
                        }
                      />
                      {item.originalWording && (
                        <p className="card-subtitle">Original wording: &ldquo;{item.originalWording}&rdquo;</p>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>

            {/* B. Unclear Details */}
            <div className="card analysis-stack">
              <div className="card-header">
                <div>
                  <h3 className="card-title">B. Unclear Details ({unclearReview.length})</h3>
                  <p className="card-subtitle">Mentioned items that may need clarification. AI suggestions are optional and never auto-confirmed.</p>
                </div>
              </div>
              {unclearReview.length === 0 ? (
                <p className="card-subtitle">No unclear details flagged.</p>
              ) : (
                <div className="analysis-stack">
                  {unclearReview.map((item) => renderClarificationCard("unclear", item))}
                </div>
              )}
            </div>

            {/* C. Missing Details */}
            <div className="card analysis-stack">
              <div className="card-header">
                <div>
                  <h3 className="card-title">C. Missing Details ({missingReview.length})</h3>
                  <p className="card-subtitle">Important project decisions not included in your initial message. You can resolve them now or leave them unresolved.</p>
                </div>
              </div>
              {missingReview.length === 0 ? (
                <p className="card-subtitle">No missing details flagged.</p>
              ) : (
                <div className="analysis-stack">
                  {missingReview.map((item) => renderClarificationCard("missing", item))}
                </div>
              )}
            </div>

            <div className="bs-continue-row">
              <span className="card-subtitle">
                Unresolved optional items will not block you from continuing.
              </span>
              <button type="button" className="btn btn--primary" onClick={handleConfirmReview}>
                <span>CONFIRM REVIEW &amp; CONTINUE</span>
                <ArrowRight size={16} />
              </button>
            </div>
          </section>
        </>
      )}

      {/* 03 — STRUCTURED PROJECT BRIEF */}
      {unlockedStep >= 3 && (
        <>
          <hr className="bs-divider" />
          <section id="section-03-brief" className="bs-section" aria-label="Structured Project Brief">
            <SectionHeading
              number="03 — STRUCTURED PROJECT BRIEF"
              title="Structured Project Brief"
              subtitle="All 19 brief sections organised cleanly. Leave any optional technical field empty — selected Freelancers can propose it later."
            />

            <div className="card">
              <h3 className="card-title" style={{ marginBottom: "0.85rem" }}>Core Project Details</h3>
              <div className="brief-form-grid">
                <div className="form-group">
                  <div className="form-label-row">
                    <label htmlFor="brief-overview" className="form-label">1. Project Overview</label>
                    <StatusBadge
                      label={briefDraft.overview.trim() ? "CLIENT PROVIDED" : "UNRESOLVED"}
                      variant={briefDraft.overview.trim() ? "connected" : "unclear"}
                      className="status-badge--compact"
                    />
                  </div>
                  <textarea
                    id="brief-overview"
                    className="text-area"
                    rows={3}
                    placeholder="Summarize what you want to build"
                    value={briefDraft.overview}
                    onChange={(e) => updateBriefField("overview", e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <div className="form-label-row">
                    <label htmlFor="brief-objective" className="form-label">2. Project Objectives</label>
                    <StatusBadge
                      label={briefDraft.objectives.trim() ? "CLIENT PROVIDED" : "UNRESOLVED"}
                      variant={briefDraft.objectives.trim() ? "connected" : "unclear"}
                      className="status-badge--compact"
                    />
                  </div>
                  <textarea
                    id="brief-objective"
                    className="text-area"
                    rows={3}
                    placeholder="Enter your main goals if known"
                    value={briefDraft.objectives}
                    onChange={(e) => updateBriefField("objectives", e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <div className="form-label-row">
                    <label htmlFor="brief-audience" className="form-label">3. Target Audience</label>
                    <StatusBadge
                      label={briefDraft.targetAudience.trim() ? "CLIENT PROVIDED" : "UNRESOLVED"}
                      variant={briefDraft.targetAudience.trim() ? "connected" : "unclear"}
                      className="status-badge--compact"
                    />
                  </div>
                  <input
                    id="brief-audience"
                    type="text"
                    className="text-input"
                    placeholder="Who will use this project?"
                    value={briefDraft.targetAudience}
                    onChange={(e) => updateBriefField("targetAudience", e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <div className="form-label-row">
                    <label htmlFor="brief-budget" className="form-label">9. Budget</label>
                    <StatusBadge
                      label={briefDraft.budget.trim() ? "CLIENT PROVIDED" : "UNRESOLVED"}
                      variant={briefDraft.budget.trim() ? "connected" : "unclear"}
                      className="status-badge--compact"
                    />
                  </div>
                  <input
                    id="brief-budget"
                    type="text"
                    className="text-input"
                    placeholder="Enter budget if known"
                    value={briefDraft.budget}
                    onChange={(e) => updateBriefField("budget", e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <div className="form-label-row">
                    <label htmlFor="brief-deadline" className="form-label">10. Timeline and Deadline</label>
                    <StatusBadge
                      label={briefDraft.deadline.trim() ? "CLIENT PROVIDED" : "UNRESOLVED"}
                      variant={briefDraft.deadline.trim() ? "connected" : "unclear"}
                      className="status-badge--compact"
                    />
                  </div>
                  <input
                    id="brief-deadline"
                    type="text"
                    className="text-input"
                    placeholder="Enter target date (YYYY-MM-DD) or timeframe if known"
                    value={briefDraft.deadline}
                    onChange={(e) => updateBriefField("deadline", e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="brief-responsibilities" className="form-label">Client / Team Responsibilities</label>
                  <input
                    id="brief-responsibilities"
                    type="text"
                    className="text-input"
                    placeholder="Optional notes on who provides assets or reviews"
                    value={briefDraft.responsibilities}
                    onChange={(e) => updateBriefField("responsibilities", e.target.value)}
                  />
                </div>
              </div>
            </div>

            <OptionalListField
              id="scope-heading"
              fieldKey="scope"
              label="4. Project Scope"
              placeholder="Add an included scope area"
              items={briefDraft.scope}
              onAdd={(text, origin) => addBriefListItem("scope", text, origin)}
              onRemove={(id) => removeBriefListItem("scope", id)}
            />

            <OptionalListField
              id="features-heading"
              fieldKey="features"
              label="5. Required Pages and Features"
              placeholder="Add a required page or feature"
              items={briefDraft.features}
              onAdd={(text, origin) => addBriefListItem("features", text, origin)}
              onRemove={(id) => removeBriefListItem("features", id)}
            />

            <OptionalListField
              id="content-reqs-heading"
              fieldKey="contentRequirements"
              label="7. Content Requirements"
              placeholder="Copy, images, brand assets, or documents needed"
              items={briefDraft.contentRequirements}
              onAdd={(text, origin) => addBriefListItem("contentRequirements", text, origin)}
              onRemove={(id) => removeBriefListItem("contentRequirements", id)}
            />

            <DeliverablesChecklist
              items={briefDraft.deliverables}
              onAdd={addDeliverable}
              onToggle={toggleDeliverable}
              onEdit={editDeliverable}
              onRemove={removeDeliverable}
            />

            <div className="card">
              <div className="card-header" style={{ marginBottom: 0, paddingBottom: 0, borderBottom: "none" }}>
                <div>
                  <div className="req-section__title-row">
                    <h3 className="card-title">Optional Technical &amp; Implementation Fields</h3>
                    <StatusBadge
                      label="OPTIONAL · UP TO 10% OF SCORE"
                      variant="neutral"
                      className="status-badge--compact"
                    />
                  </div>
                  <p className="card-subtitle" style={{ marginTop: "0.3rem" }}>
                    {completeness.optionalDoneCount}/{completeness.optionalTotalCount} filled (+{completeness.optionalPercent}% of 10% max). Fill only what you already know — selected Freelancers can propose these after accepting your project.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  aria-expanded={showOptionalDetails}
                  aria-controls="optional-details-panel"
                  onClick={() => setShowOptionalDetails((prev) => !prev)}
                >
                  {showOptionalDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  <span>{showOptionalDetails ? "Hide Optional Details" : "Show Optional Details"}</span>
                </button>
              </div>
            </div>

            {showOptionalDetails && (
            <div id="optional-details-panel" className="analysis-stack">

            <OptionalListField
              id="functional-reqs-heading"
              fieldKey="functional_requirements"
              label="6. Functional Requirements"
              placeholder="Optional — can be proposed by Freelancer"
              items={briefDraft.functionalRequirements}
              optional
              onAdd={(text, origin) => addBriefListItem("functionalRequirements", text, origin)}
              onRemove={(id) => removeBriefListItem("functionalRequirements", id)}
              onSuggest={handleRequestSuggestion}
              suggestBusy={suggestBusyKey === "technical:functional_requirements"}
            />

            <OptionalListField
              id="dependencies-heading"
              fieldKey="dependencies"
              label="11. Dependencies"
              placeholder="Optional — can be proposed by Freelancer"
              items={briefDraft.dependencies}
              optional
              onAdd={(text, origin) => addBriefListItem("dependencies", text, origin)}
              onRemove={(id) => removeBriefListItem("dependencies", id)}
              onSuggest={handleRequestSuggestion}
              suggestBusy={suggestBusyKey === "technical:dependencies"}
            />

            <OptionalListField
              id="technical-reqs-heading"
              fieldKey="technical_requirements"
              label="12. Technical Requirements"
              placeholder="Optional — can be proposed by Freelancer"
              items={briefDraft.technicalRequirements}
              optional
              onAdd={(text, origin) => addBriefListItem("technicalRequirements", text, origin)}
              onRemove={(id) => removeBriefListItem("technicalRequirements", id)}
              onSuggest={handleRequestSuggestion}
              suggestBusy={suggestBusyKey === "technical:technical_requirements"}
            />

            <OptionalListField
              id="technical-constraints-heading"
              fieldKey="technical_constraints"
              label="13. Technical Constraints"
              placeholder="Optional — can be proposed by Freelancer"
              items={briefDraft.technicalConstraints}
              optional
              onAdd={(text, origin) => addBriefListItem("technicalConstraints", text, origin)}
              onRemove={(id) => removeBriefListItem("technicalConstraints", id)}
              onSuggest={handleRequestSuggestion}
              suggestBusy={suggestBusyKey === "technical:technical_constraints"}
            />

            <section className="card" aria-labelledby="implementation-approach-heading">
              <div className="card-header">
                <div>
                  <div className="req-section__title-row">
                    <h3 id="implementation-approach-heading" className="card-title">
                      14. Implementation Approach
                    </h3>
                    <StatusBadge
                      label="OPTIONAL — CAN BE PROPOSED BY FREELANCER"
                      variant="neutral"
                      className="status-badge--compact"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  disabled={suggestBusyKey === "technical:implementation_approach"}
                  onClick={async () => {
                    const res = await handleRequestSuggestion({
                      category: "technical",
                      fieldKey: "implementation_approach",
                      itemLabel: "Implementation Approach",
                      currentContext: briefDraft.implementationApproach,
                    });
                    if (res) setTechApproachSuggestion(res);
                  }}
                >
                  <Sparkles size={14} />
                  <span>{suggestBusyKey === "technical:implementation_approach" ? "Thinking…" : "GET AI SUGGESTION"}</span>
                </button>
              </div>
              {techApproachSuggestion && (
                <div className="notice-box notice-box--info" style={{ marginBottom: "0.75rem", flexDirection: "column", alignItems: "flex-start", gap: "0.45rem" }}>
                  <StatusBadge label="AI SUGGESTED" variant="accent" className="status-badge--compact" />
                  <p style={{ margin: 0 }}>{techApproachSuggestion.suggestion}</p>
                  <div className="platform-inline-actions">
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => {
                        updateBriefField("implementationApproach", techApproachSuggestion.suggestion);
                        setTechApproachSuggestion(null);
                      }}
                    >
                      Use Suggestion
                    </button>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setTechApproachSuggestion(null)}>
                      Ignore
                    </button>
                  </div>
                </div>
              )}
              <textarea
                className="text-area"
                rows={3}
                placeholder="Optional — can be proposed by Freelancer"
                value={briefDraft.implementationApproach}
                onChange={(e) => updateBriefField("implementationApproach", e.target.value)}
              />
            </section>

            <OptionalListField
              id="acceptance-heading"
              fieldKey="acceptance_criteria"
              label="15. Acceptance Criteria"
              placeholder="Optional — can be proposed by Freelancer"
              items={briefDraft.acceptanceCriteria}
              optional
              onAdd={(text, origin) => addBriefListItem("acceptanceCriteria", text, origin)}
              onRemove={(id) => removeBriefListItem("acceptanceCriteria", id)}
              onSuggest={handleRequestSuggestion}
              suggestBusy={suggestBusyKey === "technical:acceptance_criteria"}
            />

            <OptionalListField
              id="testing-reqs-heading"
              fieldKey="testing_requirements"
              label="16. Testing Requirements"
              placeholder="Optional — can be proposed by Freelancer"
              items={briefDraft.testingRequirements}
              optional
              onAdd={(text, origin) => addBriefListItem("testingRequirements", text, origin)}
              onRemove={(id) => removeBriefListItem("testingRequirements", id)}
              onSuggest={handleRequestSuggestion}
              suggestBusy={suggestBusyKey === "technical:testing_requirements"}
            />

            <OptionalListField
              id="integration-reqs-heading"
              fieldKey="integration_requirements"
              label="17. Integration Requirements"
              placeholder="Optional — can be proposed by Freelancer"
              items={briefDraft.integrationRequirements}
              optional
              onAdd={(text, origin) => addBriefListItem("integrationRequirements", text, origin)}
              onRemove={(id) => removeBriefListItem("integrationRequirements", id)}
              onSuggest={handleRequestSuggestion}
              suggestBusy={suggestBusyKey === "technical:integration_requirements"}
            />

            <OptionalListField
              id="special-reqs-heading"
              fieldKey="special_requirements"
              label="18. Special Requirements"
              placeholder="Optional — can be proposed by Freelancer"
              items={briefDraft.specialRequirements}
              optional
              onAdd={(text, origin) => addBriefListItem("specialRequirements", text, origin)}
              onRemove={(id) => removeBriefListItem("specialRequirements", id)}
              onSuggest={handleRequestSuggestion}
              suggestBusy={suggestBusyKey === "technical:special_requirements"}
            />
            </div>
            )}

            <div className="bs-continue-row">
              <span className="card-subtitle">
                Optional details filled: <strong>{completeness.optionalDoneCount} / {completeness.optionalTotalCount}</strong> (+<strong>{completeness.optionalPercent}%</strong> of 10% max · never blocks publishing).
              </span>
              <button type="button" className="btn btn--primary" onClick={handleUnlockSavePublish}>
                <span>CONTINUE TO SAVE &amp; PUBLISH</span>
                <ArrowRight size={16} />
              </button>
            </div>
          </section>
        </>
      )}

      {/* 05 — SAVE, APPROVE & PUBLISH */}
      {unlockedStep >= 5 && (
        <>
          <hr className="bs-divider" />
          <section id="section-05-save" className="bs-section" aria-label="Save, Approve and Publish">
            <SectionHeading
              number="05 — SAVE, APPROVE & PUBLISH"
              title="Pre-Publish Summary & Actions"
              subtitle="Saving a draft keeps your project private. Approval and publishing each require your explicit confirmation."
            />

            <div className="card analysis-stack">
              <div className="bs-completeness-row">
                <OrbitalProgressRing
                  percent={completeness.percent}
                  size={84}
                  stroke={7}
                  sublabel="OVERALL"
                />
                <div style={{ flex: 1, minWidth: "220px" }}>
                  <h3 className="card-title">{trimmedTitle || "Untitled Project"}</h3>
                  <p className="card-subtitle">
                    Core (90% max): <strong>{completeness.doneCount}/{completeness.totalCount}</strong> ({completeness.corePercent}%) · Optional Details (10% max):{" "}
                    <strong>{completeness.optionalDoneCount}/{completeness.optionalTotalCount}</strong> (+{completeness.optionalPercent}%) · Confirmed:{" "}
                    <strong>{confirmedReview.length}</strong> · Unclear:{" "}
                    <strong>{unclearReview.length}</strong> · Missing:{" "}
                    <strong>{missingReview.length}</strong> · Accepted AI Suggestions:{" "}
                    <strong>{acceptedAiSuggestionsCount}</strong> · Deliverables:{" "}
                    <strong>{(briefDraft.deliverables || []).length}</strong> · Unresolved Decisions:{" "}
                    <strong>{unresolvedDecisionsCount}</strong>
                  </p>
                </div>
              </div>

              <div className="bs-check-grid">
                {completeness.checks.map((item) => (
                  <a
                    key={item.key}
                    href={item.anchor}
                    className={`bs-status-chip ${item.done ? "is-done" : "is-tbc"}`}
                  >
                    {item.done ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                    <span>{item.label}</span>
                    <small>{item.done ? "Ready" : "Unresolved"}</small>
                  </a>
                ))}
              </div>

              <div className="card-header" style={{ paddingBottom: "0.85rem", marginBottom: 0 }}>
                <div>
                  <h3 className="card-title">Target Client Project</h3>
                  <p className="card-subtitle">
                    {linkedProject
                      ? `Linked to "${linkedProject.title}" (${linkedProject.status}${linkedProject.brief_approved ? " · Brief Approved" : " · Draft"})`
                      : "Click Save Project Draft to persist this project in Supabase."}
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
                  <span>{savingDraft ? "Saving…" : linkedProject ? "SAVE BRIEF CHANGES" : "SAVE PROJECT DRAFT"}</span>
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
                        ? "BRIEF APPROVED"
                        : "APPROVE PROJECT BRIEF"}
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
                  <span>{publishing ? "Publishing…" : "PUBLISH PROJECT"}</span>
                </button>

                <button type="button" className="btn btn--ghost btn--sm" onClick={handleDownloadMarkdown}>
                  <Download size={14} />
                  <span>Export .md</span>
                </button>

                <CopyButton
                  text={markdownBrief}
                  label="Copy Brief"
                  copiedLabel="Copied"
                  variant="ghost"
                  onResult={showToast}
                />

                <button type="button" className="btn btn--ghost btn--sm" onClick={() => scrollToSection("section-03-brief")}>
                  <RefreshCw size={14} />
                  <span>Back to Edit Brief</span>
                </button>
              </div>

              <p className="card-subtitle">
                Saved drafts and published projects appear in{" "}
                <Link href="/client/projects" className="inline-link">
                  My Projects
                </Link>
                . Optional technical fields left empty can be proposed by your selected Freelancer after accepting the project.
              </p>

              <details className="bs-source-details" open>
                <summary>
                  <FileText size={14} style={{ display: "inline", verticalAlign: "-2px", marginRight: "0.35rem" }} />
                  Project&apos;s Brief
                </summary>
                <pre className="markdown-preview" style={{ marginTop: "0.75rem" }}>
                  {markdownBrief}
                </pre>
              </details>
            </div>
          </section>
        </>
      )}

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
