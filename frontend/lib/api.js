/**
 * Centralized API communication layer for BriefReady.
 *
 * Reads the backend base URL from `NEXT_PUBLIC_API_BASE_URL` so deployment
 * URLs are never hardcoded in application code.
 */

const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_ANALYSIS_TIMEOUT_MS = 55000;
const HEALTH_CACHE_TTL_MS = 30000;
const HEALTH_RETRY_DELAY_MS = 1500;
const HEALTH_MAX_ATTEMPTS = 2;
const HEALTH_PER_ATTEMPT_MAX_MS = 45000;
const RETRYABLE_HEALTH_STATUSES = new Set([502, 503, 504]);

let _healthCache = null;
let _healthInFlight = null;
let _healthDetailsCache = null;
let _healthDetailsInFlight = null;

function getApiBaseUrl() {
  const rawUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!rawUrl || !rawUrl.trim()) {
    return null;
  }
  return rawUrl.trim().replace(/\/+$/, "");
}

function parsePositiveInt(raw, fallback) {
  const parsed = Number.parseInt(raw ?? "", 10);
  if (Number.isFinite(parsed) && parsed > 0) {
    return parsed;
  }
  return fallback;
}

function getTimeoutMs(overrideMs) {
  if (Number.isFinite(overrideMs) && overrideMs > 0) {
    return overrideMs;
  }
  return parsePositiveInt(process.env.NEXT_PUBLIC_API_TIMEOUT_MS, DEFAULT_TIMEOUT_MS);
}

function getAnalysisTimeoutMs() {
  return parsePositiveInt(
    process.env.NEXT_PUBLIC_ANALYSIS_TIMEOUT_MS,
    DEFAULT_ANALYSIS_TIMEOUT_MS
  );
}

function extractSafeErrorDetail(payload, status) {
  if (payload && typeof payload === "object" && typeof payload.detail === "string") {
    const cleaned = payload.detail.trim();
    if (cleaned.length > 0 && cleaned.length <= 400) {
      return cleaned;
    }
  }
  if (status === 401) {
    return "Your session has expired or is invalid. Please sign in again.";
  }
  if (status === 429) {
    return "Rate limit exceeded. Please wait a moment and try again.";
  }
  if (status === 503) {
    return "The AI analysis service is currently unavailable or not configured.";
  }
  if (status === 504) {
    return "The AI analysis request timed out. Please try again.";
  }
  return `Backend responded with HTTP ${status}.`;
}

/**
 * Perform a timeout-bounded HTTP request against the FastAPI backend.
 *
 * @param {string} path - API route starting with `/` (e.g. `/health`).
 * @param {RequestInit & { timeoutMs?: number }} [options] - Fetch options.
 * @returns {Promise<{ ok: boolean, data: any, status: number | null, error: string | null }>}
 */
