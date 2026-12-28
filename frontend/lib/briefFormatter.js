/**
 * Utilities for exporting an editable BriefReady project brief as clean plain
 * text / Markdown. Unresolved fields always default to "To Be Confirmed" so
 * missing information is never converted into assumptions.
 */

export const TBC = "To Be Confirmed";

function valueOrTbc(value) {
  const trimmed = (value ?? "").trim();
  return trimmed.length > 0 ? trimmed : TBC;
}

function appendBulletSection(lines, heading, items) {
  lines.push(`## ${heading}`);
  if (!items || items.length === 0) {
    lines.push(`- ${TBC}`);
  } else {
    for (const item of items) {
      const text = typeof item === "string" ? item : item.text;
      if (text && text.trim()) {
        lines.push(`- ${text.trim()}`);
      }
    }
  }
  lines.push("");
}

export function formatBriefAsMarkdown({
  projectTitle,
  rawRequest,
  briefDraft,
  isSamplePreview,
  isAiGenerated,
  metadata,
}) {
  const lines = [];

  if (isSamplePreview) {
    lines.push("> NOTE: Includes illustrative sample preview content — NOT live AI output.");
    lines.push("");
  } else if (isAiGenerated && metadata) {
    lines.push(
      `> Generated with BriefReady AI (${metadata.provider} / ${metadata.model}, prompt v${metadata.prompt_version}). Review all details before sharing with a client.`
    );
    lines.push("");
  }

  lines.push(`# ${valueOrTbc(projectTitle || "Project Brief")}`);
  lines.push("");
  lines.push("## Project Overview");
  lines.push(valueOrTbc(briefDraft.overview));
  lines.push("");
  lines.push("## Project Objective");
  lines.push(valueOrTbc(briefDraft.objectives));
  lines.push("");
  lines.push("## Target Audience");
  lines.push(valueOrTbc(briefDraft.targetAudience));
  lines.push("");
  lines.push("## Deadline");
  lines.push(valueOrTbc(briefDraft.deadline));
  lines.push("");
  lines.push("## Budget");
  lines.push(valueOrTbc(briefDraft.budget));
  lines.push("");

  appendBulletSection(lines, "Confirmed Requirements", briefDraft.confirmedRequirements);
  appendBulletSection(lines, "Scope & Functional Requirements", briefDraft.scope);
  appendBulletSection(lines, "Required Pages & Features", briefDraft.features);
  appendBulletSection(lines, "Technical Requirements", briefDraft.technicalRequirements);
  appendBulletSection(lines, "Content Requirements", briefDraft.contentRequirements);
  appendBulletSection(lines, "Acceptance Criteria", briefDraft.acceptanceCriteria);
  appendBulletSection(lines, "Dependencies", briefDraft.dependencies);

  lines.push("## Deliverables");
  if (!briefDraft.deliverables || briefDraft.deliverables.length === 0) {
    lines.push(`- [ ] ${TBC}`);
  } else {
    for (const item of briefDraft.deliverables) {
      const check = item.completed ? "x" : " ";
      const originLabel =
        item.origin === "sample"
          ? " [Sample]"
          : item.origin === "ai"
            ? " [AI-Suggested]"
            : " [User]";
      lines.push(`- [${check}] ${item.text}${originLabel}`);
    }
  }
  lines.push("");

  lines.push("## Constraints");
  lines.push(valueOrTbc(briefDraft.constraints));
  lines.push("");

  lines.push("## Responsibilities");
  lines.push(valueOrTbc(briefDraft.responsibilities));
  lines.push("");

  appendBulletSection(lines, "Pending Clarifications", briefDraft.pendingClarifications);

  if (rawRequest && rawRequest.trim()) {
    lines.push("## Original Client Request (Reference)");
    lines.push(`> ${rawRequest.trim().replace(/\n/g, "\n> ")}`);
  }

  return lines.join("\n").trimEnd() + "\n";
}

function isDefinedText(value) {
  const trimmed = (value ?? "").trim();
  return trimmed.length > 0 && trimmed.toLowerCase() !== TBC.toLowerCase();
}

