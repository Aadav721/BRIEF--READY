/**
 * Pure workspace draft isolation and persistence helpers (Phase 4.4 Fix #1).
 * Extracted so Node unit tests can exercise hydration-race scenarios directly.
 */

export function isWorkspaceDraftEmpty(state) {
  if (!state) return true;
  if ((state.projectTitle ?? "").trim().length > 0) return false;
  if ((state.rawRequest ?? "").trim().length > 0) return false;
  if (state.submittedAt) return false;
  if (state.analysisResult) return false;
  if (Array.isArray(state.aiQuestions) && state.aiQuestions.length > 0) return false;
  if (Array.isArray(state.customQuestions) && state.customQuestions.length > 0) return false;
  if (state.linkedProjectId) return false;
  if ((state.unlockedStep ?? 1) > 1) return false;
  if (state.reviewConfirmed || state.briefReviewed) return false;

  const rev = state.reviewItems ?? {};
  if (
    (Array.isArray(rev.confirmed) && rev.confirmed.length > 0) ||
    (Array.isArray(rev.unclear) && rev.unclear.length > 0) ||
    (Array.isArray(rev.missing) && rev.missing.length > 0)
  ) {
    return false;
  }

  const brief = state.briefDraft ?? {};
  if ((brief.overview ?? "").trim().length > 0) return false;
  if (brief.isSampleLoaded || brief.isAiGenerated) return false;
  const listKeys = [
    "scope",
    "features",
    "functionalRequirements",
    "contentRequirements",
    "dependencies",
    "technicalRequirements",
    "technicalConstraints",
    "milestones",
    "acceptanceCriteria",
    "testingRequirements",
    "integrationRequirements",
    "specialRequirements",
    "confirmedRequirements",
    "deliverables",
    "pendingClarifications",
  ];
  for (const key of listKeys) {
    if (Array.isArray(brief[key]) && brief[key].length > 0) return false;
  }
  const scalarDefaults = [
    "objectives",
    "targetAudience",
    "deadline",
    "budget",
    "constraints",
    "responsibilities",
    "implementationApproach",
  ];
  for (const key of scalarDefaults) {
    const val = (brief[key] ?? "").trim();
    if (val.length > 0 && val !== "To Be Confirmed") return false;
  }
  return true;
}

/**
 * Reconcile a draft loaded from sessionStorage with the authoritative auth user ID.
 */
export function reconcileHydratedDraft({ parsedDraft, activeOwner, createInitialState, createEmptyBriefDraft }) {
  const empty = createInitialState();

  if (activeOwner === null) {
    return { nextState: empty, shouldClearStorage: true };
  }

  const hasValidParsed = parsedDraft && typeof parsedDraft === "object";
  if (!hasValidParsed) {
    return {
      nextState: typeof activeOwner === "string" ? { ...empty, draftOwnerUserId: activeOwner } : empty,
      shouldClearStorage: false,
    };
  }

  const storedOwner =
    typeof parsedDraft.draftOwnerUserId === "string" && parsedDraft.draftOwnerUserId
      ? parsedDraft.draftOwnerUserId
      : null;

  if (typeof activeOwner === "string") {
    if (storedOwner && storedOwner !== activeOwner) {
      return {
        nextState: { ...empty, draftOwnerUserId: activeOwner },
        shouldClearStorage: true,
      };
    }
    return {
      nextState: {
        ...empty,
        ...parsedDraft,
        draftOwnerUserId: activeOwner,
        briefDraft: {
          ...createEmptyBriefDraft(),
          ...(parsedDraft.briefDraft ?? {}),
        },
        reviewItems: {
          confirmed: [],
          unclear: [],
          missing: [],
          ...(parsedDraft.reviewItems ?? {}),
        },
      },
      shouldClearStorage: false,
    };
  }

  return {
    nextState: {
      ...empty,
      ...parsedDraft,
      draftOwnerUserId: storedOwner,
      briefDraft: {
        ...createEmptyBriefDraft(),
        ...(parsedDraft.briefDraft ?? {}),
      },
      reviewItems: {
        confirmed: [],
        unclear: [],
        missing: [],
        ...(parsedDraft.reviewItems ?? {}),
      },
    },
    shouldClearStorage: false,
  };
}

/**
 * Apply an authoritative authenticated user ID over current workspace state.
 */
export function applyDraftOwner(prevState, userId, createInitialState) {
  if (!userId) return { nextState: prevState, shouldClearStorage: false };
  const storedOwner = prevState?.draftOwnerUserId ?? null;
  if (storedOwner && storedOwner !== userId) {
    return {
      nextState: { ...createInitialState(), draftOwnerUserId: userId },
      shouldClearStorage: true,
    };
  }
  if (storedOwner === userId) {
    return { nextState: prevState, shouldClearStorage: false };
  }
  return {
    nextState: { ...prevState, draftOwnerUserId: userId },
    shouldClearStorage: false,
  };
}
