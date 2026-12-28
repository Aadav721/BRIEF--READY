/**
 * Frontend API client for Freelancer Teams, Collectives, Group Projects
 * & Strictly Private Internal Team Chat (/api/v1/teams/*).
 */

import { apiRequest } from "@/lib/api";

function authHeaders(token, json = false) {
  const h = {};
  if (json) h["Content-Type"] = "application/json";
  if (token && typeof token === "string" && token.trim()) {
    h.Authorization = `Bearer ${token.trim()}`;
  }
  return h;
}

const enc = encodeURIComponent;

// Public client directory
export const listPublicTeams = (filters, token) => {
  const qs = new URLSearchParams();
  if (filters?.q) qs.set("q", filters.q);
  if (filters?.skill) qs.set("skill", filters.skill);
  if (filters?.category) qs.set("category", filters.category);
  const s = qs.toString();
  return apiRequest(`/api/v1/teams/directory${s ? `?${s}` : ""}`, { headers: authHeaders(token), timeoutMs: 15000 });
};

// Freelancer team CRUD
export const createTeam = (payload, token) =>
  apiRequest("/api/v1/teams", { method: "POST", headers: authHeaders(token, true), body: JSON.stringify(payload), timeoutMs: 15000 });
export const listMyTeams = (token) =>
  apiRequest("/api/v1/teams/my", { headers: authHeaders(token), timeoutMs: 12000 });
export const getTeamWorkspace = (teamId, token) =>
  apiRequest(`/api/v1/teams/${enc(teamId)}/workspace`, { headers: authHeaders(token), timeoutMs: 15000 });
export const updateTeam = (teamId, payload, token) =>
  apiRequest(`/api/v1/teams/${enc(teamId)}`, { method: "PATCH", headers: authHeaders(token, true), body: JSON.stringify(payload), timeoutMs: 12000 });
export const archiveOrDeleteTeam = (teamId, action, token) =>
  apiRequest(`/api/v1/teams/${enc(teamId)}/archive`, { method: "POST", headers: authHeaders(token, true), body: JSON.stringify({ action }), timeoutMs: 15000 });

// Invitations & membership
export const searchInvitableFreelancers = (teamId, q, skill, token) => {
  const qs = new URLSearchParams();
  if (q) qs.set("q", q);
  if (skill) qs.set("skill", skill);
  const s = qs.toString();
  return apiRequest(`/api/v1/teams/${enc(teamId)}/invitable${s ? `?${s}` : ""}`, { headers: authHeaders(token), timeoutMs: 12000 });
};
export const inviteFreelancerToTeam = (teamId, invitedUserId, message, token) =>
  apiRequest(`/api/v1/teams/${enc(teamId)}/invitations`, { method: "POST", headers: authHeaders(token, true), body: JSON.stringify({ invited_user_id: invitedUserId, message: message || "" }), timeoutMs: 12000 });
export const listIncomingTeamInvitations = (token) =>
  apiRequest("/api/v1/teams/invitations/incoming", { headers: authHeaders(token), timeoutMs: 12000 });
export const respondTeamInvitation = (invitationId, decision, token) =>
  apiRequest(`/api/v1/teams/invitations/${enc(invitationId)}/respond`, { method: "POST", headers: authHeaders(token, true), body: JSON.stringify({ decision }), timeoutMs: 12000 });
export const cancelTeamInvitation = (teamId, invitationId, token) =>
  apiRequest(`/api/v1/teams/${enc(teamId)}/invitations/${enc(invitationId)}`, { method: "DELETE", headers: authHeaders(token), timeoutMs: 12000 });
export const leaveTeam = (teamId, token) =>
  apiRequest(`/api/v1/teams/${enc(teamId)}/leave`, { method: "POST", headers: authHeaders(token), timeoutMs: 12000 });
export const removeTeamMember = (teamId, memberUserId, reason, token) =>
  apiRequest(`/api/v1/teams/${enc(teamId)}/members/${enc(memberUserId)}/remove`, { method: "POST", headers: authHeaders(token, true), body: JSON.stringify({ reason: reason || "" }), timeoutMs: 12000 });

// Leadership transfer
export const requestLeadershipTransfer = (teamId, toUserId, note, token) =>
  apiRequest(`/api/v1/teams/${enc(teamId)}/leadership-transfer`, { method: "POST", headers: authHeaders(token, true), body: JSON.stringify({ to_user_id: toUserId, note: note || "" }), timeoutMs: 12000 });
export const listIncomingLeadershipTransfers = (token) =>
  apiRequest("/api/v1/teams/leadership-transfers/incoming", { headers: authHeaders(token), timeoutMs: 12000 });
export const respondLeadershipTransfer = (transferId, decision, token) =>
  apiRequest(`/api/v1/teams/leadership-transfers/${enc(transferId)}/respond`, { method: "POST", headers: authHeaders(token, true), body: JSON.stringify({ decision }), timeoutMs: 12000 });
export const cancelLeadershipTransfer = (teamId, transferId, token) =>
  apiRequest(`/api/v1/teams/${enc(teamId)}/leadership-transfer/${enc(transferId)}`, { method: "DELETE", headers: authHeaders(token), timeoutMs: 12000 });

// Project offers & member consent
export const offerProjectToTeam = (projectId, teamId, note, token) =>
  apiRequest(`/api/v1/teams/projects/${enc(projectId)}/offer`, { method: "POST", headers: authHeaders(token, true), body: JSON.stringify({ team_id: teamId, note: note || "" }), timeoutMs: 15000 });
