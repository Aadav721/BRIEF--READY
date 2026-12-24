/**
 * Client API helpers for BriefReady Round 3 features:
 * - Project Execution Intelligence
 * - Comprehensive Deliverable Verification & Revision Comparison
 * - Freelancer Trust & Credential Verification Profiles
 * - Portfolio AI Enhancement
 * - Admin Dispute & Certificate Review Console
 * - External Calendar Integration & .ics Export
 */

import { apiRequest } from "@/lib/api";

function getBaseUrl() {
  return (process.env.NEXT_PUBLIC_API_BASE_URL || "").trim().replace(/\/+$/, "");
}

function headers(token, json = false) {
  const h = {};
  if (json) h["Content-Type"] = "application/json";
  if (token && typeof token === "string" && token.trim()) {
    h.Authorization = `Bearer ${token.trim()}`;
  }
  return h;
}

const enc = encodeURIComponent;

// Improvement 1 — Execution Intelligence
export const generateExecutionPlan = (projectId, planningNotes, token) =>
  apiRequest(`/api/v1/execution/projects/${enc(projectId)}/generate-plan`, {
    method: "POST",
    headers: headers(token, true),
    body: JSON.stringify({ planning_notes: planningNotes || "" }),
    timeoutMs: 65000,
  });

export const getProjectExecutionPlan = (projectId, token) =>
  apiRequest(`/api/v1/execution/projects/${enc(projectId)}/plan`, {
    headers: headers(token),
    timeoutMs: 15000,
  });

export const approveExecutionPlan = (planId, payload, token) =>
  apiRequest(`/api/v1/execution/plans/${enc(planId)}/approve`, {
    method: "PATCH",
    headers: headers(token, true),
    body: JSON.stringify(payload),
    timeoutMs: 25000,
  });

export const getMyExecutionTasks = (token) =>
  apiRequest("/api/v1/execution/freelancer/my-tasks", {
    headers: headers(token),
    timeoutMs: 15000,
  });

export const createExecutionTask = (projectId, payload, token) =>
  apiRequest(`/api/v1/execution/projects/${enc(projectId)}/tasks`, {
    method: "POST",
    headers: headers(token, true),
    body: JSON.stringify(payload),
    timeoutMs: 15000,
  });

export const updateExecutionTask = (taskId, payload, token) =>
  apiRequest(`/api/v1/execution/tasks/${enc(taskId)}`, {
    method: "PATCH",
    headers: headers(token, true),
    body: JSON.stringify(payload),
    timeoutMs: 15000,
  });

export const analyzeProjectRisk = (projectId, token) =>
  apiRequest(`/api/v1/execution/projects/${enc(projectId)}/analyze-risk`, {
    method: "POST",
    headers: headers(token),
    timeoutMs: 60000,
  });

// Improvement 2 — Deliverable Verification & Revision Comparison
export const verifyDeliverableComprehensive = (payload, token) =>
  apiRequest("/api/v1/collab/ai/verify-deliverable", {
    method: "POST",
    headers: headers(token, true),
    body: JSON.stringify(payload),
    timeoutMs: 65000,
  });

export const compareSubmissions = (payload, token) =>
  apiRequest("/api/v1/collab/ai/compare-submissions", {
    method: "POST",
    headers: headers(token, true),
    body: JSON.stringify(payload),
    timeoutMs: 60000,
  });

// Phase 5E — Portfolio AI Enhancement
export const enhancePortfolioWithAI = (payload, token) =>
  apiRequest("/api/v1/collab/ai/enhance-portfolio", {
    method: "POST",
    headers: headers(token, true),
    body: JSON.stringify(payload),
    timeoutMs: 55000,
  });

// Improvement 3 — Trust & Credibility Profiles
export const getMyCredibilityProfile = (token) =>
  apiRequest("/api/v1/trust/me", { headers: headers(token), timeoutMs: 15000 });

export const getFreelancerCredibilityProfile = (freelancerId, token) =>
  apiRequest(`/api/v1/trust/freelancers/${enc(freelancerId)}`, {
    headers: headers(token),
    timeoutMs: 15000,
  });

// Phase 5C — Admin Dispute & Certificate Review Console
export const getAdminOverview = (token) =>
  apiRequest("/api/v1/admin/overview", { headers: headers(token), timeoutMs: 15000 });

export const adminListDisputes = (token) =>
  apiRequest("/api/v1/admin/disputes", { headers: headers(token), timeoutMs: 15000 });

export const adminGetDisputeDetail = (disputeId, token) =>
  apiRequest(`/api/v1/admin/disputes/${enc(disputeId)}`, {
    headers: headers(token),
    timeoutMs: 15000,
  });

export const adminUpdateDispute = (disputeId, payload, token) =>
  apiRequest(`/api/v1/admin/disputes/${enc(disputeId)}`, {
    method: "PATCH",
    headers: headers(token, true),
    body: JSON.stringify(payload),
    timeoutMs: 15000,
  });

export const adminAddDisputeNote = (disputeId, note, token) =>
  apiRequest(`/api/v1/admin/disputes/${enc(disputeId)}/notes`, {
    method: "POST",
    headers: headers(token, true),
    body: JSON.stringify({ note }),
    timeoutMs: 15000,
  });

export const adminListCertificates = (token) =>
  apiRequest("/api/v1/admin/certificates", { headers: headers(token), timeoutMs: 15000 });

export const adminDownloadCertificate = (certId, token) =>
  apiRequest(`/api/v1/admin/certificates/${enc(certId)}/download`, {
    headers: headers(token),
    timeoutMs: 15000,
  });

export const adminDecideCertificate = (certId, payload, token) =>
  apiRequest(`/api/v1/admin/certificates/${enc(certId)}/decision`, {
    method: "POST",
    headers: headers(token, true),
    body: JSON.stringify(payload),
    timeoutMs: 15000,
  });

export const adminListAuditLogs = (token) =>
  apiRequest("/api/v1/admin/audit-logs", { headers: headers(token), timeoutMs: 15000 });

// Phase 5B — External Calendar Integration & .ics Export
export const getCalendarStatus = (token) =>
  apiRequest("/api/v1/calendar/status", { headers: headers(token), timeoutMs: 12000 });

export const connectGoogleCalendar = (returnPath, token) =>
  apiRequest(`/api/v1/calendar/google/connect?return_path=${enc(returnPath || "/client/meetings")}`, {
    headers: headers(token),
    timeoutMs: 15000,
  });

export const disconnectGoogleCalendar = (token) =>
  apiRequest("/api/v1/calendar/google/disconnect", {
    method: "DELETE",
    headers: headers(token),
    timeoutMs: 12000,
  });

export async function downloadMeetingIcsFile(meetingId, token) {
  const base = getBaseUrl();
  if (!base) return { ok: false, error: "Backend API URL is not configured." };
  try {
    const resp = await fetch(`${base}/api/v1/calendar/meetings/${enc(meetingId)}.ics`, {
      headers: headers(token),
    });
    if (!resp.ok) {
      return { ok: false, error: "Unable to export meeting calendar file." };
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `briefready-meeting-${meetingId}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return { ok: true };
  } catch {
    return { ok: false, error: "Network error while exporting calendar file." };
  }
}
