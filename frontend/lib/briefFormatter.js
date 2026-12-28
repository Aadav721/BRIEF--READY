/**
 * Utilities for exporting an editable BriefReady project brief as clean plain
 * text / Markdown. Unresolved fields stay empty in inputs (never pre-filled
 * with literal "To Be Confirmed"), and export cleanly as "To Be Confirmed".
 */

export const TBC = "To Be Confirmed";

export function normalizeEditableValue(value) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed || trimmed.toLowerCase() === TBC.toLowerCase()) {
    return "";
  }
  return value;
}

function valueOrTbc(value) {
  const cleaned = normalizeEditableValue(value).trim();
  return cleaned.length > 0 ? cleaned : TBC;
}

function appendBulletSection(lines, heading, items) {
  lines.push(`## ${heading}`);
  if (!items || items.length === 0) {
    lines.push(`- ${TBC}`);
  } else {
    for (const item of items) {
      const text = typeof item === "string" ? item : item?.text;
      if (text && text.trim()) {
        lines.push(`- ${text.trim()}`);
      }
    }
  }
  lines.push("");
}

function textList(items) {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => (typeof item === "string" ? item : item?.text || ""))
    .map((s) => s.trim())
    .filter(Boolean);
}

export function formatBriefAsMarkdown({
  projectTitle,
  rawRequest,
  briefDraft = {},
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
      `> Generated with BriefReady AI (${metadata.provider} / ${metadata.model}, prompt v${metadata.prompt_version}). Review all details before publishing.`
    );
    lines.push("");
  }

  lines.push(`# ${valueOrTbc(projectTitle || "Project Brief")}`);
  lines.push("");
  lines.push("## Project Overview");
  lines.push(valueOrTbc(briefDraft.overview));
  lines.push("");
  lines.push("## Project Objectives");
  lines.push(valueOrTbc(briefDraft.objectives));
  lines.push("");
  lines.push("## Target Audience");
  lines.push(valueOrTbc(briefDraft.targetAudience));
  lines.push("");
  appendBulletSection(lines, "Project Scope", briefDraft.scope);
  appendBulletSection(lines, "Required Pages & Features", briefDraft.features);
  appendBulletSection(lines, "Functional Requirements", briefDraft.functionalRequirements);
  appendBulletSection(lines, "Content Requirements", briefDraft.contentRequirements);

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

  lines.push("## Budget");
  lines.push(valueOrTbc(briefDraft.budget));
  lines.push("");
  lines.push("## Timeline & Deadline");
  lines.push(valueOrTbc(briefDraft.deadline));
  lines.push("");

  appendBulletSection(lines, "Dependencies", briefDraft.dependencies);
  appendBulletSection(lines, "Technical Requirements", briefDraft.technicalRequirements);
  appendBulletSection(lines, "Technical Constraints", briefDraft.technicalConstraints);

  lines.push("## Implementation Approach");
  lines.push(valueOrTbc(briefDraft.implementationApproach));
  lines.push("");

  appendBulletSection(lines, "Acceptance Criteria", briefDraft.acceptanceCriteria);
  appendBulletSection(lines, "Testing Requirements", briefDraft.testingRequirements);
  appendBulletSection(lines, "Integration Requirements", briefDraft.integrationRequirements);
  appendBulletSection(lines, "Special Requirements", briefDraft.specialRequirements);

  if (briefDraft.responsibilities && normalizeEditableValue(briefDraft.responsibilities).trim()) {
    lines.push("## Responsibilities");
    lines.push(briefDraft.responsibilities.trim());
    lines.push("");
  }

  appendBulletSection(lines, "Pending Clarifications", briefDraft.pendingClarifications);

  if (rawRequest && rawRequest.trim()) {
    lines.push("## Original Client Request (Reference)");
    lines.push(`> ${rawRequest.trim().replace(/\n/g, "\n> ")}`);
  }

  return lines.join("\n").trimEnd() + "\n";
}

function isDefinedText(value) {
  return normalizeEditableValue(value).trim().length > 0;
}

/**
 * Overall completeness weights:
 * - Core Client-owned essentials = 90% of overall score (8 fields).
 * - Optional technical & implementation details = 10% of overall score (9 fields).
 * Optional technical fields NEVER block draft saving, approval, or publishing.
 */
