"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Edit3,
  HelpCircle,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Rocket,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { createClientProject } from "@/lib/api";
import {
  computeCoPilotProgressCounts,
  converseCoPilot,
  COPILOT_STATUS_LABELS,
  createInitialStages,
  executeCoPilotDeliverable,
  explainCoPilotRecommendation,
  loadStoredCoPilotSessions,
  MAX_COPILOT_INPUT_CHARS,
  parseNumberedOptionInput,
  saveStoredCoPilotSessions,
  streamCoPilotAnalysis,
} from "@/lib/copilotApi";
import CoPilotStages from "@/components/copilot/CoPilotStages";
import CoPilotQuestionWizard from "@/components/copilot/CoPilotQuestionWizard";
import CoPilotPlanView from "@/components/copilot/CoPilotPlanView";
import CoPilotExecutionView from "@/components/copilot/CoPilotExecutionView";

const TABS = [
  { id: "overview", label: "Overview & Chat" },
  { id: "clarify", label: "Clarify" },
  { id: "recommendations", label: "Recommendations" },
  { id: "plan", label: "Project Plan" },
  { id: "execution", label: "Execution" },
];

export default function BriefReadyCoPilot() {
  const { platformProfile, getAccessToken } = useAuth();
  const isClientUser = platformProfile?.account_role === "client";

  const [open, setOpen] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState("");
  const [draftInput, setDraftInput] = useState("");
  const [editingOriginal, setEditingOriginal] = useState(false);
  const [stages, setStages] = useState(createInitialStages);
  const [analysing, setAnalysing] = useState(false);
  const [analysisError, setAnalysisError] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [execError, setExecError] = useState("");
  const [activeTab, setActiveTab] = useState("overview");
  const [chatMessage, setChatMessage] = useState("");
  const [questionIndex, setQuestionIndex] = useState(0);
  const [draftAnswers, setDraftAnswers] = useState({});
  const [modifyDrafts, setModifyDrafts] = useState({});
  const [editingRecId, setEditingRecId] = useState("");
  const [editingSummary, setEditingSummary] = useState(false);
  const [summaryForm, setSummaryForm] = useState(null);
  const [explainDetails, setExplainDetails] = useState({});
  const [savingProject, setSavingProject] = useState(false);
  const [notice, setNotice] = useState("");
  const [mounted, setMounted] = useState(false);

  const abortRef = useRef(null);
  const hydratedRef = useRef(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Restore active browser-tab Co-Pilot sessions cleanly.
  useEffect(() => {
    const stored = loadStoredCoPilotSessions();
    if (stored.length > 0) {
      setSessions(stored);
      setActiveSessionId(stored[0].session_id);
      setDraftInput(stored[0].original_input || "");
    }
    hydratedRef.current = true;
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    saveStoredCoPilotSessions(sessions);
  }, [sessions]);

  // Escape minimizes overlay without discarding session state.
  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const activeSession = useMemo(
    () => sessions.find((s) => s.session_id === activeSessionId) || null,
    [sessions, activeSessionId]
  );

  const counts = useMemo(
    () => computeCoPilotProgressCounts(activeSession),
    [activeSession]
  );

  const flashNotice = useCallback((msg) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 3600);
  }, []);

  const upsertSession = useCallback((nextState) => {
    setSessions((prev) => {
      const exists = prev.some((s) => s.session_id === nextState.session_id);
      if (exists) {
        return prev.map((s) => (s.session_id === nextState.session_id ? nextState : s));
      }
      return [nextState, ...prev].slice(0, 6);
    });
    setActiveSessionId(nextState.session_id);
  }, []);

  const handleStartNewSession = () => {
    abortRef.current?.abort();
    setAnalysing(false);
    setAnalysisError("");
    setActionError("");
    setExecError("");
    setActiveSessionId("");
    setDraftInput("");
    setEditingOriginal(false);
    setStages(createInitialStages());
    setActiveTab("overview");
    setEditingSummary(false);
    setSummaryForm(null);
    setQuestionIndex(0);
    setDraftAnswers({});
  };

  const handleSelectSession = (id) => {
    const found = sessions.find((s) => s.session_id === id);
    if (!found) return;
    setActiveSessionId(found.session_id);
    setDraftInput(found.original_input || "");
    setEditingOriginal(false);
    setAnalysisError("");
    setActionError("");
    setExecError("");
    setEditingSummary(false);
    setQuestionIndex(0);
    setDraftAnswers({});
    setActiveTab("overview");
  };

  const handleRunAnalysis = async (event) => {
    event?.preventDefault?.();
    const clean = draftInput.trim();
    if (clean.length < 5) {
      setAnalysisError("Please describe your project idea (at least 5 characters) before analysing.");
      return;
    }
    if (clean.length > MAX_COPILOT_INPUT_CHARS) {
      setAnalysisError(`Input exceeds the ${MAX_COPILOT_INPUT_CHARS.toLocaleString()} character limit.`);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setAnalysing(true);
    setAnalysisError("");
    setActionError("");
    setExecError("");
    setEditingOriginal(false);
    setStages(createInitialStages());

    const result = await streamCoPilotAnalysis({
      rawInput: clean,
      sessionId: editingOriginal && activeSession ? activeSession.session_id : null,
      signal: controller.signal,
      onStage: (stageEvent) => {
        setStages((prev) =>
          prev.map((s) =>
            s.id === stageEvent.stage_id
              ? {
                  ...s,
                  status: stageEvent.status || s.status,
                  message: stageEvent.message || s.message,
                }
              : s
          )
        );
      },
    });

    setAnalysing(false);
    if (!result.ok) {
      if (result.aborted) return;
      setAnalysisError(result.error || "Analysis failed safely. Please retry.");
      if (result.failedStage) {
        setStages((prev) =>
          prev.map((s) =>
            s.id === result.failedStage
              ? { ...s, status: "error", message: result.error || "Stage failed." }
              : s
          )
        );
      }
      return;
    }

    upsertSession(result.sessionState);
    setQuestionIndex(0);
    setDraftAnswers({});
    setActiveTab("overview");
    const qCount = (result.sessionState.clarifications || []).filter((q) => q.status === "PENDING").length;
    flashNotice(
      qCount > 0
        ? `Asking ${qCount} question${qCount === 1 ? "" : "s"} — enter an option number or click an answer below.`
        : "Analysis complete — review your summary, recommendations, and project plan."
    );
  };

  const runConverse = async (payload, successMsg) => {
    if (!activeSession || busy) return;
    setBusy(true);
    setActionError("");
    try {
      const res = await converseCoPilot({
        session_state: activeSession,
        ...payload,
      });
      if (!res.ok || !res.data?.session_state) {
        setActionError(res.error || "Unable to update project right now. Please retry.");
        return;
      }
      upsertSession(res.data.session_state);
      if (res.data.changes_made?.length) {
        flashNotice(successMsg || res.data.action_summary || "Project plan updated.");
      } else if (successMsg) {
        flashNotice(successMsg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleFinishClarificationBatch = async (answersMap) => {
    if (!activeSession) return;
    const entries = Object.values(answersMap || {});
    if (entries.length === 0) return;
    setDraftAnswers({});
    setQuestionIndex(0);
    await runConverse(
      {
        action_type: "clarification_batch",
        clarification_answers: entries.map((e) => ({
          question_id: e.question_id,
          answer: e.answer || "",
          status: e.status === "SKIPPED" ? "SKIPPED" : "ANSWERED",
        })),
      },
      "All answers applied — project plan updated!"
    );
  };

  const handleSkipAllRemaining = async () => {
    if (!activeSession) return;
    const nextDrafts = { ...draftAnswers };
    for (const q of activeSession.clarifications || []) {
      if (!nextDrafts[q.id] && q.status === "PENDING") {
        nextDrafts[q.id] = { question_id: q.id, answer: "", status: "SKIPPED" };
      }
    }
    await handleFinishClarificationBatch(nextDrafts);
  };

  const handleChatSend = async (e) => {
    e.preventDefault();
    const text = chatMessage.trim();
    if (!text || !activeSession || busy) return;
    setChatMessage("");

    // Natural command shortcut to enter execution workspace.
    if (/^(start|begin)\s+(project\s+)?execution\b/i.test(text)) {
      handleApproveAndExecute();
      return;
    }

    // If the user types a bare number (e.g. "1", "2", "1, 3") or "skip" while a question
    // wizard is awaiting input, apply it straight to the active question and advance!
    const questions = activeSession.clarifications || [];
    const currentQ = questions[questionIndex];
    if (currentQ && !draftAnswers[currentQ.id] && currentQ.status === "PENDING") {
      const parsed = parseNumberedOptionInput(text, currentQ.suggested_answers || []);
      if (parsed.kind === "options" || parsed.kind === "skip") {
        const nextDrafts = {
          ...draftAnswers,
          [currentQ.id]: {
            question_id: currentQ.id,
            status: parsed.kind === "skip" ? "SKIPPED" : "ANSWERED",
            answer: parsed.kind === "skip" ? "" : parsed.answer,
          },
        };
        setDraftAnswers(nextDrafts);
        let nextIdx = -1;
        for (let i = questionIndex + 1; i < questions.length; i += 1) {
          if (!nextDrafts[questions[i].id] && questions[i].status === "PENDING") {
            nextIdx = i;
            break;
          }
        }
        if (nextIdx >= 0) {
          setQuestionIndex(nextIdx);
          flashNotice(`Recorded option ${parsed.kind === "skip" ? "(skipped)" : parsed.indices.join(", ")} — showing question ${nextIdx + 1}/${questions.length}.`);
        } else {
          await handleFinishClarificationBatch(nextDrafts);
        }
        return;
      }
    }

    await runConverse({ action_type: "chat", message: text });
  };

  const handleRecDecision = async (rec, decision, note = "") => {
    setEditingRecId("");
    await runConverse(
      {
        action_type: "recommendation_decision",
        recommendation_id: rec.id,
        recommendation_decision: decision,
        recommendation_note: note,
        message: note,
      },
      decision === "ACCEPT"
        ? `Accepted "${rec.title}" and updated plan.`
        : decision === "REJECT"
          ? `Rejected "${rec.title}".`
          : `Updated "${rec.title}" with your customization.`
    );
  };

  const handleExplainRec = async (rec) => {
    if (!activeSession || busy) return;
    setBusy(true);
    setActionError("");
    try {
      const res = await explainCoPilotRecommendation({
        session_state: activeSession,
        recommendation_id: rec.id,
      });
      if (!res.ok || !res.data) {
        setActionError(res.error || "Unable to explain recommendation right now.");
        return;
      }
      setExplainDetails((prev) => ({
        ...prev,
        [rec.id]: {
          explanation: res.data.explanation,
          when_essential: res.data.when_essential,
          tradeoffs: res.data.tradeoffs || [],
        },
      }));
      if (res.data.session_state) upsertSession(res.data.session_state);
    } finally {
      setBusy(false);
    }
  };

  const handleOpenSummaryEdit = () => {
    if (!activeSession?.summary) return;
    setSummaryForm({
      project_title: activeSession.summary.project_title || "",
      project_category: activeSession.summary.project_category || "",
      purpose: activeSession.summary.purpose || "",
      main_objective: activeSession.summary.main_objective || "",
      problem_being_solved: activeSession.summary.problem_being_solved || "",
      intended_users: (activeSession.summary.intended_users || []).join(", "),
      expected_outcome: activeSession.summary.expected_outcome || "",
      key_functionality: (activeSession.summary.key_functionality || []).join("\n"),
      constraints: (activeSession.summary.constraints || []).join("\n"),
    });
    setEditingSummary(true);
  };

  const handleSaveSummary = async (e) => {
    e.preventDefault();
    if (!summaryForm || !activeSession) return;
    setEditingSummary(false);
    await runConverse(
      {
        action_type: "edit_summary",
        summary_edits: {
          project_title: summaryForm.project_title.trim(),
          project_category: summaryForm.project_category.trim(),
          purpose: summaryForm.purpose.trim(),
          main_objective: summaryForm.main_objective.trim(),
          problem_being_solved: summaryForm.problem_being_solved.trim(),
          intended_users: summaryForm.intended_users.split(",").map((x) => x.trim()).filter(Boolean),
          expected_outcome: summaryForm.expected_outcome.trim(),
          key_functionality: summaryForm.key_functionality.split("\n").map((x) => x.trim()).filter(Boolean),
          constraints: summaryForm.constraints.split("\n").map((x) => x.trim()).filter(Boolean),
        },
      },
      "Summary corrections applied and plan reconciled."
    );
  };

  const handleApproveAndExecute = () => {
    if (!activeSession) return;
    const updated = {
      ...activeSession,
      plan_approved: true,
      status: activeSession.deliverables?.length ? "IN_PROGRESS" : "READY_FOR_EXECUTION",
    };
    upsertSession(updated);
    setActiveTab("execution");
    flashNotice("Plan approved — choose any deliverable below to start execution.");
  };

  const handleGenerateDeliverable = async ({ deliverableType = null, requestText = "" }) => {
    if (!activeSession || busy) return;
    setBusy(true);
    setExecError("");
    try {
      const res = await executeCoPilotDeliverable({
        session_state: activeSession,
        deliverable_type: deliverableType,
        request_text: requestText,
      });
      if (!res.ok || !res.data?.session_state) {
        setExecError(res.error || "Execution request failed safely.");
        return;
      }
      upsertSession(res.data.session_state);
      if (!res.data.executed && res.data.unsupported_reason) {
        setExecError(res.data.unsupported_reason);
      } else {
        flashNotice(res.data.assistant_message || "Deliverable generated.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReviseDeliverable = async (targetDeliverableId, revisionInstruction) => {
    if (!activeSession || busy) return;
    setBusy(true);
    setExecError("");
    try {
      const res = await executeCoPilotDeliverable({
        session_state: activeSession,
        target_deliverable_id: targetDeliverableId,
        revision_instruction: revisionInstruction,
      });
      if (!res.ok || !res.data?.session_state) {
        setExecError(res.error || "Unable to revise deliverable.");
        return;
      }
      upsertSession(res.data.session_state);
      if (!res.data.executed && res.data.unsupported_reason) {
        setExecError(res.data.unsupported_reason);
      } else {
        flashNotice("Deliverable updated.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveToClientProjects = async () => {
    if (!activeSession || !isClientUser || savingProject) return;
    setSavingProject(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        setActionError("Session expired. Sign in again to save directly to My Projects.");
        return;
      }
      const p = activeSession.plan;
      const res = await createClientProject(
        {
          title: (p.project_title || activeSession.summary.project_title).slice(0, 200),
          description: (activeSession.original_input || p.overview || "").slice(0, 20000),
          required_skills: (p.recommended_technologies || []).slice(0, 20),
          deliverables: (p.expected_deliverables || []).slice(0, 30).map((title, idx) => ({
            id: `cp-del-${Date.now()}-${idx}`,
            title: title.slice(0, 200),
            status: "pending",
          })),
          status: "DRAFT",
          brief_snapshot: {
            source: "briefready_ai",
            project_title: p.project_title,
            project_summary: p.overview,
            original_request: activeSession.original_input,
            confirmed_count: activeSession.confirmed_requirements.length,
            unclear_count: activeSession.unclear_requirements.length,
            missing_count: activeSession.missing_requirements.length,
            confirmed_requirements: activeSession.confirmed_requirements.map((c) => ({
              requirement: c.text,
              source_excerpt: c.source_excerpt,
              status: "CONFIRMED",
            })),
            unclear_requirements: activeSession.unclear_requirements.map((u) => ({
              requirement: u.text,
              source_excerpt: u.source_excerpt,
              issue: u.issue,
              status: "UNRESOLVED",
            })),
            missing_requirements: activeSession.missing_requirements.map((m) => ({
              requirement: m.text,
              reason: m.issue,
              status: "UNRESOLVED",
            })),
            clarification_questions: activeSession.clarifications.map((q) => ({
              priority: q.priority,
              question: q.question,
              related_requirement: q.related_area,
            })),
            project_brief: {
              overview: p.overview,
              objective: (p.main_objectives || []).join("; "),
              target_audience: (p.target_users || []).join(", "),
              features: p.core_features || [],
              acceptance_criteria: p.completion_criteria || [],
            },
          },
        },
        token
      );
      if (!res.ok) {
        setActionError(res.error || "Unable to save project to My Projects.");
        return;
      }
      flashNotice("Saved draft to your Client Projects workspace.");
    } finally {
      setSavingProject(false);
    }
  };

  const currentStatus = analysing
    ? "ANALYSING"
    : activeSession
      ? activeSession.status
      : "IDLE";

  return (
    <>
      {/* Compact Hero CTA Trigger — sits cleanly inside #home .cx-hero__actions */}
      <button
        type="button"
        className="cx-btn cp-hero-trigger"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Sparkles size={15} aria-hidden="true" />
        <span>{activeSession ? "Continue with AI" : "Start with AI"}</span>
        <ArrowRight size={14} aria-hidden="true" />
      </button>

      {/* Expanded Homepage Co-Pilot Workspace Overlay (portal to body so it sits cleanly above navbar) */}
      {open && mounted && createPortal(
        <div
          className="cp-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="BriefReady AI Intelligent Project Co-Pilot Workspace"
        >
          <div className="cp-workspace">
            {/* Top Bar */}
            <header className="cp-topbar">
              <div className="cp-row-inline">
                <span className="cp-brand-mark" aria-hidden="true">
                  <Sparkles size={16} />
                </span>
                <div>
                  <strong className="cp-topbar__title">BRIEFREADY AI</strong>
                  <span className="cp-topbar__sub">Intelligent Project Co-Pilot</span>
                </div>
                <span className={`cp-status-pill cp-status-pill--${String(currentStatus).toLowerCase()}`}>
                  {COPILOT_STATUS_LABELS[currentStatus] || currentStatus}
                </span>
              </div>

              <div className="cp-inline-actions">
                {sessions.length > 0 && (
                  <button
                    type="button"
                    className="cp-btn cp-btn--ghost cp-btn--sm"
                    onClick={handleStartNewSession}
                  >
                    <Plus size={14} />
                    <span>New Session</span>
                  </button>
                )}
                <button
                  type="button"
                  className="cp-icon-close"
                  onClick={() => setOpen(false)}
                  aria-label="Close Co-Pilot overlay (keeps session saved)"
                  title="Minimize (keeps active session)"
                >
                  <X size={18} />
                </button>
              </div>
            </header>

            {/* Independent Session Switcher + Real Progress Counters */}
            {(sessions.length > 1 || activeSession) && (
              <div className="cp-meta-bar">
                {sessions.length > 1 && (
                  <div className="cp-chip-row" aria-label="Active project sessions">
                    {sessions.map((s) => (
                      <button
                        key={s.session_id}
                        type="button"
                        className={`cp-tab-chip ${s.session_id === activeSessionId ? "is-active" : ""}`}
                        onClick={() => handleSelectSession(s.session_id)}
                      >
                        {s.summary?.project_title || "Untitled idea"}
                      </button>
                    ))}
                  </div>
                )}

                {activeSession && (
                  <div className="cp-counters" aria-label="Project progress counts">
                    <span><strong>{counts.planningStagesDone}/{counts.planningStagesTotal}</strong> stages</span>
                    <span><strong>{counts.pendingClarifications}</strong> open questions</span>
                    <span><strong>{counts.acceptedRecommendations}</strong> accepted recs</span>
                    <span><strong>{counts.generatedDeliverables}</strong> deliverables</span>
                    <span><strong>{counts.remainingTasks}</strong> remaining tasks</span>
                    {counts.unresolvedConflicts > 0 && (
                      <span className="cp-warn"><strong>{counts.unresolvedConflicts}</strong> conflict(s)</span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Body */}
            <div className="cp-body">
              {notice && (
                <div className="cp-alert cp-alert--ok" role="status">
                  <CheckCircle2 size={15} />
                  <span>{notice}</span>
                </div>
              )}

              {actionError && (
                <div className="cp-alert cp-alert--error" role="alert">
                  <AlertTriangle size={15} />
                  <span>{actionError}</span>
                </div>
              )}

              {/* Input View (New idea or Edit & Resubmit) */}
              {(!activeSession || editingOriginal) && !analysing && (
                <form className="cp-input-shell" onSubmit={handleRunAnalysis}>
                  <div>
                    <span className="cp-eyebrow">BRIEFREADY AI // INTELLIGENT PROJECT CO-PILOT</span>
                    <h3 className="cp-panel-title cp-panel-title--hero">
                      {editingOriginal
                        ? "Edit & Re-Analyse Your Idea"
                        : "From your idea to a complete project."}
                    </h3>
                    <p className="cp-muted">
                      Give us your idea, even if it is incomplete. Our AI understands your vision,
                      discovers what is missing, recommends what you need and helps turn your idea
                      into an actionable project.
                    </p>
                    <p className="cp-tagline-inline">
                      Your idea. Our intelligence. A clear path forward.
                    </p>
                  </div>

                  <textarea
                    className="cp-textarea"
                    rows={8}
                    maxLength={MAX_COPILOT_INPUT_CHARS}
                    placeholder="Example: I have an idea to build an application that helps students find part-time jobs near campus, with employer posting, quick applications, and verified listings…"
                    value={draftInput}
                    onChange={(e) => {
                      setDraftInput(e.target.value);
                      if (analysisError) setAnalysisError("");
                    }}
                    aria-label="Describe your project idea or requirements"
                  />

                  <div className="cp-row-between">
                    <span className="cp-micro">
                      {draftInput.length.toLocaleString()} / {MAX_COPILOT_INPUT_CHARS.toLocaleString()} chars · Sessions stay private in this browser tab.
                    </span>
                    <div className="cp-inline-actions">
                      {editingOriginal && (
                        <button
                          type="button"
                          className="cp-btn cp-btn--ghost cp-btn--sm"
                          onClick={() => setEditingOriginal(false)}
                        >
                          Cancel Edit
                        </button>
                      )}
                      <button
                        type="button"
                        className="cp-btn cp-btn--ghost cp-btn--sm"
                        onClick={() => {
                          setDraftInput("");
                          setAnalysisError("");
                        }}
                      >
                        <Trash2 size={13} />
                        <span>Clear</span>
                      </button>
                      <button
                        type="submit"
                        className="cp-btn cp-btn--primary"
                        disabled={draftInput.trim().length < 5}
                      >
                        <Sparkles size={14} />
                        <span>Analyse My Idea</span>
                      </button>
                    </div>
                  </div>

                  {analysisError && (
                    <div className="cp-alert cp-alert--error" role="alert">
                      <AlertTriangle size={16} />
                      <span>{analysisError}</span>
                    </div>
                  )}
                </form>
              )}

              {/* Live 7-Stage Real Backend SSE Progress */}
              {(analysing || (!activeSession && analysisError)) && (
                <CoPilotStages
                  stages={stages}
                  error={analysisError}
                  onRetry={() => handleRunAnalysis()}
                />
              )}

              {/* Active Session Tabs & Workspace */}
              {activeSession && !analysing && !editingOriginal && (
                <>
                  <nav className="cp-tabs" aria-label="Co-Pilot sections">
                    {TABS.map((tab) => {
                      const badge =
                        tab.id === "clarify" && counts.pendingClarifications > 0
                          ? counts.pendingClarifications
                          : tab.id === "recommendations"
                            ? (activeSession.recommendations || []).filter((r) => r.status === "PENDING").length
                            : tab.id === "execution"
                              ? counts.generatedDeliverables
                              : 0;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          className={`cp-tab ${activeTab === tab.id ? "is-active" : ""}`}
                          onClick={() => setActiveTab(tab.id)}
                        >
                          <span>{tab.label}</span>
                          {badge > 0 && <span className="cp-tab-badge">{badge}</span>}
                        </button>
                      );
                    })}
                  </nav>

                  {/* TAB 1: Overview, Summary, Requirement Lanes & Continuous Conversation */}
                  {activeTab === "overview" && (
                    <div className="cp-section-stack">
                      <div className="cp-card cp-card--accent">
                        <div className="cp-row-between">
                          <div>
                            <span className="cp-eyebrow">
                              {activeSession.summary.project_category} · AUTOMATIC PROJECT SUMMARY
                            </span>
                            <h3 className="cp-panel-title">{activeSession.summary.project_title}</h3>
                          </div>
                          <div className="cp-inline-actions">
                            <button
                              type="button"
                              className="cp-btn cp-btn--ghost cp-btn--sm"
                              onClick={() => {
                                setDraftInput(activeSession.original_input || "");
                                setEditingOriginal(true);
                              }}
                            >
                              <Edit3 size={13} />
                              <span>Edit Input</span>
                            </button>
                            <button
                              type="button"
                              className="cp-btn cp-btn--secondary cp-btn--sm"
                              onClick={handleOpenSummaryEdit}
                            >
                              <Edit3 size={13} />
                              <span>Edit Summary</span>
                            </button>
                            <button
                              type="button"
                              className="cp-btn cp-btn--primary cp-btn--sm"
                              onClick={handleApproveAndExecute}
                            >
                              <Rocket size={13} />
                              <span>START PROJECT EXECUTION</span>
                            </button>
                          </div>
                        </div>

                        {editingSummary && summaryForm ? (
                          <form className="cp-summary-form" onSubmit={handleSaveSummary}>
                            <label className="cp-field"><span>Project Title</span><input className="cp-input" value={summaryForm.project_title} onChange={(e) => setSummaryForm({ ...summaryForm, project_title: e.target.value })} /></label>
                            <label className="cp-field"><span>Category</span><input className="cp-input" value={summaryForm.project_category} onChange={(e) => setSummaryForm({ ...summaryForm, project_category: e.target.value })} /></label>
                            <label className="cp-field"><span>Main Objective</span><input className="cp-input" value={summaryForm.main_objective} onChange={(e) => setSummaryForm({ ...summaryForm, main_objective: e.target.value })} /></label>
                            <label className="cp-field"><span>Intended Users (comma-separated)</span><input className="cp-input" value={summaryForm.intended_users} onChange={(e) => setSummaryForm({ ...summaryForm, intended_users: e.target.value })} /></label>
                            <label className="cp-field cp-span-full"><span>Purpose</span><textarea className="cp-textarea cp-textarea--sm" rows={2} value={summaryForm.purpose} onChange={(e) => setSummaryForm({ ...summaryForm, purpose: e.target.value })} /></label>
                            <label className="cp-field cp-span-full"><span>Problem Being Solved</span><textarea className="cp-textarea cp-textarea--sm" rows={2} value={summaryForm.problem_being_solved} onChange={(e) => setSummaryForm({ ...summaryForm, problem_being_solved: e.target.value })} /></label>
                            <label className="cp-field cp-span-full"><span>Key Functionality (one per line)</span><textarea className="cp-textarea cp-textarea--sm" rows={3} value={summaryForm.key_functionality} onChange={(e) => setSummaryForm({ ...summaryForm, key_functionality: e.target.value })} /></label>
                            <label className="cp-field cp-span-full"><span>Constraints (one per line)</span><textarea className="cp-textarea cp-textarea--sm" rows={2} value={summaryForm.constraints} onChange={(e) => setSummaryForm({ ...summaryForm, constraints: e.target.value })} /></label>
                            <div className="cp-span-full cp-inline-actions">
                              <button type="submit" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy}>Save &amp; Reconcile Plan</button>
                              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setEditingSummary(false)}>Cancel</button>
                            </div>
                          </form>
                        ) : (
                          <div className="cp-summary-grid">
                            <div><span className="cp-micro">OBJECTIVE</span><p>{activeSession.summary.main_objective || "Not stated yet"}</p></div>
                            <div><span className="cp-micro">PROBLEM</span><p>{activeSession.summary.problem_being_solved || "Not stated yet"}</p></div>
                            <div><span className="cp-micro">USERS</span><p>{(activeSession.summary.intended_users || []).join(", ") || "Not stated yet"}</p></div>
                            <div><span className="cp-micro">OUTCOME</span><p>{activeSession.summary.expected_outcome || "Not stated yet"}</p></div>
                          </div>
                        )}
                      </div>

                      {activeSession.conflicts?.length > 0 && (
                        <div className="cp-card cp-card--conflict">
                          <h4 className="cp-card-heading">Conflicting Requirements Detected ({activeSession.conflicts.length})</h4>
                          <ul className="cp-task-list">
                            {activeSession.conflicts.map((cf) => (
                              <li key={cf.id} className="cp-task-item">
                                <strong>{cf.topic}</strong>
                                <p className="cp-muted">“{cf.statement_a}” vs. “{cf.statement_b}”</p>
                                <p className="cp-micro">{cf.explanation}</p>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="cp-grid-2">
                        <div className="cp-card">
                          <h4 className="cp-card-heading">A. Confirmed Requirements ({activeSession.confirmed_requirements.length})</h4>
                          <ul className="cp-req-list">
                            {activeSession.confirmed_requirements.map((item) => (
                              <li key={item.id} className="cp-req cp-req--confirmed">
                                <span>{item.text}</span>
                                {item.source_excerpt && <q className="cp-quote">“{item.source_excerpt}”</q>}
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="cp-card">
                          <h4 className="cp-card-heading">B. Inferred Intentions ({activeSession.inferred_intentions.length})</h4>
                          <p className="cp-micro" style={{ marginBottom: "0.45rem" }}>Interpreted from context — confirm before locking scope.</p>
                          <ul className="cp-req-list">
                            {activeSession.inferred_intentions.length === 0 ? (
                              <li className="cp-muted">None inferred.</li>
                            ) : (
                              activeSession.inferred_intentions.map((item) => (
                                <li key={item.id} className="cp-req cp-req--inferred"><span>{item.text}</span></li>
                              ))
                            )}
                          </ul>
                        </div>

                        <div className="cp-card">
                          <h4 className="cp-card-heading">C. Unclear Requirements ({activeSession.unclear_requirements.length})</h4>
                          <ul className="cp-req-list">
                            {activeSession.unclear_requirements.length === 0 ? (
                              <li className="cp-muted">No ambiguous statements detected.</li>
                            ) : (
                              activeSession.unclear_requirements.map((item) => (
                                <li key={item.id} className="cp-req cp-req--unclear">
                                  <span>{item.text}</span>
                                  {item.source_excerpt && <q className="cp-quote">“{item.source_excerpt}”</q>}
                                  {item.issue && <small className="cp-micro">{item.issue}</small>}
                                </li>
                              ))
                            )}
                          </ul>
                        </div>

                        <div className="cp-card">
                          <h4 className="cp-card-heading">D. Missing Requirements ({activeSession.missing_requirements.length})</h4>
                          <ul className="cp-req-list">
                            {activeSession.missing_requirements.length === 0 ? (
                              <li className="cp-muted">No critical omissions detected.</li>
                            ) : (
                              activeSession.missing_requirements.map((item) => (
                                <li key={item.id} className="cp-req cp-req--missing">
                                  <span>{item.text}</span>
                                  {item.issue && <small className="cp-micro">{item.issue}</small>}
                                </li>
                              ))
                            )}
                          </ul>
                        </div>
                      </div>

                      {/* Continuous Context-Aware Conversation */}
                      <div className="cp-card">
                        <h4 className="cp-card-heading">
                          <MessageSquare size={14} style={{ display: "inline", verticalAlign: "-2px", marginRight: "0.35rem" }} />
                          Project Conversation &amp; Live Revisions
                        </h4>
                        <div className="cp-thread">
                          {(activeSession.history || []).slice(-10).map((turn, idx) => (
                            <div key={`${turn.timestamp}-${idx}`} className={`cp-msg cp-msg--${turn.role}`}>
                              <span className="cp-micro">{turn.role === "user" ? "YOU" : "BRIEFREADY AI"}</span>
                              <p>{turn.message}</p>
                            </div>
                          ))}
                          {counts.pendingClarifications > 0 && (
                            <div className="cp-waiting-note" role="status">
                              <span>Asking {(activeSession.clarifications || []).length} question{(activeSession.clarifications || []).length === 1 ? "" : "s"}</span>
                              <span>Waiting for user input…</span>
                            </div>
                          )}
                        </div>

                        {(activeSession.clarifications || []).length > 0 && counts.pendingClarifications > 0 && (
                          <div style={{ marginBottom: "0.75rem" }}>
                            <CoPilotQuestionWizard
                              questions={activeSession.clarifications || []}
                              activeIndex={questionIndex}
                              draftAnswers={draftAnswers}
                              busy={busy}
                              onIndexChange={setQuestionIndex}
                              onRecordDraft={setDraftAnswers}
                              onFinishBatch={handleFinishClarificationBatch}
                              onSkipAllRemaining={handleSkipAllRemaining}
                            />
                          </div>
                        )}

                        <form className="cp-inline-form" onSubmit={handleChatSend}>
                          <input
                            type="text"
                            className="cp-input"
                            placeholder={
                              counts.pendingClarifications > 0
                                ? "Enter option number (e.g. 1 or 1, 2), 'skip', or type a follow-up…"
                                : "Follow up naturally: 'Add online payment', 'Switch to mobile app', 'Make it simpler', 'Start execution'…"
                            }
                            value={chatMessage}
                            onChange={(e) => setChatMessage(e.target.value)}
                            disabled={busy}
                          />
                          <button type="submit" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy || !chatMessage.trim()}>
                            {busy ? <Loader2 size={13} className="cp-spin" /> : <Send size={13} />}
                            <span>{busy ? "Thinking…" : "Send"}</span>
                          </button>
                        </form>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: Intelligent Clarification Engine (Numbered Step-by-Step Wizard) */}
                  {activeTab === "clarify" && (
                    <div className="cp-section-stack">
                      <div className="cp-card">
                        <h3 className="cp-panel-title">Intelligent Clarification Questions</h3>
                        <p className="cp-muted">
                          {activeSession.sufficient_information && counts.pendingClarifications === 0
                            ? "You already supplied sufficient information to proceed directly to your project plan."
                            : `Asking ${(activeSession.clarifications || []).length} question(s) — pick a numbered option, press 1–9, type a number (e.g. 1 or 1, 2), or write your own answer.`}
                        </p>
                      </div>

                      {(activeSession.clarifications || []).length === 0 ? (
                        <div className="cp-card">
                          <p className="cp-muted">No additional clarifications required right now.</p>
                        </div>
                      ) : (
                        <>
                          <CoPilotQuestionWizard
                            questions={activeSession.clarifications || []}
                            activeIndex={questionIndex}
                            draftAnswers={draftAnswers}
                            busy={busy}
                            onIndexChange={setQuestionIndex}
                            onRecordDraft={setDraftAnswers}
                            onFinishBatch={handleFinishClarificationBatch}
                            onSkipAllRemaining={handleSkipAllRemaining}
                          />

                          <div className="cp-card">
                            <h4 className="cp-card-heading">All Questions Overview (Click any to jump)</h4>
                            <ul className="cp-task-list">
                              {(activeSession.clarifications || []).map((q, idx) => {
                                const draft = draftAnswers[q.id];
                                const statusLabel = draft ? draft.status : q.status;
                                const answerText = draft ? draft.answer : q.answer;
                                return (
                                  <li key={q.id} className="cp-task-item">
                                    <button
                                      type="button"
                                      className="cp-q-summary-btn"
                                      onClick={() => setQuestionIndex(idx)}
                                    >
                                      <span>
                                        <span className="cp-stage-num">Q{idx + 1}</span>{" "}
                                        <strong>{q.question}</strong>
                                      </span>
                                      <span className={`cp-status-chip cp-status-chip--${String(statusLabel).toLowerCase()}`}>
                                        {statusLabel}
                                      </span>
                                    </button>
                                    {answerText && (
                                      <p className="cp-micro" style={{ marginTop: "0.2rem" }}>
                                        Answer: {answerText}
                                      </p>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* TAB 3: Powerful AI Recommendation Engine */}
                  {activeTab === "recommendations" && (
                    <div className="cp-section-stack">
                      <div className="cp-card">
                        <h3 className="cp-panel-title">AI Recommendations (Separate from Confirmed Scope)</h3>
                        <p className="cp-muted">
                          Optional improvements are never added silently. Accept, reject, customize, or ask BriefReady AI to explain any suggestion.
                        </p>
                      </div>

                      <div className="cp-grid-2">
                        {(activeSession.recommendations || []).map((rec) => {
                          const detail = explainDetails[rec.id];
                          return (
                            <article key={rec.id} className={`cp-card cp-rec is-${String(rec.status).toLowerCase()}`}>
                              <div className="cp-row-between">
                                <span className={`cp-priority cp-priority--${String(rec.priority || "MEDIUM").toLowerCase()}`}>{rec.priority}</span>
                                <span className={`cp-status-chip cp-status-chip--${String(rec.status).toLowerCase()}`}>{rec.status}</span>
                              </div>
                              <h4 className="cp-card-heading" style={{ marginTop: "0.45rem" }}>{rec.title}</h4>
                              <p className="cp-muted">{rec.reason}</p>
                              {rec.expected_benefit && <p className="cp-micro"><strong>Benefit:</strong> {rec.expected_benefit}</p>}
                              {rec.implementation_approach && <p className="cp-micro"><strong>Approach:</strong> {rec.implementation_approach}</p>}
                              {rec.user_note && <p className="cp-answer-echo">Note: {rec.user_note}</p>}

                              {(detail?.explanation || rec.explanation) && (
                                <div className="cp-explain-box">
                                  <p>{detail?.explanation || rec.explanation}</p>
                                  {detail?.when_essential && <p className="cp-micro"><strong>When essential:</strong> {detail.when_essential}</p>}
                                </div>
                              )}

                              {editingRecId === rec.id ? (
                                <form
                                  className="cp-inline-form"
                                  style={{ marginTop: "0.65rem" }}
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    handleRecDecision(rec, "MODIFY", modifyDrafts[rec.id] || "");
                                  }}
                                >
                                  <input
                                    type="text"
                                    className="cp-input"
                                    placeholder="How should this recommendation be customized?"
                                    value={modifyDrafts[rec.id] || ""}
                                    onChange={(e) => setModifyDrafts((p) => ({ ...p, [rec.id]: e.target.value }))}
                                  />
                                  <button type="submit" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy}>Save</button>
                                  <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setEditingRecId("")}>Cancel</button>
                                </form>
                              ) : (
                                <div className="cp-inline-actions" style={{ marginTop: "0.65rem" }}>
                                  <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy} onClick={() => handleRecDecision(rec, "ACCEPT")}>
                                    <Check size={13} />
                                    <span>Accept</span>
                                  </button>
                                  <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" disabled={busy} onClick={() => handleRecDecision(rec, "REJECT")}>
                                    Reject
                                  </button>
                                  <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" disabled={busy} onClick={() => setEditingRecId(rec.id)}>
                                    Modify
                                  </button>
                                  <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" disabled={busy} onClick={() => handleExplainRec(rec)}>
                                    <HelpCircle size={13} />
                                    <span>Explain</span>
                                  </button>
                                </div>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* TAB 4: Dynamic Editable Project Plan */}
                  {activeTab === "plan" && (
                    <CoPilotPlanView
                      session={activeSession}
                      busy={busy}
                      onRequestRevision={(msg) => runConverse({ action_type: "revise_plan", message: msg }, "Project plan updated.")}
                      onApproveAndExecute={handleApproveAndExecute}
                      onSaveToProjects={isClientUser ? handleSaveToClientProjects : null}
                      savingToProjects={savingProject}
                    />
                  )}

                  {/* TAB 5: AI Project Execution Engine */}
                  {activeTab === "execution" && (
                    <CoPilotExecutionView
                      session={activeSession}
                      busy={busy}
                      error={execError}
                      onGenerateDeliverable={handleGenerateDeliverable}
                      onReviseDeliverable={handleReviseDeliverable}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
