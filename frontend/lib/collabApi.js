/**
 * Client API helpers for collaboration, AI tools, milestones, chat, files,
 * meetings, notifications, reviews, disputes, portfolio, planner & health monitor.
 */

import { apiRequest } from "@/lib/api";

function headers(token, json = false) {
  const h = {};
  if (json) h["Content-Type"] = "application/json";
  if (token && typeof token === "string" && token.trim()) {
    h.Authorization = `Bearer ${token.trim()}`;
  }
  return h;
}

const enc = encodeURIComponent;

// AI Tools
export const estimateProjectCost = (payload, token) =>
  apiRequest("/api/v1/collab/ai/estimate-cost", { method: "POST", headers: headers(token, true), body: JSON.stringify(payload), timeoutMs: 55000 });
export const listCostEstimates = (token, projectId) =>
  apiRequest(`/api/v1/collab/ai/cost-estimates${projectId ? `?project_id=${enc(projectId)}` : ""}`, { headers: headers(token), timeoutMs: 12000 });
export const checkDeliverableWithAI = (payload, token) =>
  apiRequest("/api/v1/collab/ai/check-deliverable", { method: "POST", headers: headers(token, true), body: JSON.stringify(payload), timeoutMs: 55000 });
export const listDeliverableAIReviews = (projectId, token) =>
  apiRequest(`/api/v1/collab/ai/deliverable-reviews/${enc(projectId)}`, { headers: headers(token), timeoutMs: 12000 });
export const askProjectAssistant = (projectId, question, token) =>
  apiRequest("/api/v1/collab/ai/project-assistant", { method: "POST", headers: headers(token, true), body: JSON.stringify({ project_id: projectId, question }), timeoutMs: 55000 });
export const suggestPlannerTasks = (selectionId, focusNote, token) =>
  apiRequest("/api/v1/collab/ai/suggest-tasks", { method: "POST", headers: headers(token, true), body: JSON.stringify({ selection_id: selectionId, focus_note: focusNote || "" }), timeoutMs: 55000 });

// Recommendations & Smart Matching
export const getFreelancerRecommendations = (projectId, token) =>
  apiRequest(`/api/v1/collab/client/projects/${enc(projectId)}/recommendations`, { headers: headers(token), timeoutMs: 15000 });
export const getSmartProjectMatches = (filters, token) => {
  const qs = new URLSearchParams();
  if (filters?.skill) qs.set("skill", filters.skill);
  if (filters?.category) qs.set("category", filters.category);
  if (filters?.complexity) qs.set("complexity", filters.complexity);
  if (filters?.budgetMin) qs.set("budget_min", String(filters.budgetMin));
  if (filters?.maxDurationDays) qs.set("max_duration_days", String(filters.maxDurationDays));
  const q = qs.toString();
  return apiRequest(`/api/v1/collab/freelancer/smart-matches${q ? `?${q}` : ""}`, { headers: headers(token), timeoutMs: 15000 });
};
export const saveOpportunity = (projectId, token) =>
  apiRequest(`/api/v1/collab/freelancer/saved-projects/${enc(projectId)}`, { method: "POST", headers: headers(token), timeoutMs: 12000 });
export const unsaveOpportunity = (projectId, token) =>
  apiRequest(`/api/v1/collab/freelancer/saved-projects/${enc(projectId)}`, { method: "DELETE", headers: headers(token), timeoutMs: 12000 });

// Milestones
export const listProjectMilestones = (projectId, token) =>
  apiRequest(`/api/v1/collab/projects/${enc(projectId)}/milestones`, { headers: headers(token), timeoutMs: 12000 });
export const createMilestone = (projectId, payload, token) =>
  apiRequest(`/api/v1/collab/client/projects/${enc(projectId)}/milestones`, { method: "POST", headers: headers(token, true), body: JSON.stringify(payload), timeoutMs: 15000 });
export const updateMilestoneClient = (milestoneId, payload, token) =>
  apiRequest(`/api/v1/collab/client/milestones/${enc(milestoneId)}`, { method: "PATCH", headers: headers(token, true), body: JSON.stringify(payload), timeoutMs: 15000 });
