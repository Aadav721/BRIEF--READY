"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  FileText,
  PlusCircle,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import DeliverablesChecklist from "@/components/brief/DeliverablesChecklist";
import CopyButton from "@/components/common/CopyButton";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import {
  FloatingGlassCube,
  OrbitalProgressRing,
} from "@/components/workspace/MotionPrimitives";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { formatBriefAsMarkdown, slugifyFilename, TBC } from "@/lib/briefFormatter";

function EditableListSection({
  id,
  title,
  subtitle,
  placeholder,
  emptyText,
  items = [],
  onAdd,
  onRemove,
  accentTone = "neutral",
}) {
  const [draft, setDraft] = useState("");

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!draft.trim()) return;
    onAdd(draft.trim());
    setDraft("");
  };

  return (
    <section className="card" aria-labelledby={id}>
      <div className="card-header">
        <div>
          <div className="req-section__title-row">
            <h2 id={id} className="card-title">
              {title}
            </h2>
            <StatusBadge
              label={items.length === 0 ? TBC : `${items.length}`}
              variant={items.length === 0 ? "neutral" : accentTone}
              className="status-badge--compact"
            />
          </div>
          <p className="card-subtitle">{subtitle}</p>
        </div>
      </div>

      <form className="inline-add-form" onSubmit={handleSubmit}>
        <input
          type="text"
          className="text-input"
          placeholder={placeholder}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label={`Add item to ${title}`}
        />
        <button type="submit" className="btn btn--secondary">
          <PlusCircle size={16} />
          <span>Add</span>
        </button>
      </form>

      {items.length === 0 ? (
        <p className="tbc-line">{emptyText}</p>
      ) : (
        <ul className="brief-item-list">
          {items.map((item) => {
            const originClass =
              item.origin === "sample"
                ? "origin-tag--sample"
                : item.origin === "ai"
                  ? "origin-tag--ai"
                  : "origin-tag--user";
            const originLabel =
              item.origin === "sample"
                ? "Sample Preview"
                : item.origin === "ai"
                  ? "AI-suggested"
                  : "User-created";

            return (
              <li key={item.id} className="brief-item-row">
                <div className="brief-item-row__text">
                  <span>{item.text}</span>
                  <span className={`origin-tag ${originClass}`}>{originLabel}</span>
                </div>
                <button
                  type="button"
                  className="icon-btn icon-btn--danger"
                  onClick={() => onRemove(item.id)}
                  aria-label={`Remove ${item.text}`}
                >
                  <Trash2 size={15} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function BriefEditor() {
  const {
    projectTitle,
    rawRequest,
    hasSessionDraft,
    analysisResult,
    briefDraft,
    updateProjectTitle,
    updateBriefField,
    addBriefListItem,
    removeBriefListItem,
    addDeliverable,
    toggleDeliverable,
    editDeliverable,
    removeDeliverable,
    loadSampleBriefStructure,
    resetBriefDraft,
  } = useWorkspace();

  const [toast, setToast] = useState(null);

  const showToast = useCallback((result) => {
    setToast({
      type: result.ok ? "success" : "error",
      message: result.message,
    });
    window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Real brief completeness calculation (populated fields vs To Be Confirmed)
  const completenessPct = useMemo(() => {
    const checks = [
      Boolean((projectTitle || "").trim()),
      Boolean((briefDraft.overview || "").trim()),
      Boolean((briefDraft.objectives || "").trim() && briefDraft.objectives !== TBC),
      Boolean((briefDraft.deadline || "").trim() && briefDraft.deadline !== TBC),
      (briefDraft.confirmedRequirements || []).length > 0,
      (briefDraft.scope || []).length > 0,
      (briefDraft.features || []).length > 0,
      (briefDraft.deliverables || []).length > 0,
    ];
    return Math.round((checks.filter(Boolean).length / checks.length) * 100);
  }, [projectTitle, briefDraft]);

  const markdownBrief = useMemo(
    () =>
      formatBriefAsMarkdown({
        projectTitle,
        rawRequest,
        briefDraft,
        isSamplePreview: briefDraft.isSampleLoaded,
        isAiGenerated: briefDraft.isAiGenerated,
        metadata: analysisResult?.metadata,
      }),
    [projectTitle, rawRequest, briefDraft, analysisResult]
  );

  const handleDownloadMarkdown = () => {
    try {
      const blob = new Blob([markdownBrief], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = slugifyFilename(projectTitle);
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      showToast({ ok: true, message: "Downloaded project brief as Markdown." });
    } catch {
      showToast({ ok: false, message: "Unable to export Markdown file in this browser." });
    }
  };

  return (
    <div className="brief-stack">
      <section className="wsc-hero wsc-hero--compact" aria-label="Brief studio header">
        <div style={{ display: "flex", alignItems: "center", gap: "1.35rem", flexWrap: "wrap" }}>
          <OrbitalProgressRing percent={completenessPct} size={88} stroke={7} sublabel="DEFINED" />
          <div>
            <span className="wsc-eyebrow">
              <span className="wsc-eyebrow__dot" aria-hidden="true" />
              Structured Brief Architect
            </span>
            <h2 className="wsc-hero__title" style={{ fontSize: "clamp(1.4rem, 2.5vw, 1.95rem)" }}>
              Lock real scope. Leave gaps <em>explicit.</em>
            </h2>
            <p className="wsc-hero__copy">
              Completeness tracks how many core brief sections are filled with real values instead
              of &ldquo;{TBC}.&rdquo;
            </p>
          </div>
        </div>
        <div style={{ paddingRight: "1rem" }}>
          <FloatingGlassCube size={54} />
        </div>
      </section>

      <section className="mode-banner" aria-label="Brief editor actions">
        <div className="mode-banner__info">
          <div className="mode-banner__title-row">
            {briefDraft.isSampleLoaded ? (
              <StatusBadge label="Sample Structure Loaded — Not Live AI Output" variant="accent" />
            ) : briefDraft.isAiGenerated ? (
              <StatusBadge label="AI-Generated Draft — Review Required" variant="confirmed" />
            ) : (
              <StatusBadge label="Browser Session Draft — Click Save to Client Project to Persist" variant="unclear" />
            )}
          </div>
          <p className="mode-banner__text">
            Unresolved fields stay labelled <strong>&ldquo;{TBC}&rdquo;</strong>. Missing
            information is never converted into facts automatically.
          </p>
        </div>

        <div className="brief-toolbar-actions">
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => {
              if (
                (briefDraft.isAiGenerated || hasSessionDraft) &&
                !window.confirm("Replace your current draft with the illustrative sample structure?")
              ) {
                return;
              }
              loadSampleBriefStructure();
              showToast({ ok: true, message: "Loaded illustrative sample brief structure." });
            }}
          >
            <Sparkles size={14} />
            <span>Load Sample Structure</span>
          </button>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={handleDownloadMarkdown}
          >
            <FileText size={14} />
            <span>Export .md</span>
          </button>
          <Link href="/client/projects?importBrief=1" className="btn btn--secondary btn--sm">
            <PlusCircle size={14} />
            <span>Save to Client Project</span>
          </Link>
          <button
            type="button"
            className="btn btn--ghost btn--sm brief-reset-btn"
            title="Clear current brief draft back to To Be Confirmed defaults"
            onClick={() => {
              if (!window.confirm("Reset this brief draft back to empty To Be Confirmed defaults?")) {
                return;
              }
              resetBriefDraft();
              showToast({ ok: true, message: "Brief draft reset to To Be Confirmed defaults." });
            }}
          >
            <RefreshCw size={14} />
            <span>Reset</span>
          </button>
          <CopyButton
            text={markdownBrief}
            label="Copy Brief"
            copiedLabel="Brief Copied"
            variant="primary"
            onResult={showToast}
          />
        </div>
      </section>

      {hasSessionDraft && (
        <details className="card original-request-details">
          <summary>Original Client Request (click to expand)</summary>
          <blockquote className="original-request-quote">{rawRequest}</blockquote>
          <Link href="/create" className="inline-link">
            Edit original request
          </Link>
        </details>
      )}

      <section className="card" aria-labelledby="brief-core-heading">
        <div className="card-header">
          <div>
            <h2 id="brief-core-heading" className="card-title">
              Core Brief Details
            </h2>
            <p className="card-subtitle">
              Edit overview, objective, target audience, deadline, constraints, and responsibilities directly.
            </p>
          </div>
        </div>

        <div className="brief-form-grid">
          <div className="form-group brief-span-full">
            <label htmlFor="brief-title" className="form-label">
              Project Title
            </label>
            <input
              id="brief-title"
              type="text"
              className="text-input"
              placeholder={TBC}
              value={projectTitle}
              onChange={(e) => updateProjectTitle(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="brief-overview" className="form-label">
              Project Overview
            </label>
            <textarea
              id="brief-overview"
              className="text-area"
              rows={4}
              placeholder={TBC}
              value={briefDraft.overview}
              onChange={(e) => updateBriefField("overview", e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="brief-objective" className="form-label">
              Project Objective
            </label>
            <textarea
              id="brief-objective"
              className="text-area"
              rows={4}
              placeholder={TBC}
              value={briefDraft.objectives}
              onChange={(e) => updateBriefField("objectives", e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="brief-audience" className="form-label">
              Target Audience
            </label>
            <input
              id="brief-audience"
              type="text"
              className="text-input"
              placeholder={TBC}
              value={briefDraft.targetAudience ?? TBC}
              onChange={(e) => updateBriefField("targetAudience", e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="brief-deadline" className="form-label">
              Deadline
            </label>
            <input
              id="brief-deadline"
              type="text"
              className="text-input"
              placeholder={TBC}
              value={briefDraft.deadline ?? TBC}
              onChange={(e) => updateBriefField("deadline", e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="brief-constraints" className="form-label">
              Constraints
            </label>
            <textarea
              id="brief-constraints"
              className="text-area"
              rows={3}
              placeholder={TBC}
              value={briefDraft.constraints}
              onChange={(e) => updateBriefField("constraints", e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="brief-responsibilities" className="form-label">
              Responsibilities
            </label>
            <textarea
              id="brief-responsibilities"
              className="text-area"
              rows={3}
              placeholder={TBC}
              value={briefDraft.responsibilities}
              onChange={(e) => updateBriefField("responsibilities", e.target.value)}
            />
          </div>
        </div>
      </section>

      <EditableListSection
        id="confirmed-reqs-heading"
        title="Confirmed Requirements"
        subtitle="Only requirements explicitly stated by the client with verified excerpts."
        placeholder="e.g., User login required (client quote: 'with login')"
        emptyText={`${TBC} — no confirmed requirements added yet.`}
        items={briefDraft.confirmedRequirements}
        onAdd={(text) => addBriefListItem("confirmedRequirements", text)}
        onRemove={(id) => removeBriefListItem("confirmedRequirements", id)}
        accentTone="confirmed"
      />

      <EditableListSection
        id="scope-heading"
        title="Scope"
        subtitle="Explicitly agreed areas included in the project."
        placeholder="Add a scope item..."
        emptyText={`${TBC} — no scope items listed yet.`}
        items={briefDraft.scope}
        onAdd={(text) => addBriefListItem("scope", text)}
        onRemove={(id) => removeBriefListItem("scope", id)}
        accentTone="accent"
      />

      <EditableListSection
        id="features-heading"
        title="Features"
        subtitle="Specific functional capabilities included in the build."
        placeholder="Add a feature..."
        emptyText={`${TBC} — no features listed yet.`}
        items={briefDraft.features}
        onAdd={(text) => addBriefListItem("features", text)}
        onRemove={(id) => removeBriefListItem("features", id)}
        accentTone="accent"
      />

      <EditableListSection
        id="content-reqs-heading"
        title="Content Requirements"
        subtitle="Copy, brand assets, media, or documentation needed before launch."
        placeholder="Add a content requirement..."
        emptyText={`${TBC} — content ownership and assets are not confirmed yet.`}
        items={briefDraft.contentRequirements}
        onAdd={(text) => addBriefListItem("contentRequirements", text)}
        onRemove={(id) => removeBriefListItem("contentRequirements", id)}
        accentTone="neutral"
      />

      <EditableListSection
        id="acceptance-heading"
        title="Acceptance Criteria"
        subtitle="Measurable conditions confirming the work is ready for handoff."
        placeholder="Add an acceptance criterion..."
        emptyText={`${TBC} — acceptance criteria are not defined yet.`}
        items={briefDraft.acceptanceCriteria}
        onAdd={(text) => addBriefListItem("acceptanceCriteria", text)}
        onRemove={(id) => removeBriefListItem("acceptanceCriteria", id)}
        accentTone="confirmed"
      />

      <DeliverablesChecklist
        items={briefDraft.deliverables}
        onAdd={addDeliverable}
        onToggle={toggleDeliverable}
        onEdit={editDeliverable}
        onRemove={removeDeliverable}
      />

      <EditableListSection
        id="pending-clarifications-heading"
        title="Pending Clarifications"
        subtitle="Track unresolved questions and missing details before locking scope."
        placeholder="e.g., Confirm payment provider and target launch date"
        emptyText={`${TBC} — no pending clarifications logged yet.`}
        items={briefDraft.pendingClarifications}
        onAdd={(text) => addBriefListItem("pendingClarifications", text)}
        onRemove={(id) => removeBriefListItem("pendingClarifications", id)}
        accentTone="unclear"
      />

      <section className="card" aria-labelledby="export-preview-heading">
        <div className="card-header">
          <div>
            <h2 id="export-preview-heading" className="card-title">
              Generated Brief Preview (Markdown)
            </h2>
            <p className="card-subtitle">
              Live output generated strictly from your edited fields above. Blank values remain
              &ldquo;{TBC}.&rdquo;
            </p>
          </div>
          <div className="brief-toolbar-actions">
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={handleDownloadMarkdown}
            >
              Export .md
            </button>
            <CopyButton
              text={markdownBrief}
              label="Copy Markdown"
              copiedLabel="Copied"
              onResult={showToast}
            />
          </div>
        </div>
        <pre className="markdown-preview">{markdownBrief}</pre>
      </section>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
