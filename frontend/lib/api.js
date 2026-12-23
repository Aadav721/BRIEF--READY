/**
 * Centralized API communication layer for BriefReady.
 *
 * Reads the backend base URL from `NEXT_PUBLIC_API_BASE_URL` so deployment
 * URLs are never hardcoded in application code.
 */

const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_ANALYSIS_TIMEOUT_MS = 55000;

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
      error: "Unable to reach the backend service. Ensure the FastAPI server is running.",
    };
  } finally {
    clearTimeout(timeoutId);
    if (fetchOptions.signal) {
      fetchOptions.signal.removeEventListener("abort", onExternalAbort);
    }
  }
}

/**
 * Call the FastAPI `/health` endpoint and validate its exact contract.
 *
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<{ connected: boolean, service: string | null, error: string | null, checkedAt: string }>}
 */
export async function checkBackendHealth(options = {}) {
  const checkedAt = new Date().toISOString();
  const result = await apiRequest("/health", {
    method: "GET",
    signal: options.signal,
  });

  if (!result.ok) {
    return {
      connected: false,
      service: null,
      error: result.error,
      checkedAt,
    };
  }

  const payload = result.data;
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
    };
  }

  return {
    connected: true,
    service: payload.service,
    error: null,
    checkedAt,
  };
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
 * @param {{ originalRequest: string, projectTitle?: string, contextNotes?: string, signal?: AbortSignal }} params
 * @returns {Promise<{ ok: boolean, analysis: any | null, status: number | null, error: string | null }>}
 */
export async function analyzeProjectRequest({
  originalRequest,
  projectTitle,
  contextNotes,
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

  const result = await apiRequest("/api/v1/analysis", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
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
