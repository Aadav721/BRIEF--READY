import { normalizeEditableValue } from "./briefFormatter.js";

const LOCKED_PROJECT_STATUSES = new Set([
  "ASSIGNED",
  "WORK_IN_PROGRESS",
  "SUBMITTED_FOR_REVIEW",
  "REVISION_REQUESTED",
  "COMPLETED",
  "ARCHIVED",
]);

const ACTIVE_SELECTION_WORKFLOW_STATUSES = new Set([
  "INVITED",
  "ACCEPTED",
  "WORK_IN_PROGRESS",
  "SUBMITTED_FOR_REVIEW",
  "REVISION_REQUESTED",
  "COMPLETED",
]);

/**
 * Determine whether a Client project's brief can still be edited.
 * Editing is allowed strictly before a freelancer is invited or assigned.
 */
export function canEditProjectBrief(project, projectSelections = []) {
  if (!project || typeof project !== "object") return false;
  const projStatus = String(project.status || "").toUpperCase();
  if (LOCKED_PROJECT_STATUSES.has(projStatus)) return false;

  if (!Array.isArray(projectSelections) || projectSelections.length === 0) {
    return true;
  }

  for (const sel of projectSelections) {
    if (!sel || typeof sel !== "object") continue;
    const wf = String(sel.workflow_status || "").toUpperCase();
    const st = String(sel.selection_status || "").toUpperCase();
    if (wf === "DECLINED" || st === "DECLINED") continue;
    if (ACTIVE_SELECTION_WORKFLOW_STATUSES.has(wf) || st === "ACCEPTED" || st === "SELECTED") {
      return false;
    }
  }
  return true;
}

function toListItems(raw, prefix, now) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry, idx) => {
      if (typeof entry === "string") {
        const text = normalizeEditableValue(entry).trim();
        return text ? { id: `${prefix}-${idx}-${now}`, text, origin: "user" } : null;
      }
      if (entry && typeof entry === "object") {
        const text = normalizeEditableValue(entry.text ?? entry.title ?? "").trim();
        if (!text) return null;
        return {
          id: entry.id || `${prefix}-${idx}-${now}`,
          text,
          origin: entry.origin === "ai" ? "ai" : "user",
        };
      }
      return null;
    })
    .filter(Boolean);
}

function toDeliverableItems(raw, now) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry, idx) => {
      if (typeof entry === "string") {
        const text = normalizeEditableValue(entry).trim();
        return text ? { id: `saved-deliv-${idx}-${now}`, text, completed: false, origin: "user" } : null;
      }
      if (entry && typeof entry === "object") {
        const text = normalizeEditableValue(entry.text ?? entry.title ?? "").trim();
        if (!text) return null;
        return {
          id: entry.id || `saved-deliv-${idx}-${now}`,
          text,
          completed: Boolean(entry.completed) || entry.status === "completed",
          origin: entry.origin === "ai" ? "ai" : "user",
        };
      }
      return null;
    })
    .filter(Boolean);
}

/**
 * Hydrate WorkspaceProvider state from a saved Supabase client_projects row so
 * the sequential /create editor opens with the full saved brief ready to edit.
 */