export const reviewMilestoneClient = (milestoneId, decision, clientFeedback, token) =>
  apiRequest(`/api/v1/collab/client/milestones/${enc(milestoneId)}/review`, { method: "POST", headers: headers(token, true), body: JSON.stringify({ decision, client_feedback: clientFeedback || "" }), timeoutMs: 15000 });
export const deleteMilestoneClient = (milestoneId, token) =>
  apiRequest(`/api/v1/collab/client/milestones/${enc(milestoneId)}`, { method: "DELETE", headers: headers(token), timeoutMs: 12000 });
export const updateMilestoneFreelancer = (milestoneId, payload, token) =>
  apiRequest(`/api/v1/collab/freelancer/milestones/${enc(milestoneId)}`, { method: "PATCH", headers: headers(token, true), body: JSON.stringify(payload), timeoutMs: 15000 });

// Personal Work Planner
export const listFreelancerTasks = (token) =>
  apiRequest("/api/v1/collab/freelancer/tasks", { headers: headers(token), timeoutMs: 12000 });
export const createFreelancerTask = (payload, token) =>
  apiRequest("/api/v1/collab/freelancer/tasks", { method: "POST", headers: headers(token, true), body: JSON.stringify(payload), timeoutMs: 12000 });
export const updateFreelancerTask = (taskId, payload, token) =>
  apiRequest(`/api/v1/collab/freelancer/tasks/${enc(taskId)}`, { method: "PATCH", headers: headers(token, true), body: JSON.stringify(payload), timeoutMs: 12000 });
export const deleteFreelancerTask = (taskId, token) =>
  apiRequest(`/api/v1/collab/freelancer/tasks/${enc(taskId)}`, { method: "DELETE", headers: headers(token), timeoutMs: 12000 });

// Portfolio Builder & Client Permissions
export const listPortfolioItems = (token) =>
  apiRequest("/api/v1/collab/freelancer/portfolio", { headers: headers(token), timeoutMs: 12000 });
export const createPortfolioItem = (payload, token) =>
  apiRequest("/api/v1/collab/freelancer/portfolio", { method: "POST", headers: headers(token, true), body: JSON.stringify(payload), timeoutMs: 15000 });
export const updatePortfolioItem = (itemId, payload, token) =>
  apiRequest(`/api/v1/collab/freelancer/portfolio/${enc(itemId)}`, { method: "PATCH", headers: headers(token, true), body: JSON.stringify(payload), timeoutMs: 12000 });
export const deletePortfolioItem = (itemId, token) =>
  apiRequest(`/api/v1/collab/freelancer/portfolio/${enc(itemId)}`, { method: "DELETE", headers: headers(token), timeoutMs: 12000 });
export const listClientPortfolioRequests = (token) =>
  apiRequest("/api/v1/collab/client/portfolio-requests", { headers: headers(token), timeoutMs: 12000 });
export const decidePortfolioPermission = (itemId, status, note, token) =>
  apiRequest(`/api/v1/collab/client/portfolio-requests/${enc(itemId)}`, { method: "PATCH", headers: headers(token, true), body: JSON.stringify({ status, note: note || "" }), timeoutMs: 12000 });

// Certificate Reminders & Performance
export const getCertificateReminders = (token) =>
  apiRequest("/api/v1/collab/freelancer/certificate-reminders", { headers: headers(token), timeoutMs: 12000 });
export const updateCertificateReminderDays = (certId, days, token) =>
  apiRequest(`/api/v1/collab/freelancer/certificates/${enc(certId)}/reminder`, { method: "PATCH", headers: headers(token, true), body: JSON.stringify({ expiry_reminder_days: Number(days) }), timeoutMs: 12000 });
export const getFreelancerPerformance = (token) =>
  apiRequest("/api/v1/collab/freelancer/performance", { headers: headers(token), timeoutMs: 15000 });

// Shared Collaboration
export const listConversations = (token) =>
  apiRequest("/api/v1/collab/conversations", { headers: headers(token), timeoutMs: 12000 });