export function computeBriefCompleteness({ projectTitle, briefDraft = {}, confirmedCount = 0 }) {
  const checks = [
    { key: "title", label: "Project Title", anchor: "#section-01-project", done: isDefinedText(projectTitle) },
    { key: "overview", label: "Project Overview", anchor: "#brief-overview", done: isDefinedText(briefDraft.overview) },
    { key: "objectives", label: "Project Objectives", anchor: "#brief-objective", done: isDefinedText(briefDraft.objectives) },
    { key: "audience", label: "Target Audience", anchor: "#brief-audience", done: isDefinedText(briefDraft.targetAudience) },
    { key: "confirmed", label: "Confirmed Details", anchor: "#section-02-review", done: confirmedCount > 0 || (briefDraft.confirmedRequirements || []).length > 0 },
    { key: "scope", label: "Project Scope", anchor: "#scope-heading", done: (briefDraft.scope || []).length > 0 },
    { key: "features", label: "Required Pages / Features", anchor: "#features-heading", done: (briefDraft.features || []).length > 0 },
    { key: "deliverables", label: "Deliverables", anchor: "#deliverables-heading", done: (briefDraft.deliverables || []).length > 0 },
  ];
  const optionalChecks = [
    { key: "functionalRequirements", label: "Functional Requirements", done: (briefDraft.functionalRequirements || []).length > 0 },
    { key: "dependencies", label: "Dependencies", done: (briefDraft.dependencies || []).length > 0 },
    { key: "technicalRequirements", label: "Technical Requirements", done: (briefDraft.technicalRequirements || []).length > 0 },
    { key: "technicalConstraints", label: "Technical Constraints", done: (briefDraft.technicalConstraints || []).length > 0 },
    { key: "implementationApproach", label: "Implementation Approach", done: isDefinedText(briefDraft.implementationApproach) },
    { key: "acceptanceCriteria", label: "Acceptance Criteria", done: (briefDraft.acceptanceCriteria || []).length > 0 },
    { key: "testingRequirements", label: "Testing Requirements", done: (briefDraft.testingRequirements || []).length > 0 },
    { key: "integrationRequirements", label: "Integration Requirements", done: (briefDraft.integrationRequirements || []).length > 0 },
    { key: "specialRequirements", label: "Special Requirements", done: (briefDraft.specialRequirements || []).length > 0 },
  ];
  const doneCount = checks.filter((c) => c.done).length;
  const optionalDoneCount = optionalChecks.filter((c) => c.done).length;
  const coreWeight = (doneCount / checks.length) * 90;
  const optionalWeight = (optionalDoneCount / optionalChecks.length) * 10;
  const corePercent = Math.round(coreWeight);
  const optionalPercent = Math.round(optionalWeight);
  const percent = Math.min(100, Math.round(coreWeight + optionalWeight));
  return {
    percent,
    corePercent,
    optionalPercent,
    doneCount,
    totalCount: checks.length,
    optionalDoneCount,
    optionalTotalCount: optionalChecks.length,
    optionalChecks,
    checks,
    unresolvedFields: checks.filter((c) => !c.done),
  };
}

export function buildBriefSnapshot({
  projectTitle,
  rawRequest,
  analysisResult,
  briefDraft = {},
  reviewItems = null,
}) {
  const confirmedFromReview = reviewItems?.confirmed?.length
    ? reviewItems.confirmed.map((i) => ({
        requirement: i.editableValue || i.requirement,
        source_excerpt: i.originalWording || "",
        status: i.status || "CLIENT APPROVED",
      }))
    : analysisResult?.confirmed_requirements || [];

  const unclearFromReview = reviewItems?.unclear?.length
    ? reviewItems.unclear.map((i) => ({
        requirement: i.requirement,
        source_excerpt: i.originalWording || "",
        issue: i.issue || "",
        client_response: i.editableValue || "",
        status: i.status || "UNRESOLVED",
      }))
    : analysisResult?.unclear_requirements || [];

  const missingFromReview = reviewItems?.missing?.length
    ? reviewItems.missing.map((i) => ({
        requirement: i.requirement,
        reason: i.reason || "",
        client_response: i.editableValue || "",
        status: i.status || "UNRESOLVED",
      }))
    : analysisResult?.missing_requirements || [];

  const acceptedAiSuggestions = [
    ...(reviewItems?.unclear || []),
    ...(reviewItems?.missing || []),
  ]
    .filter((i) => i.acceptedAiSuggestion && i.editableValue)
    .map((i) => ({
      requirement: i.requirement,
      value: i.editableValue,
      status: i.status,
    }));

  return {
    source: analysisResult ? "briefready_ai" : "client_studio",
    project_title: (projectTitle || analysisResult?.project_title || "").trim(),
    project_summary: (briefDraft.overview || analysisResult?.project_summary || "").trim(),
    original_request: (rawRequest || analysisResult?.original_request || "").trim(),
    confirmed_count: confirmedFromReview.length,
    unclear_count: unclearFromReview.length,
    missing_count: missingFromReview.length,
    confirmed_requirements: confirmedFromReview,
    unclear_requirements: unclearFromReview,
    missing_requirements: missingFromReview,
    accepted_ai_suggestions: acceptedAiSuggestions,
    deliverables: (briefDraft.deliverables || []).map((d) => ({
      title: d.text,
      status: d.completed ? "completed" : "pending",
      origin: d.origin || "user",
    })),
    clarification_questions: analysisResult?.clarification_questions || [],
    project_brief: {
      overview: normalizeEditableValue(briefDraft.overview).trim(),
      objective: normalizeEditableValue(briefDraft.objectives).trim() || TBC,
      target_audience: normalizeEditableValue(briefDraft.targetAudience).trim() || TBC,
      scope: textList(briefDraft.scope),
      features: textList(briefDraft.features),
      functional_requirements: textList(briefDraft.functionalRequirements),
      content_requirements: textList(briefDraft.contentRequirements),
      budget: normalizeEditableValue(briefDraft.budget).trim() || TBC,
      deadline: normalizeEditableValue(briefDraft.deadline).trim() || TBC,
      dependencies: textList(briefDraft.dependencies),
      technical_requirements: textList(briefDraft.technicalRequirements),
      technical_constraints: textList(briefDraft.technicalConstraints),
      implementation_approach: normalizeEditableValue(briefDraft.implementationApproach).trim(),
      acceptance_criteria: textList(briefDraft.acceptanceCriteria),
      testing_requirements: textList(briefDraft.testingRequirements),
      integration_requirements: textList(briefDraft.integrationRequirements),
      special_requirements: textList(briefDraft.specialRequirements),
      constraints: normalizeEditableValue(briefDraft.constraints).trim() || TBC,
      responsibilities: normalizeEditableValue(briefDraft.responsibilities).trim() || TBC,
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
