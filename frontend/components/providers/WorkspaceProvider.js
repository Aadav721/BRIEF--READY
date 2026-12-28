"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { normalizeEditableValue } from "@/lib/briefFormatter";
import { hydrateWorkspaceFromSavedProject } from "@/lib/projectBriefEdit";
import {
  applyDraftOwner,
  isWorkspaceDraftEmpty,
  reconcileHydratedDraft,
} from "@/lib/workspaceIsolation";

const STORAGE_KEY = "briefready_phase3_session_v1";

function createEmptyReviewItems() {
  return {
    confirmed: [],
    unclear: [],
    missing: [],
  };
}

function createEmptyBriefDraft() {
  return {
    overview: "",
    objectives: "",
    targetAudience: "",
    scope: [],
    features: [],
    functionalRequirements: [],
    contentRequirements: [],
    deliverables: [],
    budget: "",
    deadline: "",
    dependencies: [],
    technicalRequirements: [],
    technicalConstraints: [],
    implementationApproach: "",
    acceptanceCriteria: [],
    testingRequirements: [],
    integrationRequirements: [],
    specialRequirements: [],
    constraints: "",
    responsibilities: "",
    confirmedRequirements: [],
    pendingClarifications: [],
    isSampleLoaded: false,
    isAiGenerated: false,
  };
}

function cleanAiList(items) {
  if (!Array.isArray(items)) return [];
  return items
    .map((text) => normalizeEditableValue(text).trim())
    .filter(Boolean);
}

function sanitizeHydratedBrief(brief = {}) {
  const merged = { ...createEmptyBriefDraft(), ...brief };
  const scalarFields = [
    "overview",
    "objectives",
    "targetAudience",
    "budget",
    "deadline",
    "constraints",
    "responsibilities",
    "implementationApproach",
  ];
  for (const key of scalarFields) {
    merged[key] = normalizeEditableValue(merged[key]);
  }
  const listFields = [
    "scope",
    "features",
    "functionalRequirements",
    "contentRequirements",
    "dependencies",
    "technicalRequirements",
    "technicalConstraints",
    "acceptanceCriteria",
    "testingRequirements",
    "integrationRequirements",
    "specialRequirements",
  ];
  for (const key of listFields) {
    if (Array.isArray(merged[key])) {
      merged[key] = merged[key].filter(
        (item) => normalizeEditableValue(typeof item === "string" ? item : item?.text).trim().length > 0
      );
    }
  }
  return merged;
}

function createInitialState() {
  return {
    draftOwnerUserId: null,
    linkedProjectId: null,
    projectTitle: "",
    rawRequest: "",
    submittedAt: null,
    analysisMode: "live",
    analysisResult: null,
    aiQuestions: [],
    customQuestions: [],
    unlockedStep: 1, // Sequential workflow: 1 | 2 | 3 | 5
    reviewConfirmed: false,
    briefReviewed: false,
    reviewItems: createEmptyReviewItems(),
    briefDraft: createEmptyBriefDraft(),
  };
}

function makeId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

const WorkspaceContext = createContext(null);