export const markMessagesRead = (selectionId, token) =>
  apiRequest(`/api/v1/collab/selections/${enc(selectionId)}/messages/read`, { method: "POST", headers: headers(token), timeoutMs: 12000 });
export const listSelectionAttachments = (selectionId, token) =>
  apiRequest(`/api/v1/collab/selections/${enc(selectionId)}/attachments`, { headers: headers(token), timeoutMs: 12000 });
export const uploadSelectionAttachment = (selectionId, file, token) => {
  const fd = new FormData();
  fd.append("file", file);
  return apiRequest(`/api/v1/collab/selections/${enc(selectionId)}/attachments`, { method: "POST", headers: headers(token, false), body: fd, timeoutMs: 30000 });
};
export const getAttachmentDownloadUrl = (attachmentId, token) =>
  apiRequest(`/api/v1/collab/attachments/${enc(attachmentId)}/download`, { headers: headers(token), timeoutMs: 12000 });
export const getProjectTimeline = (projectId, token) =>
  apiRequest(`/api/v1/collab/projects/${enc(projectId)}/timeline`, { headers: headers(token), timeoutMs: 12000 });
export const listNotifications = (token) =>
  apiRequest("/api/v1/collab/notifications", { headers: headers(token), timeoutMs: 12000 });
export const markNotificationRead = (notifId, token) =>
  apiRequest(`/api/v1/collab/notifications/${enc(notifId)}/read`, { method: "POST", headers: headers(token), timeoutMs: 12000 });
export const markAllNotificationsRead = (token) =>
  apiRequest("/api/v1/collab/notifications/read-all", { method: "POST", headers: headers(token), timeoutMs: 12000 });
export const listMeetings = (token) =>
  apiRequest("/api/v1/collab/meetings", { headers: headers(token), timeoutMs: 12000 });
export const proposeMeeting = (selectionId, payload, token) =>
  apiRequest(`/api/v1/collab/selections/${enc(selectionId)}/meetings`, { method: "POST", headers: headers(token, true), body: JSON.stringify(payload), timeoutMs: 15000 });
export const updateMeeting = (meetingId, payload, token) =>
  apiRequest(`/api/v1/collab/meetings/${enc(meetingId)}`, { method: "PATCH", headers: headers(token, true), body: JSON.stringify(payload), timeoutMs: 12000 });
export const listReviews = (token) =>
  apiRequest("/api/v1/collab/reviews", { headers: headers(token), timeoutMs: 12000 });
export const submitProjectReview = (selectionId, payload, token) =>
  apiRequest(`/api/v1/collab/selections/${enc(selectionId)}/reviews`, { method: "POST", headers: headers(token, true), body: JSON.stringify(payload), timeoutMs: 15000 });
export const listDisputes = (token) =>
  apiRequest("/api/v1/collab/disputes", { headers: headers(token), timeoutMs: 12000 });
export const createDispute = (selectionId, payload, token) =>
  apiRequest(`/api/v1/collab/selections/${enc(selectionId)}/disputes`, { method: "POST", headers: headers(token, true), body: JSON.stringify(payload), timeoutMs: 15000 });
export const listDisputeMessages = (disputeId, token) =>
  apiRequest(`/api/v1/collab/disputes/${enc(disputeId)}/messages`, { headers: headers(token), timeoutMs: 12000 });
export const addDisputeMessage = (disputeId, payload, token) =>
  apiRequest(`/api/v1/collab/disputes/${enc(disputeId)}/messages`, { method: "POST", headers: headers(token, true), body: JSON.stringify(payload), timeoutMs: 12000 });
export const getProjectHistory = (token) =>
  apiRequest("/api/v1/collab/history", { headers: headers(token), timeoutMs: 15000 });
export const getHealthOverview = (token) =>
  apiRequest("/api/v1/collab/health-overview", { headers: headers(token), timeoutMs: 15000 });
export const getProjectHealth = (projectId, token) =>
  apiRequest(`/api/v1/collab/projects/${enc(projectId)}/health`, { headers: headers(token), timeoutMs: 15000 });
