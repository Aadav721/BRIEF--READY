"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";

const PHASES = [
  {
    num: "PHASE 01",
    tag: "INPUT",
    title: "Paste Client Request",
    summary:
      "Drop raw emails, chat threads, or call notes directly into the client studio without pre-formatting.",
    detail:
      "Every sentence is preserved verbatim so downstream classifications can always quote the client's exact words.",
  },
  {
    num: "PHASE 02",
    tag: "CLASSIFY",
    title: "Extract & Quote Facts",
    summary:
      "Gemini AI separates explicit client statements from vague wishes and missing details.",
    detail:
      "CONFIRMED and UNCLEAR rows require exact substring excerpts — assumptions can never masquerade as confirmed scope.",
  },
  {
    num: "PHASE 03",
    tag: "SURFACE",
    title: "Flag Gaps & Questions",
    summary:
      "Omitted deadlines, budgets, and provider decisions stay transparently marked To Be Confirmed.",
    detail:
      "Generates prioritised High / Medium / Low clarification questions you can send before committing to code.",
  },
  {
    num: "PHASE 04",
    tag: "APPROVE",
    title: "Edit & Approve Brief",
    summary:
      "Review structured objectives, constraints, and deliverable checklists, then approve and export Markdown.",
    detail:
      "Only client-approved briefs become visible to freelancers — keeping scope locked and accountable.",
  },
  {
    num: "PHASE 05",
    tag: "MATCH",
    title: "Match & Verify Talent",
    summary:
      "Discover freelancers, inspect profile credentials, compare candidates, and invite collaborators.",
    detail:
      "Certificates undergo file-integrity checks and manual review — OCR and AI alone never auto-verify credentials.",
  },
  {
    num: "PHASE 06",
    tag: "DELIVER",
    title: "Collaborate & Ship",
    summary:
      "Work inside RLS-isolated portals with realtime chat, private attachments, deliverable reviews, and ratings.",
    detail:
      "Freelancers use the read-only Project Assistant and Task Planner while clients review submitted deliverables.",
  },
];

export default function PipelinePhases() {
  const [activeIdx, setActiveIdx] = useState(0);
  const current = PHASES[activeIdx];

  return (
    <div className="cx-pipeline">
      <div className="cx-pipeline__grid" role="tablist" aria-label="BriefReady workflow phases">
        {PHASES.map((phase, idx) => {
          const isActive = idx === activeIdx;
          return (
            <button
              key={phase.num}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveIdx(idx)}
              className={`cx-phase-card cx-spotlight ${isActive ? "is-active" : ""}`}
            >
              <div className="cx-phase-card__meta">
                <span>{phase.num}</span>
                <span>{phase.tag}</span>
              </div>
              <h3 className="cx-phase-card__title">{phase.title}</h3>
              <p className="cx-phase-card__summary">{phase.summary}</p>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={current.num}
          className="cx-pipeline__detail cx-spotlight"
          role="tabpanel"
          aria-live="polite"
          initial={{ opacity: 0, y: 12, filter: "blur(4px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -8, filter: "blur(4px)" }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="cx-pipeline__detail-left">
            <span className="cx-pill cx-pill--amber">
              {current.num} · {current.tag}
            </span>
            <h4>{current.title}</h4>
            <p>{current.detail}</p>
          </div>
          <Link href="/create" className="cx-btn cx-btn--ghost-light">
            <span>Open Requirement Studio</span>
            <span aria-hidden="true">↗</span>
          </Link>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