export async function apiRequest(path, options = {}) {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    return {
      ok: false,
      data: null,
      status: null,
      error: "Backend URL is not configured (set NEXT_PUBLIC_API_BASE_URL).",
    };
  }

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${baseUrl}${normalizedPath}`;
  const { timeoutMs: overrideTimeoutMs, ...fetchOptions } = options;
  const timeoutMs = getTimeoutMs(overrideTimeoutMs);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  // Merge caller abort signal if supplied.
  const onExternalAbort = () => controller.abort();
  if (fetchOptions.signal) {
    if (fetchOptions.signal.aborted) {
      clearTimeout(timeoutId);
      return {
        ok: false,
        data: null,
        status: null,
        error: "Request cancelled.",
      };
    }
    fetchOptions.signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    const response = await fetch(url, {
      ...fetchOptions,
      method: fetchOptions.method ?? "GET",
      headers: {
        Accept: "application/json",
        ...(fetchOptions.headers ?? {}),
      },
      cache: "no-store",
      signal: controller.signal,
    });

    const contentType = response.headers.get("content-type") ?? "";
    const isJson = contentType.includes("application/json");

    if (!response.ok) {
      let errorPayload = null;
      if (isJson) {
        try {
          errorPayload = await response.json();
        } catch {
          errorPayload = null;
        }
      }
      return {
        ok: false,
        data: null,
        status: response.status,
        error: extractSafeErrorDetail(errorPayload, response.status),
      };
    }

    if (!isJson) {
      return {
        ok: false,
        data: null,
        status: response.status,
        error: "Backend returned a non-JSON response.",
      };
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      return {
        ok: false,
        data: null,
        status: response.status,
        error: "Backend returned invalid JSON.",
      };
    }

    return {
      ok: true,
      data: payload,
      status: response.status,
      error: null,
    };
  } catch (err) {
    if (err && err.name === "AbortError") {
      const wasCallerCancel = Boolean(fetchOptions.signal && fetchOptions.signal.aborted);
      return {
        ok: false,
        data: null,
        status: null,
        error: wasCallerCancel
          ? "Request cancelled."
          : `Connection timed out after ${Math.round(timeoutMs / 1000)} seconds.`,
      };
    }

    return {
      ok: false,
      data: null,
      status: null,
      error: "Unable to reach the backend service right now. If the server is waking up, please retry in a moment.",
    };
  } finally {
    clearTimeout(timeoutId);
    if (fetchOptions.signal) {
      fetchOptions.signal.removeEventListener("abort", onExternalAbort);
    }
  }
}

function delayMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableHealthResult(result) {
  if (!result || result.ok) return false;
  if (result.status !== null) return RETRYABLE_HEALTH_STATUSES.has(result.status);
  return typeof result.error === "string" && !result.error.includes("NEXT_PUBLIC_API_BASE_URL");
}

/**
 * Call the FastAPI `/health` endpoint with shared in-flight deduplication and
 * one bounded retry to ride out hosting cold starts / transient 502-504 wakes.
 *
 * Caller AbortSignals never cancel the shared in-flight probe so sibling
 * components (`WorkspaceShell` + `BackendStatusCard`) share one request.
 *
 * @param {{ signal?: AbortSignal, force?: boolean, onRetry?: () => void, retryDelayMs?: number, maxAttempts?: number }} [options]
 * @returns {Promise<{ connected: boolean, service: string | null, error: string | null, checkedAt: string, attempts: number }>}
 */
export async function checkBackendHealth(options = {}) {
  const force = Boolean(options.force);
  const now = Date.now();
  if (!force && _healthCache && now - _healthCache.ts < HEALTH_CACHE_TTL_MS) {
    return _healthCache.value;
  }

  if (!force && _healthInFlight) {
    return _healthInFlight;
  }

  const maxAttempts = Math.max(1, Number.isFinite(options.maxAttempts) ? options.maxAttempts : HEALTH_MAX_ATTEMPTS);
  const retryWaitMs = Number.isFinite(options.retryDelayMs) && options.retryDelayMs >= 0 ? options.retryDelayMs : HEALTH_RETRY_DELAY_MS;
  const perAttemptMs = Math.min(getTimeoutMs(), HEALTH_PER_ATTEMPT_MAX_MS);
  const checkedAt = new Date().toISOString();

  const run = (async () => {
    let lastResult = null;
    let attempts = 0;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      attempts = attempt;
      lastResult = await apiRequest("/health", {
        method: "GET",
        timeoutMs: perAttemptMs,
      });

      if (lastResult.ok) break;
      if (attempt < maxAttempts && isRetryableHealthResult(lastResult)) {
        if (typeof options.onRetry === "function") {
          try {
            options.onRetry(attempt + 1);
          } catch {
            // Never let UI callbacks break the health check promise.
          }
        }
        if (retryWaitMs > 0) await delayMs(retryWaitMs);
        continue;
      }
      break;
    }

    if (!lastResult || !lastResult.ok) {
      return {
        connected: false,
        service: null,
        error: lastResult?.error || "Unable to reach the backend service right now.",
        checkedAt,
        attempts,
      };
    }

    const payload = lastResult.data;
    const isValidHealthPayload =
      payload !== null &&
      typeof payload === "object" &&
      payload.status === "ok" &&
      payload.service === "briefready-api";

    if (!isValidHealthPayload) {
      return {
        connected: false,
        service: null,
        error: "Backend health response did not match the expected contract.",
        checkedAt,
        attempts,
      };
    }

    const value = {
      connected: true,
      service: payload.service,
      error: null,
      checkedAt,
      attempts,
    };
    _healthCache = { ts: Date.now(), value };
    return value;
  })();

  _healthInFlight = run.finally(() => {
    if (_healthInFlight === run) {
      _healthInFlight = null;
    }
  });
  return _healthInFlight;
}

/**
 * Fetch secret-free component readiness flags from `/health/details`.
 * Caches successful results briefly so dashboards avoid duplicate calls.
 *
 * @param {{ force?: boolean }} [options]
 * @returns {Promise<{ ok: boolean, ai: { configured: boolean, provider: string } | null, supabase: { authConfigured: boolean, databaseConfigured: boolean } | null }>}
 */
export async function getBackendHealthDetails(options = {}) {
  const force = Boolean(options.force);
  const now = Date.now();
  if (!force && _healthDetailsCache && now - _healthDetailsCache.ts < HEALTH_CACHE_TTL_MS) {
    return _healthDetailsCache.value;
  }
  if (!force && _healthDetailsInFlight) {
    return _healthDetailsInFlight;
  }

  const run = (async () => {
    const res = await apiRequest("/health/details", {
      method: "GET",
      timeoutMs: Math.min(getTimeoutMs(), 15000),
    });
    if (!res.ok || !res.data || typeof res.data !== "object") {
      return { ok: false, ai: null, supabase: null };
    }
    const aiRaw = res.data.ai;
    const sbRaw = res.data.supabase;
    const value = {
      ok: true,
      ai:
        aiRaw && typeof aiRaw === "object"
          ? {
              configured: Boolean(aiRaw.configured),
              provider: typeof aiRaw.provider === "string" ? aiRaw.provider : "unconfigured",
            }
          : null,
      supabase:
        sbRaw && typeof sbRaw === "object"
          ? {
              authConfigured: Boolean(sbRaw.auth_configured),
              databaseConfigured: Boolean(sbRaw.database_configured),
            }
          : null,
    };
    _healthDetailsCache = { ts: Date.now(), value };
    return value;
  })();

  _healthDetailsInFlight = run.finally(() => {
    if (_healthDetailsInFlight === run) {
      _healthDetailsInFlight = null;
    }
  });
  return _healthDetailsInFlight;
}

/** Reset cached health state (used by unit tests). */
export function resetHealthCacheForTests() {
  _healthCache = null;
  _healthInFlight = null;
  _healthDetailsCache = null;
  _healthDetailsInFlight = null;
}

function isValidAnalysisPayload(payload) {
  return (
    payload !== null &&
    typeof payload === "object" &&
    typeof payload.project_title === "string" &&
    typeof payload.project_summary === "string" &&
    typeof payload.original_request === "string" &&
    Array.isArray(payload.confirmed_requirements) &&
    Array.isArray(payload.unclear_requirements) &&
    Array.isArray(payload.missing_requirements) &&
    Array.isArray(payload.deliverables) &&
    Array.isArray(payload.clarification_questions) &&
    payload.project_brief !== null &&
    typeof payload.project_brief === "object" &&
    payload.metadata !== null &&
    typeof payload.metadata === "object"
  );
}

/**
 * Submit a client project request to the live FastAPI AI analysis endpoint.
 *
 * @param {{ originalRequest: string, projectTitle?: string, contextNotes?: string, accessToken?: string | null, signal?: AbortSignal }} params
 * @returns {Promise<{ ok: boolean, analysis: any | null, status: number | null, error: string | null }>}
 */
export async function analyzeProjectRequest({
  originalRequest,
  projectTitle,
  contextNotes,
  accessToken,
  signal,
}) {
  const body = {
    original_request: originalRequest,
  };
  if (projectTitle && projectTitle.trim()) {
    body.project_title = projectTitle.trim();
  }
  if (contextNotes && contextNotes.trim()) {
    body.context_notes = contextNotes.trim();
  }

  const headers = {
    "Content-Type": "application/json",
  };
  if (accessToken && typeof accessToken === "string" && accessToken.trim()) {
    headers.Authorization = `Bearer ${accessToken.trim()}`;
  }

  const result = await apiRequest("/api/v1/analysis", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    timeoutMs: getAnalysisTimeoutMs(),
    signal,
  });

  if (!result.ok) {
    return {
      ok: false,
      analysis: null,
      status: result.status,
      error: result.error,
    };
  }

  if (!isValidAnalysisPayload(result.data)) {
    return {
      ok: false,
      analysis: null,
      status: result.status,
      error: "Backend returned an invalid analysis response structure.",
    };
  }

  return {
    ok: true,
    analysis: result.data,
    status: result.status,
    error: null,
  };
}

// ── Client-Freelancer Platform & Certificate Verification APIs ────────────────

function authHeaders(accessToken, json = false) {
  const headers = {};
  if (json) headers["Content-Type"] = "application/json";
  if (accessToken && typeof accessToken === "string" && accessToken.trim()) {
    headers.Authorization = `Bearer ${accessToken.trim()}`;
  }
  return headers;
}

export async function getPlatformIdentity(accessToken) {
  return apiRequest("/api/v1/platform/me", {
    method: "GET",
    headers: authHeaders(accessToken),
    timeoutMs: 12000,
  });
}

export async function selectAccountRole(accountRole, accessToken) {
  return apiRequest("/api/v1/platform/role", {
    method: "POST",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify({ account_role: accountRole }),
    timeoutMs: 12000,
  });
}

export async function getClientProfile(accessToken) {
  return apiRequest("/api/v1/platform/client/profile", {
    method: "GET",
    headers: authHeaders(accessToken),
    timeoutMs: 12000,
  });
}

export async function saveClientProfile(payload, accessToken) {
  return apiRequest("/api/v1/platform/client/profile", {
    method: "PUT",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify(payload),
    timeoutMs: 12000,
  });
}

export async function listClientProjects(accessToken) {
  return apiRequest("/api/v1/platform/client/projects", {
    method: "GET",
    headers: authHeaders(accessToken),
    timeoutMs: 12000,
  });
}

export async function createClientProject(payload, accessToken) {
  return apiRequest("/api/v1/platform/client/projects", {
    method: "POST",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify(payload),
    timeoutMs: 30000,
  });
}

export async function updateClientProject(projectId, payload, accessToken) {
  return apiRequest(`/api/v1/platform/client/projects/${encodeURIComponent(projectId)}`, {
    method: "PATCH",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify(payload),
    timeoutMs: 30000,
  });
}

export async function deleteClientProject(projectId, accessToken) {
  return apiRequest(`/api/v1/platform/client/projects/${encodeURIComponent(projectId)}`, {
    method: "DELETE",
    headers: authHeaders(accessToken),
    timeoutMs: 12000,
  });
}

export async function listProjectDocuments(projectId, accessToken) {
  return apiRequest(`/api/v1/platform/client/projects/${encodeURIComponent(projectId)}/documents`, {
    method: "GET",
    headers: authHeaders(accessToken),
    timeoutMs: 12000,
  });
}

export async function uploadProjectDocument(projectId, file, accessToken) {
  const formData = new FormData();
  formData.append("file", file);
  return apiRequest(`/api/v1/platform/client/projects/${encodeURIComponent(projectId)}/documents`, {
    method: "POST",
    headers: authHeaders(accessToken, false),
    body: formData,
    timeoutMs: 30000,
  });
}

export async function getProjectDocumentDownload(projectId, docId, accessToken) {
  return apiRequest(
    `/api/v1/platform/client/projects/${encodeURIComponent(projectId)}/documents/${encodeURIComponent(docId)}/download`,
    { method: "GET", headers: authHeaders(accessToken), timeoutMs: 12000 }
  );
}

export async function getFreelancerProfile(accessToken) {
  return apiRequest("/api/v1/platform/freelancer/profile", {
    method: "GET",
    headers: authHeaders(accessToken),
    timeoutMs: 12000,
  });
}

export async function saveFreelancerProfile(payload, accessToken) {
  return apiRequest("/api/v1/platform/freelancer/profile", {
    method: "PUT",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify(payload),
    timeoutMs: 15000,
  });
}

export async function discoverFreelancers(filters, accessToken) {
  const params = new URLSearchParams();
  if (filters?.q) params.set("q", filters.q);
  if (filters?.skill) params.set("skill", filters.skill);
  if (filters?.specialization) params.set("specialization", filters.specialization);
  if (filters?.availability) params.set("availability", filters.availability);
  if (filters?.verifiedCertsOnly) params.set("verified_certs_only", "true");
  const qs = params.toString();
  return apiRequest(`/api/v1/platform/freelancers${qs ? `?${qs}` : ""}`, {
    method: "GET",
    headers: authHeaders(accessToken),
    timeoutMs: 15000,
  });
}

export async function getFreelancerDetail(freelancerId, accessToken) {
  return apiRequest(`/api/v1/platform/freelancers/${encodeURIComponent(freelancerId)}`, {
    method: "GET",
    headers: authHeaders(accessToken),
    timeoutMs: 12000,
  });
}

export async function listSelections(accessToken) {
  return apiRequest("/api/v1/platform/selections", {
    method: "GET",
    headers: authHeaders(accessToken),
    timeoutMs: 12000,
  });
}

export async function selectFreelancerForProject(projectId, freelancerUserId, selectionStatus, accessToken) {
  return apiRequest(`/api/v1/platform/projects/${encodeURIComponent(projectId)}/selections`, {
    method: "POST",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify({
      freelancer_user_id: freelancerUserId,
      selection_status: selectionStatus,
    }),
    timeoutMs: 15000,
  });
}

export async function removeFreelancerSelection(projectId, freelancerId, accessToken) {
  return apiRequest(
    `/api/v1/platform/projects/${encodeURIComponent(projectId)}/selections/${encodeURIComponent(freelancerId)}`,
    { method: "DELETE", headers: authHeaders(accessToken), timeoutMs: 12000 }
  );
}

export async function listOwnCertificates(accessToken) {
  return apiRequest("/api/v1/certificates", {
    method: "GET",
    headers: authHeaders(accessToken),
    timeoutMs: 15000,
  });
}

export async function uploadAndAnalyzeCertificate(formData, accessToken) {
  return apiRequest("/api/v1/certificates/upload-and-analyze", {
    method: "POST",
    headers: authHeaders(accessToken, false),
    body: formData,
    timeoutMs: 35000,
  });
}

export async function setCertificateVisibility(certId, isVisible, accessToken) {
  return apiRequest(`/api/v1/certificates/${encodeURIComponent(certId)}/visibility`, {
    method: "PATCH",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify({ is_visible_on_profile: Boolean(isVisible) }),
    timeoutMs: 12000,
  });
}

export async function getCertificateDownloadUrl(certId, accessToken) {
  return apiRequest(`/api/v1/certificates/${encodeURIComponent(certId)}/download`, {
    method: "GET",
    headers: authHeaders(accessToken),
    timeoutMs: 12000,
  });
}

export async function deleteCertificate(certId, accessToken) {
  return apiRequest(`/api/v1/certificates/${encodeURIComponent(certId)}`, {
    method: "DELETE",
    headers: authHeaders(accessToken),
    timeoutMs: 15000,
  });
}

export async function listOpenOpportunities(accessToken) {
  return apiRequest("/api/v1/platform/opportunities", {
    method: "GET",
    headers: authHeaders(accessToken),
    timeoutMs: 12000,
  });
}

export async function getOpenOpportunityDetail(projectId, accessToken) {
  return apiRequest(`/api/v1/platform/opportunities/${encodeURIComponent(projectId)}`, {
    method: "GET",
    headers: authHeaders(accessToken),
    timeoutMs: 12000,
  });
}

export async function acceptOpenOpportunity(projectId, note, accessToken) {
  return apiRequest(`/api/v1/platform/opportunities/${encodeURIComponent(projectId)}/accept`, {
    method: "POST",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify({ note: note || "" }),
    timeoutMs: 15000,
  });
}

export async function approveClientProjectBrief(projectId, payload, accessToken) {
  return apiRequest(`/api/v1/platform/client/projects/${encodeURIComponent(projectId)}/approve-brief`, {
    method: "POST",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify(payload ?? { publish_open: true }),
    timeoutMs: 30000,
  });
}

export async function respondToProjectInvitation(selectionId, decision, note, accessToken) {
  return apiRequest(`/api/v1/platform/selections/${encodeURIComponent(selectionId)}/respond`, {
    method: "POST",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify({ decision, note: note || "" }),
    timeoutMs: 15000,
  });
}

export async function updateFreelancerProjectProgress(selectionId, progressPercent, accessToken) {
  return apiRequest(`/api/v1/platform/selections/${encodeURIComponent(selectionId)}/progress`, {
    method: "PATCH",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify({ workflow_status: "WORK_IN_PROGRESS", progress_percent: Number(progressPercent) }),
    timeoutMs: 15000,
  });
}

export async function listProjectSubmissions(selectionId, accessToken) {
  return apiRequest(`/api/v1/platform/selections/${encodeURIComponent(selectionId)}/submissions`, {
    method: "GET",
    headers: authHeaders(accessToken),
    timeoutMs: 12000,
  });
}

export async function createProjectSubmission(selectionId, payload, accessToken) {
  return apiRequest(`/api/v1/platform/selections/${encodeURIComponent(selectionId)}/submissions`, {
    method: "POST",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify(payload),
    timeoutMs: 15000,
  });
}

export async function reviewProjectSubmission(submissionId, decision, clientFeedback, accessToken) {
  return apiRequest(`/api/v1/platform/submissions/${encodeURIComponent(submissionId)}/review`, {
    method: "PATCH",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify({ decision, client_feedback: clientFeedback || "" }),
    timeoutMs: 15000,
  });
}

export async function listProjectMessages(selectionId, accessToken) {
  return apiRequest(`/api/v1/platform/selections/${encodeURIComponent(selectionId)}/messages`, {
    method: "GET",
    headers: authHeaders(accessToken),
    timeoutMs: 12000,
  });
}

export async function sendProjectMessage(selectionId, body, accessToken) {
  return apiRequest(`/api/v1/platform/selections/${encodeURIComponent(selectionId)}/messages`, {
    method: "POST",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify({ body }),
    timeoutMs: 12000,
  });
}

export async function uploadFreelancerPhoto(file, accessToken) {
  const formData = new FormData();
  formData.append("file", file);
  return apiRequest("/api/v1/platform/freelancer/photo", {
    method: "POST",
    headers: authHeaders(accessToken, false),
    body: formData,
    timeoutMs: 20000,
  });
}

export async function getFreelancerPhotoUrl(accessToken) {
  return apiRequest("/api/v1/platform/freelancer/photo", {
    method: "GET",
    headers: authHeaders(accessToken),
    timeoutMs: 12000,
  });
}

export async function getFreelancerOnboardingStatus(accessToken) {
  return apiRequest("/api/v1/platform/freelancer/onboarding-status", {
    method: "GET",
    headers: authHeaders(accessToken),
    timeoutMs: 12000,
  });
}

/**
 * Upload & analyze a certificate with real XMLHttpRequest upload progress events.
 */
export function uploadCertificateWithProgress(formData, accessToken, onProgress) {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    return Promise.resolve({
      ok: false,
      data: null,
      status: null,
      error: "Backend URL is not configured (set NEXT_PUBLIC_API_BASE_URL).",
    });
  }

  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${baseUrl}/api/v1/certificates/upload-and-analyze`);
    xhr.timeout = 45000;
    if (accessToken && typeof accessToken === "string" && accessToken.trim()) {
      xhr.setRequestHeader("Authorization", `Bearer ${accessToken.trim()}`);
    }
    xhr.setRequestHeader("Accept", "application/json");

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && typeof onProgress === "function") {
        const pct = Math.min(100, Math.round((evt.loaded / evt.total) * 100));
        onProgress(pct, pct >= 100 ? "analyzing" : "uploading");
      }
    };

    xhr.onload = () => {
      let payload = null;
      try {
        payload = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        payload = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        if (!payload || typeof payload !== "object") {
          resolve({ ok: false, data: null, status: xhr.status, error: "Backend returned invalid JSON." });
          return;
        }
        resolve({ ok: true, data: payload, status: xhr.status, error: null });
        return;
      }
      resolve({
        ok: false,
        data: null,
        status: xhr.status,
        error: extractSafeErrorDetail(payload, xhr.status),
      });
    };

    xhr.onerror = () => {
      resolve({
        ok: false,
        data: null,
        status: null,
        error: "Unable to reach the backend service. Please verify the API service is running.",
      });
    };

    xhr.ontimeout = () => {
      resolve({
        ok: false,
        data: null,
        status: null,
        error: "Certificate upload/analysis timed out. Please try again.",
      });
    };

    xhr.send(formData);
  });
}

