/**
 * Frontend client helpers for BriefReady AI — Intelligent Project Co-Pilot.
 * Strictly homepage-only; calls backend /api/v1/copilot/* endpoints with zero
 * frontend API keys, zero fake progress, and zero fabricated fallback responses.
 */

export const COPILOT_STORAGE_KEY = "briefready_copilot_sessions_v1";
export const MAX_COPILOT_INPUT_CHARS = 25000;

export const COPILOT_STAGES = [
  {
    id: "understanding",
    number: "01",
    title: "Understanding your idea",
    description: "Interprets your original content and identifies the main objective.",
  },
  {
    id: "objectives",
    number: "02",
    title: "Identifying your objectives",
    description: "Maps intended outcome, purpose, users, and project scope.",
  },
  {
    id: "requirements",
    number: "03",
    title: "Analysing requirements",
    description: "Separates confirmed, inferred, and unclear requirements.",
  },
  {
    id: "missing_detection",
    number: "04",
    title: "Detecting missing information",
    description: "Flags omissions, conflicts, and focused clarification questions.",
  },
  {
    id: "recommendations",
    number: "05",
    title: "Developing recommendations",
    description: "Prepares tailored improvements kept separate from confirmed scope.",
  },
  {
    id: "project_plan",
    number: "06",
    title: "Building your project plan",
    description: "Assembles phases, tasks, dependencies, and completion criteria.",
  },
  {
    id: "execution_prep",
    number: "07",
    title: "Preparing execution",
    description: "Determines next actions and supported deliverable generators.",
  },
];

export const COPILOT_STATUS_LABELS = {
  IDLE: "Ready",
  ANALYSING: "Analysing",
  AWAITING_CLARIFICATION: "Awaiting clarification",
  AWAITING_APPROVAL: "Awaiting approval",
  READY_FOR_EXECUTION: "Ready for execution",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  REQUIRES_ATTENTION: "Requires attention",
};

function getBaseUrl() {
  return (process.env.NEXT_PUBLIC_API_BASE_URL || "").trim().replace(/\/+$/, "");
}

export function createInitialStages() {
  return COPILOT_STAGES.map((stage) => ({
    ...stage,
    status: "pending", // pending | in_progress | completed | error
    message: "",
  }));
}

export function computeCoPilotProgressCounts(session) {
  if (!session) {
    return {
      planningStagesDone: 0,
      planningStagesTotal: COPILOT_STAGES.length,
      pendingClarifications: 0,
      acceptedRecommendations: 0,
      generatedDeliverables: 0,
      remainingTasks: 0,
      unresolvedConflicts: 0,
    };
  }
  const completedStages = Array.isArray(session.completed_stages) ? session.completed_stages.length : 0;
  const pendingClarifications = (session.clarifications || []).filter((q) => q.status === "PENDING").length;
  const acceptedRecommendations = (session.recommendations || []).filter(
    (r) => r.status === "ACCEPTED" || r.status === "MODIFIED"
  ).length;
  const generatedDeliverables = (session.deliverables || []).length;
  const remainingTasks = (session.execution_tasks || []).filter(
    (t) => t.supported && t.status !== "COMPLETED"
  ).length;
  const unresolvedConflicts = (session.conflicts || []).filter((c) => !c.resolved).length;
  return {
    planningStagesDone: completedStages,
    planningStagesTotal: COPILOT_STAGES.length,
    pendingClarifications,
    acceptedRecommendations,
    generatedDeliverables,
    remainingTasks,
    unresolvedConflicts,
  };
}

/**
 * Parse complete SSE event blocks from a rolling text buffer.
 * Returns { events: [{ event, data }], remainder }.
 */