export function computeBriefCompleteness({ projectTitle, briefDraft = {}, confirmedCount = 0 }) {
  const checks = [
    { key: "title", label: "Project Title", anchor: "#section-01-project", done: isDefinedText(projectTitle) },
    { key: "overview", label: "Project Overview", anchor: "#brief-overview", done: isDefinedText(briefDraft.overview) },
    { key: "objectives", label: "Objectives", anchor: "#brief-objective", done: isDefinedText(briefDraft.objectives) },
    { key: "audience", label: "Target Audience", anchor: "#brief-audience", done: isDefinedText(briefDraft.targetAudience) },
    { key: "deadline", label: "Timeline & Deadline", anchor: "#brief-deadline", done: isDefinedText(briefDraft.deadline) },
    { key: "confirmed", label: "Confirmed Requirements", anchor: "#section-02-analysis", done: confirmedCount > 0 || (briefDraft.confirmedRequirements || []).length > 0 },
    { key: "features", label: "Required Pages / Features", anchor: "#features-heading", done: (briefDraft.features || []).length > 0 },
    { key: "scope", label: "Functional Requirements", anchor: "#scope-heading", done: (briefDraft.scope || []).length > 0 },
    { key: "technical", label: "Technical Requirements", anchor: "#technical-reqs-heading", done: (briefDraft.technicalRequirements || []).length > 0 },
    { key: "deliverables", label: "Deliverables", anchor: "#deliverables-heading", done: (briefDraft.deliverables || []).length > 0 },
    { key: "acceptance", label: "Acceptance Criteria", anchor: "#acceptance-heading", done: (briefDraft.acceptanceCriteria || []).length > 0 },
  ];
  const doneCount = checks.filter((c) => c.done).length;
  const percent = Math.round((doneCount / checks.length) * 100);
  return {
    percent,
    doneCount,
    totalCount: checks.length,
    checks,
    unresolvedFields: checks.filter((c) => !c.done),
  };
}

export function buildBriefSnapshot({ projectTitle, rawRequest, analysisResult, briefDraft = {} }) {
  const confirmed = analysisResult?.confirmed_requirements || [];
  const unclear = analysisResult?.unclear_requirements || [];
  const missing = analysisResult?.missing_requirements || [];
  const textList = (items) =>
    (items || []).map((item) => (typeof item === "string" ? item : item?.text || "")).filter(Boolean);
  return {
    source: analysisResult ? "briefready_ai" : "client_studio",
    project_title: (projectTitle || analysisResult?.project_title || "").trim(),
    project_summary: (briefDraft.overview || analysisResult?.project_summary || "").trim(),
    original_request: (rawRequest || analysisResult?.original_request || "").trim(),
    confirmed_count: confirmed.length,
    unclear_count: unclear.length,
    missing_count: missing.length,
    confirmed_requirements: confirmed,
    unclear_requirements: unclear,
    missing_requirements: missing,
    deliverables: (briefDraft.deliverables || []).map((d) => ({
      title: d.text,
      status: d.completed ? "completed" : "pending",
      origin: d.origin || "user",
    })),
    clarification_questions: analysisResult?.clarification_questions || [],
    project_brief: {
      objective: briefDraft.objectives || TBC,
      target_audience: briefDraft.targetAudience || TBC,
      deadline: briefDraft.deadline || TBC,
      budget: briefDraft.budget || TBC,
      constraints: briefDraft.constraints || TBC,
      responsibilities: briefDraft.responsibilities || TBC,
      scope: textList(briefDraft.scope),
      features: textList(briefDraft.features),
      technical_requirements: textList(briefDraft.technicalRequirements),
      content_requirements: textList(briefDraft.contentRequirements),
      acceptance_criteria: textList(briefDraft.acceptanceCriteria),
      dependencies: textList(briefDraft.dependencies),
    },
    metadata: analysisResult?.metadata || {},
  };
}

export function slugifyFilename(title) {
  const base = (title || "briefready-project-brief")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${base || "briefready-project-brief"}.md`;
}

export async function copyTextToClipboard(text) {
  if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return { ok: true };
    } catch {
      // Fall through to execCommand fallback for non-HTTPS local origins.
    }
  }

  if (typeof document === "undefined") {
    return { ok: false, error: "Clipboard is unavailable in this environment." };
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const succeeded = document.execCommand("copy");
    document.body.removeChild(textarea);
    return succeeded
      ? { ok: true }
      : { ok: false, error: "Browser blocked copying to clipboard." };
  } catch {
    return { ok: false, error: "Browser blocked copying to clipboard." };
  }
}