/**
 * Request an optional AI suggestion for an unclear, missing, or technical brief field.
 * Advisory only — never auto-confirms requirements.
 */
export async function requestBriefSuggestion(payload, accessToken) {
  return apiRequest("/api/v1/analysis/suggest", {
    method: "POST",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify(payload),
    timeoutMs: 40000,
  });
}

export async function listTechnicalProposals(selectionId, accessToken) {
  return apiRequest(
    `/api/v1/platform/selections/${encodeURIComponent(selectionId)}/technical-proposals`,
    { method: "GET", headers: authHeaders(accessToken), timeoutMs: 12000 }
  );
}

export async function submitTechnicalProposal(selectionId, payload, accessToken) {
  return apiRequest(
    `/api/v1/platform/selections/${encodeURIComponent(selectionId)}/technical-proposals`,
    {
      method: "POST",
      headers: authHeaders(accessToken, true),
      body: JSON.stringify(payload),
      timeoutMs: 15000,
    }
  );
}

export async function reviewTechnicalProposal(selectionId, proposalId, payload, accessToken) {
  return apiRequest(
    `/api/v1/platform/selections/${encodeURIComponent(selectionId)}/technical-proposals/${encodeURIComponent(proposalId)}/review`,
    {
      method: "POST",
      headers: authHeaders(accessToken, true),
      body: JSON.stringify(payload),
      timeoutMs: 15000,
    }
  );
}