export const listClientTeamAssignments = (token) =>
  apiRequest("/api/v1/teams/assignments/client", { headers: authHeaders(token), timeoutMs: 15000 });
export const listFreelancerTeamAssignments = (token) =>
  apiRequest("/api/v1/teams/assignments/my", { headers: authHeaders(token), timeoutMs: 15000 });
export const proposeTeamRoster = (assignmentId, payload, token) =>
  apiRequest(`/api/v1/teams/assignments/${enc(assignmentId)}/roster`, { method: "POST", headers: authHeaders(token, true), body: JSON.stringify(payload), timeoutMs: 15000 });
export const respondTeamParticipation = (assignmentId, decision, note, token) =>
  apiRequest(`/api/v1/teams/assignments/${enc(assignmentId)}/participate`, { method: "POST", headers: authHeaders(token, true), body: JSON.stringify({ decision, note: note || "" }), timeoutMs: 12000 });
export const confirmTeamRoster = (assignmentId, token) =>
  apiRequest(`/api/v1/teams/assignments/${enc(assignmentId)}/confirm`, { method: "POST", headers: authHeaders(token), timeoutMs: 15000 });

// Internal team tasks
export const listTeamTasks = (assignmentId, token) =>
  apiRequest(`/api/v1/teams/assignments/${enc(assignmentId)}/tasks`, { headers: authHeaders(token), timeoutMs: 12000 });
export const createTeamTask = (assignmentId, payload, token) =>
  apiRequest(`/api/v1/teams/assignments/${enc(assignmentId)}/tasks`, { method: "POST", headers: authHeaders(token, true), body: JSON.stringify(payload), timeoutMs: 12000 });
export const updateTeamTask = (taskId, payload, token) =>
  apiRequest(`/api/v1/teams/tasks/${enc(taskId)}`, { method: "PATCH", headers: authHeaders(token, true), body: JSON.stringify(payload), timeoutMs: 12000 });
export const deleteTeamTask = (taskId, token) =>
  apiRequest(`/api/v1/teams/tasks/${enc(taskId)}`, { method: "DELETE", headers: authHeaders(token), timeoutMs: 12000 });

// Strictly private internal team chat & files
export const listInternalTeamMessages = (teamId, assignmentId, token) =>
  apiRequest(`/api/v1/teams/${enc(teamId)}/internal-messages${assignmentId ? `?assignment_id=${enc(assignmentId)}` : ""}`, { headers: authHeaders(token), timeoutMs: 12000 });
export const sendInternalTeamMessage = (teamId, payload, token) =>
  apiRequest(`/api/v1/teams/${enc(teamId)}/internal-messages`, { method: "POST", headers: authHeaders(token, true), body: JSON.stringify(payload), timeoutMs: 12000 });
export const markInternalTeamMessagesRead = (teamId, assignmentId, token) =>
  apiRequest(`/api/v1/teams/${enc(teamId)}/internal-messages/read${assignmentId ? `?assignment_id=${enc(assignmentId)}` : ""}`, { method: "POST", headers: authHeaders(token), timeoutMs: 12000 });
export const listInternalTeamAttachments = (teamId, token) =>
  apiRequest(`/api/v1/teams/${enc(teamId)}/internal-attachments`, { headers: authHeaders(token), timeoutMs: 12000 });
export const uploadInternalTeamAttachment = (teamId, file, assignmentId, token) => {
  const fd = new FormData();
  fd.append("file", file);
  if (assignmentId) fd.append("assignment_id", assignmentId);
  return apiRequest(`/api/v1/teams/${enc(teamId)}/internal-attachments`, { method: "POST", headers: authHeaders(token, false), body: fd, timeoutMs: 30000 });
};
export const getInternalAttachmentDownloadUrl = (attachmentId, token) =>
  apiRequest(`/api/v1/teams/internal-attachments/${enc(attachmentId)}/download`, { headers: authHeaders(token), timeoutMs: 12000 });

// Separate Client <-> Team Leader channel & approved deliverables
export const listTeamClientMessages = (assignmentId, token) =>
  apiRequest(`/api/v1/teams/assignments/${enc(assignmentId)}/client-messages`, { headers: authHeaders(token), timeoutMs: 12000 });
export const sendTeamClientMessage = (assignmentId, body, token) =>
  apiRequest(`/api/v1/teams/assignments/${enc(assignmentId)}/client-messages`, { method: "POST", headers: authHeaders(token, true), body: JSON.stringify({ body }), timeoutMs: 12000 });
export const listTeamDeliverables = (assignmentId, token) =>
  apiRequest(`/api/v1/teams/assignments/${enc(assignmentId)}/deliverables`, { headers: authHeaders(token), timeoutMs: 12000 });
export const submitTeamDeliverable = (assignmentId, payload, token) =>
  apiRequest(`/api/v1/teams/assignments/${enc(assignmentId)}/deliverables`, { method: "POST", headers: authHeaders(token, true), body: JSON.stringify(payload), timeoutMs: 15000 });
export const reviewTeamDeliverable = (deliverableId, status, clientFeedback, token) =>
  apiRequest(`/api/v1/teams/deliverables/${enc(deliverableId)}`, { method: "PATCH", headers: authHeaders(token, true), body: JSON.stringify({ status, client_feedback: clientFeedback || "" }), timeoutMs: 12000 });