export function WorkspaceProvider({ children }) {
  const [state, setState] = useState(createInitialState);
  const [hydrated, setHydrated] = useState(false);
  const activeOwnerRef = useRef(undefined);

  useEffect(() => {
    let parsed = null;
    try {
      const saved = window.sessionStorage.getItem(STORAGE_KEY);
      if (saved) parsed = JSON.parse(saved);
    } catch {
      parsed = null;
    }

    const { nextState, shouldClearStorage } = reconcileHydratedDraft({
      parsedDraft: parsed,
      activeOwner: activeOwnerRef.current,
      createInitialState,
      createEmptyBriefDraft,
    });

    if (shouldClearStorage) {
      try {
        window.sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage errors.
      }
    }

    const cleanedBrief = sanitizeHydratedBrief(nextState.briefDraft);
    // Keep legacy hydrated analysis sessions accessible at Step 2+.
    const derivedUnlocked =
      nextState.unlockedStep && nextState.unlockedStep >= 1
        ? nextState.unlockedStep
        : nextState.analysisResult
          ? 2
          : 1;

    setState({
      ...nextState,
      briefDraft: cleanedBrief,
      unlockedStep: derivedUnlocked,
      reviewItems: {
        ...createEmptyReviewItems(),
        ...(nextState.reviewItems ?? {}),
      },
    });
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      if (isWorkspaceDraftEmpty(state)) {
        window.sessionStorage.removeItem(STORAGE_KEY);
      } else {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      }
    } catch {
      // Ignore storage errors.
    }
  }, [state, hydrated]);

  const submitProjectRequest = useCallback(({ projectTitle, rawRequest }) => {
    setState((prev) => ({
      ...prev,
      projectTitle: (projectTitle ?? "").trim(),
      rawRequest: (rawRequest ?? "").trim(),
      submittedAt: new Date().toISOString(),
      analysisMode: "live",
      analysisResult: null,
      aiQuestions: [],
    }));
  }, []);

  const applyLiveAnalysis = useCallback(({ projectTitle, analysis }) => {
    const brief = analysis.project_brief ?? {};
    const now = Date.now();

    const confirmedReview = (analysis.confirmed_requirements ?? []).map((item, idx) => ({
      id: `rev-conf-${idx}-${now}`,
      requirement: item.requirement,
      originalWording: item.source_excerpt || "",
      editableValue: item.requirement,
      status: "CLIENT PROVIDED",
      importance: item.importance || "medium",
    }));

    const unclearReview = (analysis.unclear_requirements ?? []).map((item, idx) => ({
      id: `rev-unc-${idx}-${now}`,
      requirement: item.requirement,
      originalWording: item.source_excerpt || "",
      issue: item.issue || "",
      editableValue: "",
      aiSuggestion: null,
      acceptedAiSuggestion: false,
      ignored: false,
      status: "UNRESOLVED",
      importance: item.importance || "medium",
    }));

    const missingReview = (analysis.missing_requirements ?? []).map((item, idx) => ({
      id: `rev-miss-${idx}-${now}`,
      requirement: item.requirement,
      reason: item.reason || "",
      editableValue: "",
      aiSuggestion: null,
      acceptedAiSuggestion: false,
      ignored: false,
      status: "UNRESOLVED",
      importance: item.importance || "medium",
    }));

    const deliverables = (analysis.deliverables ?? []).map((item, idx) => ({
      id: `ai-deliv-${idx}-${now}`,
      text: item.description ? `${item.title} — ${item.description}` : item.title,
      completed: item.status === "completed",
      origin: "ai",
    }));

    const aiQuestions = (analysis.clarification_questions ?? []).map((item, idx) => ({
      id: `ai-q-${idx}-${now}`,
      priority: String(item.priority || "medium").toUpperCase(),
      question: item.question,
      relatedRequirement: item.related_requirement || "General",
      rationale: item.related_requirement
        ? `Related to: ${item.related_requirement}`
        : "Generated from unclear or missing requirements.",
      origin: "ai",
    }));

    setState((prev) => ({
      ...prev,
      projectTitle: (projectTitle && projectTitle.trim()) || analysis.project_title || prev.projectTitle,
      rawRequest: analysis.original_request,
      submittedAt: new Date().toISOString(),
      analysisMode: "live",
      analysisResult: analysis,
      aiQuestions,
      unlockedStep: Math.max(prev.unlockedStep || 1, 2),
      reviewConfirmed: false,
      briefReviewed: false,
      reviewItems: {
        confirmed: confirmedReview,
        unclear: unclearReview,
        missing: missingReview,
      },
      briefDraft: {
        ...createEmptyBriefDraft(),
        overview: normalizeEditableValue(analysis.project_summary),
        objectives: normalizeEditableValue(brief.objective),
        targetAudience: normalizeEditableValue(brief.target_audience),
        deadline: normalizeEditableValue(brief.deadline),
        budget: "",
        constraints: normalizeEditableValue(brief.constraints),
        responsibilities: normalizeEditableValue(brief.responsibilities),
        scope: cleanAiList(brief.scope).map((text, idx) => ({
          id: `ai-scope-${idx}-${now}`,
          text,
          origin: "ai",
        })),
        features: cleanAiList(
          Array.isArray(brief.features) && brief.features.length > 0
            ? brief.features
            : (analysis.confirmed_requirements ?? []).map((item) => item.requirement)
        ).map((text, idx) => ({
          id: `ai-feat-${idx}-${now}`,
          text,
          origin: "ai",
        })),
        contentRequirements: cleanAiList(brief.content_requirements).map((text, idx) => ({
          id: `ai-content-${idx}-${now}`,
          text,
          origin: "ai",
        })),
        acceptanceCriteria: cleanAiList(brief.acceptance_criteria).map((text, idx) => ({
          id: `ai-accept-${idx}-${now}`,
          text,
          origin: "ai",
        })),
        confirmedRequirements: confirmedReview.map((item) => ({
          id: item.id,
          text: item.originalWording
            ? `${item.requirement} (excerpt: "${item.originalWording}")`
            : item.requirement,
          origin: "ai",
        })),
        deliverables,
        pendingClarifications: [],
        isSampleLoaded: false,
        isAiGenerated: true,
      },
    }));
  }, []);

  const updateProjectTitle = useCallback((projectTitle) => {
    setState((prev) => ({
      ...prev,
      projectTitle,
      // Editing upstream Section 01 invalidates downstream approvals only — never deletes work.
      reviewConfirmed: false,
      briefReviewed: false,
    }));
  }, []);

  const updateRawRequest = useCallback((rawRequest) => {
    setState((prev) => ({
      ...prev,
      rawRequest,
      reviewConfirmed: false,
      briefReviewed: false,
    }));
  }, []);

  const setLinkedProjectId = useCallback((linkedProjectId) => {
    setState((prev) => ({
      ...prev,
      linkedProjectId: linkedProjectId || null,
    }));
  }, []);

  const updateReviewItem = useCallback((bucket, id, patch) => {
    setState((prev) => ({
      ...prev,
      briefReviewed: false,
      reviewItems: {
        ...prev.reviewItems,
        [bucket]: (prev.reviewItems?.[bucket] ?? []).map((item) =>
          item.id === id ? { ...item, ...patch } : item
        ),
      },
    }));
  }, []);

  const confirmReviewAndUnlockBrief = useCallback(() => {
    setState((prev) => {
      const confirmedItems = (prev.reviewItems?.confirmed ?? []).map((item) => ({
        id: item.id,
        text: item.originalWording
          ? `${item.editableValue || item.requirement} (excerpt: "${item.originalWording}")`
          : item.editableValue || item.requirement,
        origin: item.status === "CLIENT APPROVED" ? "user" : "ai",
      }));
      const unresolvedClarifications = [
        ...(prev.reviewItems?.unclear ?? []),
        ...(prev.reviewItems?.missing ?? []),
      ]
        .filter((i) => !i.ignored && i.status === "UNRESOLVED")
        .map((i) => ({
          id: `unres-${i.id}`,
          text: i.requirement,
          origin: "ai",
        }));

      return {
        ...prev,
        unlockedStep: Math.max(prev.unlockedStep || 1, 3),
        reviewConfirmed: true,
        briefDraft: {
          ...prev.briefDraft,
          confirmedRequirements: confirmedItems,
          pendingClarifications: unresolvedClarifications,
        },
      };
    });
  }, []);

  const unlockSavePublishStep = useCallback(() => {
    setState((prev) => ({
      ...prev,
      unlockedStep: 5,
      briefReviewed: true,
    }));
  }, []);

  const clearProjectRequest = useCallback(() => {
    setState((prev) => ({
      ...prev,
      linkedProjectId: null,
      projectTitle: "",
      rawRequest: "",
      submittedAt: null,
      analysisResult: null,
      aiQuestions: [],
      customQuestions: [],
      unlockedStep: 1,
      reviewConfirmed: false,
      briefReviewed: false,
      reviewItems: createEmptyReviewItems(),
      briefDraft: createEmptyBriefDraft(),
    }));
  }, []);

  const setAnalysisMode = useCallback((mode) => {
    setState((prev) => ({
      ...prev,
      analysisMode: mode === "sample" ? "sample" : "live",
    }));
  }, []);

  const updateBriefField = useCallback((field, value) => {
    setState((prev) => ({
      ...prev,
      briefReviewed: false,
      briefDraft: {
        ...prev.briefDraft,
        [field]: value,
      },
    }));
  }, []);

  const addBriefListItem = useCallback((listKey, text, origin = "user") => {
    const trimmed = (text ?? "").trim();
    if (!trimmed) return;
    setState((prev) => ({
      ...prev,
      briefReviewed: false,
      briefDraft: {
        ...prev.briefDraft,
        [listKey]: [
          ...(prev.briefDraft[listKey] ?? []),
          { id: makeId(listKey), text: trimmed, origin },
        ],
      },
    }));
  }, []);

  const removeBriefListItem = useCallback((listKey, id) => {
    setState((prev) => ({
      ...prev,
      briefReviewed: false,
      briefDraft: {
        ...prev.briefDraft,
        [listKey]: (prev.briefDraft[listKey] ?? []).filter((item) => item.id !== id),
      },
    }));
  }, []);

  const addDeliverable = useCallback((text) => {
    const trimmed = (text ?? "").trim();
    if (!trimmed) return;
    setState((prev) => ({
      ...prev,
      briefReviewed: false,
      briefDraft: {
        ...prev.briefDraft,
        deliverables: [
          ...prev.briefDraft.deliverables,
          { id: makeId("deliv"), text: trimmed, completed: false, origin: "user" },
        ],
      },
    }));
  }, []);

  const toggleDeliverable = useCallback((id) => {
    setState((prev) => ({
      ...prev,
      briefDraft: {
        ...prev.briefDraft,
        deliverables: prev.briefDraft.deliverables.map((item) =>
          item.id === id ? { ...item, completed: !item.completed } : item
        ),
      },
    }));
  }, []);

  const editDeliverable = useCallback((id, text) => {
    const trimmed = (text ?? "").trim();
    if (!trimmed) return;
    setState((prev) => ({
      ...prev,
      briefReviewed: false,
      briefDraft: {
        ...prev.briefDraft,
        deliverables: prev.briefDraft.deliverables.map((item) =>
          item.id === id ? { ...item, text: trimmed } : item
        ),
      },
    }));
  }, []);

  const removeDeliverable = useCallback((id) => {
    setState((prev) => ({
      ...prev,
      briefReviewed: false,
      briefDraft: {
        ...prev.briefDraft,
        deliverables: prev.briefDraft.deliverables.filter((item) => item.id !== id),
      },
    }));
  }, []);

  const addCustomQuestion = useCallback(({ question, priority }) => {
    const trimmed = (question ?? "").trim();
    if (!trimmed) return;
    setState((prev) => ({
      ...prev,
      customQuestions: [
        ...prev.customQuestions,
        {
          id: makeId("custom-q"),
          priority: priority || "MEDIUM",
          question: trimmed,
          relatedRequirement: "User-added question",
          rationale: "Added manually during review.",
          origin: "user",
        },
      ],
    }));
  }, []);

  const editQuestion = useCallback(({ id, origin, question, priority }) => {
    const trimmed = (question ?? "").trim();
    if (!trimmed) return;
    const key = origin === "ai" ? "aiQuestions" : "customQuestions";
    setState((prev) => ({
      ...prev,
      [key]: prev[key].map((item) =>
        item.id === id
          ? { ...item, question: trimmed, priority: priority || item.priority }
          : item
      ),
    }));
  }, []);

  const removeQuestion = useCallback((id, origin) => {
    const key = origin === "ai" ? "aiQuestions" : "customQuestions";
    setState((prev) => ({
      ...prev,
      [key]: prev[key].filter((item) => item.id !== id),
    }));
  }, []);

  const resetBriefDraft = useCallback(() => {
    setState((prev) => ({
      ...prev,
      linkedProjectId: null,
      briefReviewed: false,
      briefDraft: createEmptyBriefDraft(),
    }));
  }, []);

  const clearWorkspace = useCallback(() => {
    activeOwnerRef.current = null;
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
    setState(createInitialState());
  }, []);

  const bindDraftOwner = useCallback((userId) => {
    if (!userId) return;
    activeOwnerRef.current = userId;
    setState((prev) => {
      const { nextState, shouldClearStorage } = applyDraftOwner(prev, userId, createInitialState);
      if (shouldClearStorage) {
        try {
          window.sessionStorage.removeItem(STORAGE_KEY);
        } catch {
          // Ignore storage errors.
        }
      }
      return nextState;
    });
  }, []);

  const loadSavedProject = useCallback((project) => {
    if (!project || typeof project !== "object") return;
    setState((prev) =>
      hydrateWorkspaceFromSavedProject(project, {
        createInitialState,
        createEmptyBriefDraft,
        ownerUserId:
          typeof activeOwnerRef.current === "string"
            ? activeOwnerRef.current
            : prev.draftOwnerUserId || null,
      })
    );
  }, []);

  const value = useMemo(
    () => ({
      ...state,
      hydrated,
      hasSessionDraft: Boolean(state.rawRequest.trim()),
      hasLiveAnalysis: Boolean(state.analysisResult),
      submitProjectRequest,
      applyLiveAnalysis,
      updateProjectTitle,
      updateRawRequest,
      setLinkedProjectId,
      updateReviewItem,
      confirmReviewAndUnlockBrief,
      unlockSavePublishStep,
      clearProjectRequest,
      setAnalysisMode,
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
      removeCustomQuestion: (id) => removeQuestion(id, "user"),
      resetBriefDraft,
      clearWorkspace,
      bindDraftOwner,
      loadSavedProject,
    }),
    [
      state,
      hydrated,
      submitProjectRequest,
      applyLiveAnalysis,
      updateProjectTitle,
      updateRawRequest,
      setLinkedProjectId,
      updateReviewItem,
      confirmReviewAndUnlockBrief,
      unlockSavePublishStep,
      clearProjectRequest,
      setAnalysisMode,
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
      clearWorkspace,
      bindDraftOwner,
      loadSavedProject,
    ]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used inside WorkspaceProvider.");
  }
  return ctx;
}