export function parseSseBuffer(buffer) {
  const normalized = String(buffer || "").replace(/\r\n/g, "\n");
  const parts = normalized.split("\n\n");
  const remainder = parts.pop() || "";
  const events = [];

  for (const block of parts) {
    const lines = block.split("\n");
    let event = "message";
    const dataLines = [];
    for (const line of lines) {
      if (line.startsWith("event:")) {
        event = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) continue;
    try {
      events.push({ event, data: JSON.parse(dataLines.join("\n")) });
    } catch {
      // Ignore malformed trailing fragments.
    }
  }
  return { events, remainder };
}

async function parseErrorDetail(response, fallback) {
  try {
    const data = await response.json();
    if (typeof data?.detail === "string" && data.detail.trim()) return data.detail.trim();
  } catch {
    // Ignore non-JSON error body.
  }
  return fallback;
}

export async function streamCoPilotAnalysis({ rawInput, sessionId, onStage, signal }) {
  const baseUrl = getBaseUrl();
  if (!baseUrl) {
    return { ok: false, status: null, error: "Backend API URL is not configured." };
  }
  const clean = String(rawInput || "").trim();
  if (clean.length < 5) {
    return { ok: false, status: 400, error: "Please describe your project idea with at least 5 characters." };
  }

  let response;
  try {
    response = await fetch(`${baseUrl}/api/v1/copilot/analyze/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({ raw_input: clean, session_id: sessionId || null }),
      signal,
    });
  } catch (err) {
    if (err?.name === "AbortError") {
      return { ok: false, aborted: true, status: null, error: "Analysis cancelled." };
    }
    return {
      ok: false,
      status: null,
      error: "Unable to reach BriefReady AI right now. Please check your connection and retry.",
    };
  }

  if (!response.ok) {
    const detail = await parseErrorDetail(
      response,
      response.status === 429
        ? "Too many requests right now. Please wait briefly and retry."
        : `BriefReady AI returned HTTP ${response.status}.`
    );
    return { ok: false, status: response.status, error: detail };
  }

  if (!response.body || typeof response.body.getReader !== "function") {
    return { ok: false, status: response.status, error: "Streaming is unavailable in this browser." };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalSession = null;
  let streamError = null;
  let failedStage = null;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parsed = parseSseBuffer(buffer);
      buffer = parsed.remainder;

      for (const item of parsed.events) {
        if (item.event === "stage" && typeof onStage === "function") {
          onStage(item.data);
        } else if (item.event === "complete" && item.data?.session_state) {
          finalSession = item.data.session_state;
        } else if (item.event === "error") {
          failedStage = item.data?.stage_id || null;
          streamError = item.data?.message || "BriefReady AI encountered an error during analysis.";
        }
      }
    }
    if (buffer.trim()) {
      const flushed = parseSseBuffer(`${buffer}\n\n`);
      for (const item of flushed.events) {
        if (item.event === "stage" && typeof onStage === "function") onStage(item.data);
        else if (item.event === "complete" && item.data?.session_state) finalSession = item.data.session_state;
        else if (item.event === "error") {
          failedStage = item.data?.stage_id || null;
          streamError = item.data?.message || "Analysis failed.";
        }
      }
    }
  } catch (err) {
    if (err?.name === "AbortError") {
      return { ok: false, aborted: true, status: null, error: "Analysis cancelled." };
    }
    return {
      ok: false,
      status: null,
      failedStage,
      error: "Connection interrupted while analysing your idea. Please retry.",
    };
  }

  if (streamError) {
    return { ok: false, status: null, failedStage, error: streamError };
  }
  if (!finalSession) {
    return {
      ok: false,
      status: null,
      error: "Analysis stream ended before completing. Please retry.",
    };
  }
  return { ok: true, status: 200, sessionState: finalSession };
}

async function postCoPilotJson(path, body, signal, timeoutMs = 65000) {
  const baseUrl = getBaseUrl();
  if (!baseUrl) {
    return { ok: false, status: null, error: "Backend API URL is not configured." };
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const forwardAbort = () => controller.abort();
  if (signal) signal.addEventListener("abort", forwardAbort, { once: true });

  try {
    const resp = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!resp.ok) {
      const detail = await parseErrorDetail(resp, `Request failed (HTTP ${resp.status}).`);
      return { ok: false, status: resp.status, error: detail };
    }
    const data = await resp.json();
    return { ok: true, status: resp.status, data };
  } catch (err) {
    if (err?.name === "AbortError") {
      return { ok: false, status: null, error: "Request timed out or was cancelled. Please retry." };
    }
    return { ok: false, status: null, error: "Network error contacting BriefReady AI. Please retry." };
  } finally {
    window.clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", forwardAbort);
  }
}

export const converseCoPilot = (payload, signal) =>
  postCoPilotJson("/api/v1/copilot/converse", payload, signal, 65000);

export const explainCoPilotRecommendation = (payload, signal) =>
  postCoPilotJson("/api/v1/copilot/explain", payload, signal, 45000);

export const executeCoPilotDeliverable = (payload, signal) =>
  postCoPilotJson("/api/v1/copilot/execute", payload, signal, 75000);

export const assistCoPilot = (payload, signal) =>
  postCoPilotJson("/api/v1/copilot/assist", payload, signal, 65000);

export const ASSIST_MODE_LABELS = {
  brief_scoping: "Project Brief",
  general_qa: "General Q&A",
  draft_communication: "Email / Proposal Draft",
  code_debug: "Code & Debug",
  cost_timeline: "Cost & Timeline",
  summarize_rewrite: "Summary / Rewrite",
  platform_help: "Platform Guide",
};

export const COPILOT_QUICK_TASKS = [
  {
    id: "draft_communication",
    label: "Draft Email / Proposal",
    prompt: "Draft a clear, polite message to my client summarizing the project scope and asking for confirmation on the next step.",
  },
  {
    id: "code_debug",
    label: "Code & Debug",
    prompt: "Help me design or debug: ",
  },
  {
    id: "cost_timeline",
    label: "Cost & Timeline",
    prompt: "Give me a rough planning range for effort, timeline phases, and key risks for: ",
  },
  {
    id: "summarize_rewrite",
    label: "Summarize / Rewrite",
    prompt: "Summarize these notes and extract clear action items:\n",
  },
  {
    id: "platform_help",
    label: "Platform Guide",
    prompt: "How do I use BriefReady to publish a brief, accept a project, share files, and schedule meetings?",
  },
  {
    id: "general_qa",
    label: "Ask Anything",
    prompt: "",
  },
];

export function exportCoPilotPlanMarkdown(session) {
  if (!session?.plan) return "";
  const p = session.plan;
  const s = session.summary || {};
  const lines = [
    `# ${p.project_title || s.project_title || "BriefReady AI Project Plan"}`,
    "",
    `> Category: ${s.project_category || "Software Project"} · Plan v${p.version || 1} · Status: ${COPILOT_STATUS_LABELS[session.status] || session.status}`,
    "",
    "## Overview",
    p.overview || s.main_objective || "To Be Confirmed",
    "",
    "## Problem Statement",
    p.problem_statement || s.problem_being_solved || "To Be Confirmed",
    "",
    "## Main Objectives",
    ...(p.main_objectives?.length ? p.main_objectives.map((x) => `- ${x}`) : ["- To Be Confirmed"]),
    "",
    "## Target Users",
    ...(p.target_users?.length ? p.target_users.map((x) => `- ${x}`) : ["- To Be Confirmed"]),
    "",
    "## Confirmed Requirements",
    ...(p.confirmed_requirements?.length ? p.confirmed_requirements.map((x) => `- ${x}`) : ["- None explicitly stated yet"]),
    "",
    "## Core Features",
    ...(p.core_features?.length ? p.core_features.map((x) => `- ${x}`) : ["- To Be Confirmed"]),
    "",
    "## Accepted AI Recommendations",
    ...(p.accepted_recommendations?.length ? p.accepted_recommendations.map((x) => `- ${x}`) : ["- None accepted yet"]),
    "",
    "## Technical Architecture",
    p.technical_architecture || "To Be Confirmed",
    "",
    "## Recommended Technologies",
    ...(p.recommended_technologies?.length ? p.recommended_technologies.map((x) => `- ${x}`) : ["- To Be Confirmed"]),
    "",
    "## Development Phases",
  ];
  for (const ph of p.phases || []) {
    lines.push(`### Phase ${ph.phase_number}: ${ph.title}`);
    if (ph.goal) lines.push(ph.goal);
    for (const t of ph.tasks || []) {
      lines.push(`- **[${t.priority}] ${t.title}** — ${t.description || ""}`);
    }
    if (ph.deliverables?.length) {
      lines.push(`- Deliverables: ${ph.deliverables.join(", ")}`);
    }
    lines.push("");
  }
  const addList = (title, arr) => {
    lines.push(`## ${title}`);
    lines.push(...(arr?.length ? arr.map((x) => `- ${x}`) : ["- None listed"]));
    lines.push("");
  };
  addList("Dependencies", p.dependencies);
  addList("Potential Challenges", p.potential_challenges);
  addList("Security Considerations", p.security_considerations);
  addList("Testing Requirements", p.testing_requirements);
  addList("Expected Deliverables", p.expected_deliverables);
  addList("Completion Criteria", p.completion_criteria);
  addList("Change Log", p.change_log);
  return `${lines.join("\n").trim()}\n`;
}

/**
 * Resolve a user's numbered entry (e.g. "1", "2", "1, 3", "1 and 3"), "skip",
 * or free-text answer against the active clarification question's options.
 */
export function parseNumberedOptionInput(rawInput, suggestedAnswers = []) {
  const trimmed = String(rawInput || "").trim();
  if (!trimmed) return { kind: "empty", answer: "" };
  if (/^skip$/i.test(trimmed)) return { kind: "skip", answer: "" };

  const count = Array.isArray(suggestedAnswers) ? suggestedAnswers.length : 0;
  if (count > 0 && /^\d+(?:\s*(?:,|and|\s)\s*\d+)*$/i.test(trimmed)) {
    const nums = trimmed
      .split(/\s*(?:,|and|\s)\s*/i)
      .filter(Boolean)
      .map((n) => Number.parseInt(n, 10));

    // Selecting the "Other (write your answer)" index focuses custom text entry.
    if (nums.length === 1 && nums[0] === count + 1) {
      return { kind: "other", indices: [count + 1], answer: "" };
    }

    const validUnique = [...new Set(nums)].filter((n) => Number.isInteger(n) && n >= 1 && n <= count);
    if (validUnique.length === nums.length && validUnique.length > 0) {
      const selected = validUnique.map((n) => suggestedAnswers[n - 1]);
      return {
        kind: "options",
        indices: validUnique,
        answer: selected.join("; "),
      };
    }
  }

  return { kind: "custom", answer: trimmed };
}

export function loadStoredCoPilotSessions() {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(COPILOT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoredCoPilotSessions(sessions) {
  if (typeof window === "undefined") return;
  try {
    const trimmed = (sessions || []).slice(0, 6);
    if (trimmed.length === 0) {
      window.sessionStorage.removeItem(COPILOT_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(COPILOT_STORAGE_KEY, JSON.stringify(trimmed));
    }
  } catch {
    // Ignore storage quota errors safely.
  }
}
