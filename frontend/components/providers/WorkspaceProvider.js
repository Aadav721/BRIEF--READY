"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  SAMPLE_CLARIFICATION_QUESTIONS,
  SAMPLE_CONFIRMED_REQUIREMENTS,
  SAMPLE_DELIVERABLES,
  SAMPLE_MISSING_INFORMATION,
} from "@/lib/samplePreview";
import { TBC } from "@/lib/briefFormatter";
import {
  applyDraftOwner,
  isWorkspaceDraftEmpty,
  reconcileHydratedDraft,
} from "@/lib/workspaceIsolation";

const STORAGE_KEY = "briefready_phase3_session_v1";

function createEmptyBriefDraft() {
  return {
    overview: "",
    objectives: TBC,
    targetAudience: TBC,
    deadline: TBC,
    budget: TBC,
    constraints: TBC,
    responsibilities: TBC,
    scope: [],
    features: [],
    technicalRequirements: [],
    contentRequirements: [],
    acceptanceCriteria: [],
    dependencies: [],
    confirmedRequirements: [],
    deliverables: [],
    pendingClarifications: [],
    isSampleLoaded: false,
    isAiGenerated: false,
  };
}

function createInitialState() {
  return {
    draftOwnerUserId: null,
    linkedProjectId: null,
    projectTitle: "",
    rawRequest: "",
    submittedAt: null,
    analysisMode: "live", // "live" | "sample"
    analysisResult: null,
    aiQuestions: [],
    customQuestions: [],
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
  // Tracks authoritative auth owner: undefined = loading, null = signed out, string = user ID.
  const activeOwnerRef = useRef(undefined);

  // Restore session-only draft after mount, giving priority to any already-resolved auth owner.
  useEffect(() => {
    let parsed = null;
    try {
      const saved = window.sessionStorage.getItem(STORAGE_KEY);
      if (saved) {
        parsed = JSON.parse(saved);
      }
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
    setState(nextState);
    setHydrated(true);
  }, []);

  // Persist only non-empty drafts; keep sessionStorage clean after clearWorkspace()/sign-out.
  useEffect(() => {
    if (!hydrated) return;
    try {
      if (isWorkspaceDraftEmpty(state)) {
        window.sessionStorage.removeItem(STORAGE_KEY);
      } else {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      }
    } catch {
      // Storage quota/privacy errors should not crash the UI.
    }
  }, [state, hydrated]);

  const submitProjectRequest = useCallback(({ projectTitle, rawRequest }) => {
    setState((prev) => ({
      ...prev,
      projectTitle: (projectTitle ?? "").trim(),
      rawRequest: rawRequest.trim(),
      submittedAt: new Date().toISOString(),
      analysisMode: "live",
      analysisResult: null,
      aiQuestions: [],
    }));
  }, []);

  const applyLiveAnalysis = useCallback(({ projectTitle, analysis }) => {
    const brief = analysis.project_brief ?? {};

    const confirmedItems = (analysis.confirmed_requirements ?? []).map((item, idx) => ({
      id: `ai-conf-${idx}-${Date.now()}`,
      text: `${item.requirement} (excerpt: "${item.source_excerpt}")`,
      origin: "ai",
    }));

    const deliverables = (analysis.deliverables ?? []).map((item, idx) => ({
      id: `ai-deliv-${idx}-${Date.now()}`,
      text: item.description ? `${item.title} — ${item.description}` : item.title,
      completed: item.status === "completed",
      origin: "ai",
    }));

    const pendingClarifications = [
      ...(analysis.missing_requirements ?? []).map((item, idx) => ({
        id: `ai-miss-${idx}-${Date.now()}`,
        text: `[Missing] ${item.requirement}`,
        origin: "ai",
      })),
      ...(analysis.unclear_requirements ?? []).map((item, idx) => ({
        id: `ai-unc-${idx}-${Date.now()}`,
        text: `[Unclear] ${item.requirement} — ${item.issue}`,
        origin: "ai",
      })),
    ];

    const aiQuestions = (analysis.clarification_questions ?? []).map((item, idx) => ({
      id: `ai-q-${idx}-${Date.now()}`,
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
      briefDraft: {
        overview: analysis.project_summary || "",
        objectives: brief.objective || TBC,
        targetAudience: brief.target_audience || TBC,
        deadline: brief.deadline || TBC,
        constraints: brief.constraints || TBC,
        responsibilities: brief.responsibilities || TBC,
        scope: (brief.scope ?? []).map((text, idx) => ({
          id: `ai-scope-${idx}-${Date.now()}`,
          text,
          origin: "ai",
        })),
        features: (
          Array.isArray(brief.features) && brief.features.length > 0
            ? brief.features
            : (analysis.confirmed_requirements ?? []).map((item) => item.requirement)
        ).map((text, idx) => ({
          id: `ai-feat-${idx}-${Date.now()}`,
          text,
          origin: "ai",
        })),
        contentRequirements: (brief.content_requirements ?? []).map((text, idx) => ({
          id: `ai-content-${idx}-${Date.now()}`,
          text,
          origin: "ai",
        })),
        acceptanceCriteria: (brief.acceptance_criteria ?? []).map((text, idx) => ({
          id: `ai-accept-${idx}-${Date.now()}`,
          text,
          origin: "ai",
        })),
        confirmedRequirements: confirmedItems,
        deliverables,
        pendingClarifications,
        isSampleLoaded: false,
        isAiGenerated: true,
      },
    }));
  }, []);

  const clearProjectRequest = useCallback(() => {
    setState((prev) => ({
      ...prev,
      projectTitle: "",
      rawRequest: "",
      submittedAt: null,
      analysisResult: null,
      aiQuestions: [],
    }));
  }, []);

  const updateProjectTitle = useCallback((projectTitle) => {
    setState((prev) => ({
      ...prev,
      projectTitle,
    }));
  }, []);

  const updateRawRequest = useCallback((rawRequest) => {
    setState((prev) => ({
      ...prev,
      rawRequest,
    }));
  }, []);

  const setLinkedProjectId = useCallback((linkedProjectId) => {
    setState((prev) => ({
      ...prev,
      linkedProjectId: linkedProjectId || null,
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
      briefDraft: {
        ...prev.briefDraft,
        [field]: value,
      },
    }));
  }, []);

  const addBriefListItem = useCallback((listKey, text) => {
    const trimmed = (text ?? "").trim();
    if (!trimmed) return;
    setState((prev) => ({
      ...prev,
      briefDraft: {
        ...prev.briefDraft,
        [listKey]: [
          ...(prev.briefDraft[listKey] ?? []),
          { id: makeId(listKey), text: trimmed, origin: "user" },
        ],
      },
    }));
  }, []);

  const removeBriefListItem = useCallback((listKey, id) => {
    setState((prev) => ({
      ...prev,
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
          rationale: "Added manually by you during requirement review.",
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

  const loadSampleBriefStructure = useCallback(() => {
    setState((prev) => ({
      ...prev,
      projectTitle: prev.projectTitle || "Sample Website Request (Preview)",
      briefDraft: {
        ...createEmptyBriefDraft(),
        overview:
          "Sample structure illustrating how a vague website request maps into an editable brief. Replace with confirmed client details before sharing.",
        objectives:
          "To Be Confirmed — clarify target audience, conversion goals, and launch success metrics.",
        confirmedRequirements: SAMPLE_CONFIRMED_REQUIREMENTS.map((item) => ({
          id: `brief-${item.id}`,
          text: `${item.title} (excerpt: "${item.sourceExcerpt}")`,
          origin: "sample",
        })),
        deliverables: SAMPLE_DELIVERABLES.map((item) => ({ ...item })),
        constraints: TBC,
        timeline: `${TBC} — client mentioned “quickly” without a target date.`,
        deadline: TBC,
        responsibilities: TBC,
        pendingClarifications: [
          ...SAMPLE_MISSING_INFORMATION.slice(0, 3).map((item) => ({
            id: `clarify-${item.id}`,
            text: item.title,
            origin: "sample",
          })),
          ...SAMPLE_CLARIFICATION_QUESTIONS.slice(0, 3).map((item) => ({
            id: `clarify-${item.id}`,
            text: item.question,
            origin: "sample",
          })),
        ],
        isSampleLoaded: true,
        isAiGenerated: false,
      },
    }));
  }, []);

  const resetBriefDraft = useCallback(() => {
    setState((prev) => ({
      ...prev,
      linkedProjectId: null,
      briefDraft: createEmptyBriefDraft(),
    }));
  }, []);

  const clearWorkspace = useCallback(() => {
    activeOwnerRef.current = null;
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage access errors.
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
          // Ignore storage access errors.
        }
      }
      return nextState;
    });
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
      loadSampleBriefStructure,
      resetBriefDraft,
      clearWorkspace,
      bindDraftOwner,
    }),
    [
      state,
      hydrated,
      submitProjectRequest,
      applyLiveAnalysis,
      updateProjectTitle,
      updateRawRequest,
      setLinkedProjectId,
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
      loadSampleBriefStructure,
      resetBriefDraft,
      clearWorkspace,
      bindDraftOwner,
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
