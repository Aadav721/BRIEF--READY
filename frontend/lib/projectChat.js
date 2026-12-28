/**
 * Pure helpers for project-specific chat availability, team client-leader chat
 * gating, initials avatars, and safe internal notification navigation.
 */

export const CHAT_ACTIVE_STATUSES = Object.freeze([
  "ACCEPTED",
  "WORK_IN_PROGRESS",
  "SUBMITTED_FOR_REVIEW",
  "REVISION_REQUESTED",
  "COMPLETED",
]);

const CHAT_ACTIVE_SET = new Set(CHAT_ACTIVE_STATUSES);

export const TEAM_CHAT_ACTIVE_STATUSES = Object.freeze([
  "CONFIRMED",
  "WORK_IN_PROGRESS",
  "SUBMITTED_FOR_REVIEW",
  "REVISION_REQUESTED",
  "COMPLETED",
]);

const TEAM_CHAT_ACTIVE_SET = new Set(TEAM_CHAT_ACTIVE_STATUSES);

/**
 * Individual project chat is only active after the freelancer accepts
 * the project and remains readable/accessible after completion.
 */
export function canOpenProjectChat(selection) {
  if (!selection) return false;
  const status = String(selection.workflow_status || "").toUpperCase();
  if (CHAT_ACTIVE_SET.has(status)) return true;
  return false;
}

/**
 * Client <-> Team Leader chat activates once the team roster is confirmed
 * and remains accessible after completion. Internal team chat stays separate.
 */
export function canOpenTeamClientChat(assignment) {
  if (!assignment) return false;
  const status = String(assignment.workflow_status || "").toUpperCase();
  return TEAM_CHAT_ACTIVE_SET.has(status);
}

/**
 * Returns the primary accepted selection for a client project card.
 */
export function findActiveSelectionForProject(projectId, selections) {
  if (!projectId || !Array.isArray(selections)) return null;
  const pid = String(projectId);
  return (
    selections.find(
      (sel) => String(sel?.project_id || "") === pid && canOpenProjectChat(sel)
    ) || null
  );
}

/**
 * Returns the primary confirmed/active/completed team assignment for a client project.
 */
export function findActiveTeamAssignmentForProject(projectId, assignments) {
  if (!projectId || !Array.isArray(assignments)) return null;
  const pid = String(projectId);
  return (
    assignments.find(
      (a) => String(a?.project_id || "") === pid && canOpenTeamClientChat(a)
    ) || null
  );
}

export function getChatButtonLabel({ role = "freelancer", isTeam = false } = {}) {
  if (isTeam) return role === "client" ? "Chat with Team" : "Client Chat";
  return role === "client" ? "Chat with Freelancer" : "Chat";
}

export function getParticipantInitials(name, fallback = "BR") {
  if (!name || typeof name !== "string") return fallback;
  const parts = name
    .trim()
    .split(/[\s@._-]+/)
    .filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return fallback;
}

/**
 * Restricts notification click-through paths strictly to safe relative app paths
 * (blocking protocol-relative URLs, external origins, and javascript: schemes).
 */
export function sanitizeNotificationLink(rawPath) {
  if (typeof rawPath !== "string") return null;
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return null;
  }
  if (/[\u0000-\u001f]/.test(trimmed)) return null;
  return trimmed;
}

export function isVisibleNotification(item) {
  if (!item || typeof item !== "object") return false;
  const cat = String(item.category || "").toLowerCase();
  const title = String(item.title || "").toLowerCase();
  const link = String(item.link_path || "").toLowerCase();
  return (
    !cat.includes("milestone") &&
    !cat.includes("dispute") &&
    !link.includes("/milestones") &&
    !link.includes("/disputes") &&
    !title.includes("milestone") &&
    !title.includes("dispute")
  );
}