export function hydrateWorkspaceFromSavedProject(
  project,
  { createInitialState, createEmptyBriefDraft, ownerUserId = null }
) {
  const empty = createInitialState();
  if (!project || typeof project !== "object") return empty;

  const snap =
    (project.brief_snapshot && typeof project.brief_snapshot === "object"
      ? project.brief_snapshot
      : null) ||
    (project.approved_brief_snapshot && typeof project.approved_brief_snapshot === "object"
      ? project.approved_brief_snapshot
      : {});
  const pb =
    snap.project_brief && typeof snap.project_brief === "object" ? snap.project_brief : {};
  const now = Date.now();

  const confirmedRaw = Array.isArray(snap.confirmed_requirements) ? snap.confirmed_requirements : [];
  const unclearRaw = Array.isArray(snap.unclear_requirements) ? snap.unclear_requirements : [];
  const missingRaw = Array.isArray(snap.missing_requirements) ? snap.missing_requirements : [];
  const questionsRaw = Array.isArray(snap.clarification_questions) ? snap.clarification_questions : [];

  const confirmedReview = confirmedRaw.map((item, idx) => ({
    id: `saved-conf-${idx}-${now}`,
    requirement: item?.requirement || "",
    originalWording: item?.source_excerpt || "",
    editableValue: item?.requirement || "",
    status: item?.status || "CLIENT APPROVED",
    importance: item?.importance || "medium",
  }));

  const unclearReview = unclearRaw.map((item, idx) => ({
    id: `saved-unc-${idx}-${now}`,
    requirement: item?.requirement || "",
    originalWording: item?.source_excerpt || "",
    issue: item?.issue || "",
    editableValue: normalizeEditableValue(item?.client_response || ""),
    aiSuggestion: null,
    acceptedAiSuggestion: false,
    ignored: false,
    status: item?.status || "UNRESOLVED",
    importance: item?.importance || "medium",
  }));

  const missingReview = missingRaw.map((item, idx) => ({
    id: `saved-miss-${idx}-${now}`,
    requirement: item?.requirement || "",
    reason: item?.reason || "",
    editableValue: normalizeEditableValue(item?.client_response || ""),
    aiSuggestion: null,
    acceptedAiSuggestion: false,
    ignored: false,
    status: item?.status || "UNRESOLVED",
    importance: item?.importance || "medium",
  }));

  const aiQuestions = questionsRaw.map((item, idx) => ({
    id: `saved-q-${idx}-${now}`,
    priority: String(item?.priority || "MEDIUM").toUpperCase(),
    question: item?.question || "",
    relatedRequirement: item?.related_requirement || "General",
    rationale: item?.related_requirement
      ? `Related to: ${item.related_requirement}`
      : "Loaded from saved project brief.",
    origin: "ai",
  }));

  const projectTitle = (project.title || snap.project_title || "").trim();
  const rawRequest = (snap.original_request || project.description || "").trim();
  const hasSnapshotAnalysis =
    snap.source === "briefready_ai" ||
    confirmedRaw.length > 0 ||
    unclearRaw.length > 0 ||
    missingRaw.length > 0 ||
    questionsRaw.length > 0;

  const analysisResult = hasSnapshotAnalysis
    ? {
        project_title: snap.project_title || projectTitle,
        project_summary: snap.project_summary || normalizeEditableValue(pb.overview) || rawRequest,
        original_request: rawRequest,
        confirmed_requirements: confirmedRaw,
        unclear_requirements: unclearRaw,
        missing_requirements: missingRaw,
        deliverables: Array.isArray(snap.deliverables) ? snap.deliverables : [],
        clarification_questions: questionsRaw,
        project_brief: pb,
        metadata: snap.metadata || {},
      }
    : null;

  const deliverableSource =
    Array.isArray(snap.deliverables) && snap.deliverables.length > 0
      ? snap.deliverables
      : Array.isArray(project.deliverables)
        ? project.deliverables
        : [];

  return {
    ...empty,
    draftOwnerUserId: ownerUserId || project.client_user_id || null,
    linkedProjectId: project.id || null,
    projectTitle,
    rawRequest,
    submittedAt: project.updated_at || project.created_at || new Date().toISOString(),
    analysisMode: "live",
    analysisResult,
    aiQuestions,
    customQuestions: [],
    unlockedStep: 5,
    reviewConfirmed: true,
    briefReviewed: false,
    reviewItems: {
      confirmed: confirmedReview,
      unclear: unclearReview,
      missing: missingReview,
    },
    briefDraft: {
      ...createEmptyBriefDraft(),
      overview: normalizeEditableValue(pb.overview || snap.project_summary || project.description || ""),
      objectives: normalizeEditableValue(pb.objective || pb.objectives || ""),
      targetAudience: normalizeEditableValue(pb.target_audience || ""),
      deadline: normalizeEditableValue(project.deadline || pb.deadline || ""),
      budget: normalizeEditableValue(project.budget_note || pb.budget || ""),
      constraints: normalizeEditableValue(pb.constraints || ""),
      responsibilities: normalizeEditableValue(pb.responsibilities || ""),
      implementationApproach: normalizeEditableValue(pb.implementation_approach || ""),
      scope: toListItems(pb.scope, "saved-scope", now),
      features: toListItems(pb.features, "saved-feat", now),
      functionalRequirements: toListItems(pb.functional_requirements, "saved-func", now),
      contentRequirements: toListItems(pb.content_requirements, "saved-content", now),
      dependencies: toListItems(pb.dependencies, "saved-dep", now),
      technicalRequirements: toListItems(pb.technical_requirements, "saved-tech", now),
      technicalConstraints: toListItems(pb.technical_constraints, "saved-techc", now),
      acceptanceCriteria: toListItems(pb.acceptance_criteria, "saved-accept", now),
      testingRequirements: toListItems(pb.testing_requirements, "saved-test", now),
      integrationRequirements: toListItems(pb.integration_requirements, "saved-integ", now),
      specialRequirements: toListItems(pb.special_requirements, "saved-spec", now),
      deliverables: toDeliverableItems(deliverableSource, now),
      confirmedRequirements: confirmedReview.map((item) => ({
        id: item.id,
        text: item.originalWording
          ? `${item.requirement} (excerpt: "${item.originalWording}")`
          : item.requirement,
        origin: "ai",
      })),
      pendingClarifications: [...unclearReview, ...missingReview]
        .filter((item) => item.status === "UNRESOLVED")
        .map((item) => ({ id: `pend-${item.id}`, text: item.requirement, origin: "ai" })),
      isSampleLoaded: false,
      isAiGenerated: snap.source === "briefready_ai",
    },
  };
}
