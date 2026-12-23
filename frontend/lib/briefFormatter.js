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

  appendBulletSection(lines, "Confirmed Requirements", briefDraft.confirmedRequirements);
  appendBulletSection(lines, "Scope", briefDraft.scope);
  appendBulletSection(lines, "Features", briefDraft.features);
  appendBulletSection(lines, "Content Requirements", briefDraft.contentRequirements);
  appendBulletSection(lines, "Acceptance Criteria", briefDraft.acceptanceCriteria);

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
