"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Reveal, BR_EASE } from "@/components/motion/MotionPrimitives";
import {
  ArrowRightIcon,
  CheckSquareIcon,
  CpuIcon,
  DollarIcon,
  FileTextIcon,
  MessageSquareIcon,
  SparklesIcon,
  UsersIcon,
} from "@/components/common/Icons";

const PIPELINE = [
  {
    num: "01",
    short: "Conversation",
    title: "Capture the raw client request",
    route: "/create",
    icon: MessageSquareIcon,
    desc: "Paste an email, chat snippet, or project note directly into the Client Requirement Studio. Your original wording stays preserved verbatim.",
    meta: "CLIENT PORTAL · SESSION SAFE",
  },
  {
    num: "02",
    short: "AI Analysis",
    title: "Classify with verbatim checks",
    route: "/analysis",
    icon: CpuIcon,
    desc: "BriefReady's FastAPI + Gemini engine separates explicit statements, ambiguous terms, and missing details—rejecting hallucinated quotes.",
    meta: "POST /api/v1/analysis",
  },
  {
    num: "03",
    short: "Clarification",
    title: "Resolve high-priority blockers",
    route: "/analysis",
    icon: SparklesIcon,
    desc: "Review AI-generated follow-up questions sorted by priority, add your own custom questions, filter, edit, or copy them in one click.",
    meta: "PRIORITY: HIGH · MEDIUM · LOW",
  },
  {
    num: "04",
    short: "Project Brief",
    title: "Publish a structured brief",
    route: "/brief",
    icon: FileTextIcon,
    desc: "Edit objectives, scope, deliverables, and acceptance criteria in one consistent document. Export Markdown or save straight into a Client Project.",
    meta: "MARKDOWN + SUPABASE RLS",
  },
  {
    num: "05",
    short: "Cost Estimation",
    title: "Generate planning ranges",
    route: "/client/estimator",
    icon: DollarIcon,
    desc: "Estimate complexity, approximate cost range, and duration in INR/USD as editable planning approximations—never locked automated quotes.",
    meta: "ADVISORY PLANNING MODEL",
  },
  {
    num: "06",
    short: "Discovery",
    title: "Compare verified freelancers",
    route: "/freelancers",
    icon: UsersIcon,
    desc: "Search published profiles by skill, specialization, and availability. Inspect separate identity & certificate statuses side by side.",
    meta: "COMPARE UP TO 3 PROFILES",
  },
  {
    num: "07",
    short: "Execution",
    title: "Deliver with live visibility",
    route: "/client/execution",
    icon: CheckSquareIcon,
    desc: "Manage milestones, execution tasks, realtime chat, private attachments, meetings, reviews, and rule-based project health snapshots.",
    meta: "REALTIME · PRIVATE STORAGE",
  },
];

export default function HowItWorksSection() {
  const [activeIdx, setActiveIdx] = useState(0);
  const current = PIPELINE[activeIdx];
  const CurrentIcon = current.icon;

  return (
    <section id="how-it-works" className="br-section br-section--band">
      <div className="br-watermark" aria-hidden="true">PIPELINE</div>

      <div className="br-container br-section__inner">
        <Reveal className="br-section-head">
          <span className="br-eyebrow">
            <span className="br-eyebrow__dot" aria-hidden="true" />
            05 // HOW IT WORKS
          </span>
          <h2 className="br-h2">
            Seven stages from first message to <span className="br-text-gradient">shipped work.</span>
          </h2>
          <p className="br-lead">
            Every step connects directly to a real, role-guarded workflow inside BriefReady.
          </p>
        </Reveal>

        {/* Horizontal stepped selector row (scroll-friendly on narrow viewports) */}
        <div className="br-pipeline-strip" role="tablist" aria-label="BriefReady workflow stages">
          {PIPELINE.map((step, idx) => {
            const Icon = step.icon;
            const isActive = idx === activeIdx;
            const isPast = idx < activeIdx;
            return (
              <button
                key={step.num}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveIdx(idx)}
                className={`br-pipeline-node ${isActive ? "is-active" : ""} ${isPast ? "is-past" : ""}`}
              >
                <span className="br-pipeline-node__num">PHASE {step.num}</span>
                <span className="br-pipeline-node__icon">
                  <Icon size={17} />
                </span>
                <strong className="br-pipeline-node__short">{step.short}</strong>
              </button>
            );
          })}
        </div>

        {/* Interactive active stage showcase */}
        <div className="br-glass-panel br-pipeline-detail">
          <AnimatePresence mode="wait">
            <motion.div
              key={current.num}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.28, ease: BR_EASE }}
              className="br-pipeline-detail__inner"
            >
              <div className="br-pipeline-detail__left">
                <span className="br-pipeline-detail__badge">
                  <CurrentIcon size={16} />
                  <span>PHASE {current.num} · {current.meta}</span>
                </span>
                <h3 className="br-h3">{current.title}</h3>
                <p className="br-pipeline-detail__desc">{current.desc}</p>
              </div>
              <div className="br-pipeline-detail__right">
                <div className="br-pipeline-progress" aria-hidden="true">
                  <span>{activeIdx + 1} / {PIPELINE.length}</span>
                  <div className="br-pipeline-progress__track">
                    <div
                      className="br-pipeline-progress__fill"
                      style={{ width: `${((activeIdx + 1) / PIPELINE.length) * 100}%` }}
                    />
                  </div>
                </div>
                <div className="br-pipeline-detail__actions">
                  <Link href={current.route} className="br-pill br-pill--primary br-pill--sm">
                    <span>Open {current.short}</span>
                    <ArrowRightIcon size={14} />
                  </Link>
                  <button
                    type="button"
                    className="br-pill br-pill--secondary br-pill--sm"
                    onClick={() => setActiveIdx((prev) => (prev + 1) % PIPELINE.length)}
                  >
                    Next Stage →
                  </button>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
