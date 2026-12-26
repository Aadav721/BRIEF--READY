"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Reveal, BR_EASE } from "@/components/motion/MotionPrimitives";
import {
  CheckCircleIcon,
  FileTextIcon,
  LayoutGridIcon,
  ShieldCheckIcon,
  TrendingUpIcon,
} from "@/components/common/Icons";

const VIEWS = [
  {
    id: "client",
    label: "Client Dashboard",
    icon: LayoutGridIcon,
    eyebrow: "/client/dashboard",
    title: "Command center for project owners",
    caption: "Live project counts, shortlisted freelancers, profile snapshot, health alerts, and API status — backed strictly by Supabase RLS.",
  },
  {
    id: "brief",
    label: "Brief Studio",
    icon: FileTextIcon,
    eyebrow: "/brief",
    title: "Editable brief & deliverables checklist",
    caption: "Keep unresolved fields visibly labelled To Be Confirmed, export clean Markdown in one click, or save straight into a Client Project.",
  },
  {
    id: "freelancer",
    label: "Freelancer Portal",
    icon: ShieldCheckIcon,
    eyebrow: "/freelancer/dashboard",
    title: "Isolated execution & verification workspace",
    caption: "Read-only approved briefs, 4-step profile & certificate progress, AI project assistant, work planner, and visibility toggle.",
  },
  {
    id: "health",
    label: "Health Monitor",
    icon: TrendingUpIcon,
    eyebrow: "AI PROJECT HEALTH",
    title: "Rule-based delivery signals",
    caption: "Track ON TRACK / AT RISK / DELAYED health computed strictly from real milestones, submissions, deadlines, and activity.",
  },
];

function ShowcaseFrame({ viewId }) {
  if (viewId === "client") {
    return (
      <div className="br-mock-shell">
        <div className="br-mock-sidebar">
          <div className="br-mock-logo">BriefReady</div>
          <span className="br-mock-nav is-active">Overview</span>
          <span className="br-mock-nav">New Request</span>
          <span className="br-mock-nav">Analysis</span>
          <span className="br-mock-nav">My Projects</span>
          <span className="br-mock-nav">Cost Estimator</span>
          <span className="br-mock-nav">Messages</span>
        </div>
        <div className="br-mock-main">
          <div className="br-mock-stats">
            <div><small>PROJECTS</small><strong>Active</strong></div>
            <div><small>SELECTIONS</small><strong>Shortlisted</strong></div>
            <div><small>DISCOVERY</small><strong>Verified</strong></div>
            <div><small>API HEALTH</small><strong className="br-c-cyan">Connected</strong></div>
          </div>
          <div className="br-mock-card">
            <div className="br-mock-card__top">
              <strong>AI Requirement Studio</strong>
              <span className="br-chip br-chip--cyan">LIVE AI</span>
            </div>
            <div className="br-mini-bars" aria-hidden="true">
              <span style={{ width: "82%" }} />
              <span style={{ width: "58%" }} />
            </div>
          </div>
          <div className="br-mock-rows">
            <div className="br-mock-row"><span>Client Profile Snapshot</span><span className="br-c-muted">Private RLS</span></div>
            <div className="br-mock-row"><span>Project Health Monitor</span><span className="br-c-cyan">ON TRACK</span></div>
          </div>
        </div>
      </div>
    );
  }

  if (viewId === "brief") {
    return (
      <div className="br-mock-brief">
        <div className="br-mock-card__top">
          <strong>Structured Project Brief — Preview</strong>
          <span className="br-chip br-chip--violet">EXPORT .MD</span>
        </div>
        <div className="br-mock-brief__grid">
          <div className="br-mock-field">
            <small>OBJECTIVE</small>
            <span>Web application with authentication &amp; payments</span>
          </div>
          <div className="br-mock-field">
            <small>DEADLINE</small>
            <span className="br-c-amber">To Be Confirmed</span>
          </div>
          <div className="br-mock-field">
            <small>DELIVERABLES</small>
            <span className="br-c-cyan">3 Checklist Items</span>
          </div>
          <div className="br-mock-field">
            <small>CONSTRAINTS</small>
            <span className="br-c-amber">To Be Confirmed</span>
          </div>
        </div>
        <div className="br-mock-checklist">
          <div><CheckCircleIcon size={14} className="br-c-cyan" /><span>Login &amp; role separation flow</span></div>
          <div><CheckCircleIcon size={14} className="br-c-cyan" /><span>Payment integration requirements</span></div>
          <div><CheckCircleIcon size={14} className="br-c-muted" /><span>Launch date &amp; acceptance sign-off (TBC)</span></div>
        </div>
      </div>
    );
  }

  if (viewId === "freelancer") {
    return (
      <div className="br-mock-brief">
        <div className="br-mock-card__top">
          <strong>Freelancer 4-Step Setup &amp; Workspace</strong>
          <span className="br-chip br-chip--cyan">PUBLIC / DRAFT</span>
        </div>
        <div className="br-mock-steps">
          <span className="is-done">1 · Account</span>
          <span className="is-done">2 · Profile</span>
          <span className="is-active">3 · Certificates</span>
          <span>4 · Verification</span>
        </div>
        <div className="br-mock-rows">
          <div className="br-mock-row"><span>Identity Verification</span><span className="br-c-muted">Separate Status</span></div>
          <div className="br-mock-row"><span>Certificate Verification</span><span className="br-c-amber">Manual Review Active</span></div>
          <div className="br-mock-row"><span>Brief Editing Access</span><span className="br-c-rose">Client Only (Read-Only)</span></div>
        </div>
      </div>
    );
  }

  return (
    <div className="br-mock-brief">
      <div className="br-mock-card__top">
        <strong>AI Project Health Snapshot</strong>
        <span className="br-chip br-chip--cyan">RULE-BASED</span>
      </div>
      <div className="br-mock-health-row">
        <div>
          <span className="br-chip br-chip--cyan">ON TRACK</span>
          <p>Milestones active, submissions reviewed on time</p>
        </div>
        <div>
          <span className="br-chip br-chip--amber">AT RISK</span>
          <p>Clarification blockers or approaching deadline</p>
        </div>
        <div>
          <span className="br-chip br-chip--rose">DELAYED</span>
          <p>Overdue deliverable or pending revision action</p>
        </div>
      </div>
      <p className="br-mock-disclaimer">
        Derived strictly from real workspace milestones, submissions, deadlines, and activity. Advisory only.
      </p>
    </div>
  );
}

export default function ProductShowcase() {
  const [active, setActive] = useState("client");
  const current = VIEWS.find((v) => v.id === active) || VIEWS[0];

  return (
    <section id="showcase" className="br-section">
      <div className="br-container">
        <Reveal className="br-section-head br-section-head--center">
          <span className="br-eyebrow">
            <span className="br-eyebrow__dot" aria-hidden="true" />
            06 // LIVE PRODUCT SHOWCASE
          </span>
          <h2 className="br-h2">
            One cohesive <span className="br-text-gradient">AI workspace</span> for every role.
          </h2>
          <p className="br-lead">
            Preview the actual modules powering BriefReady — designed for fast decisions, clean
            hierarchy, and strict role separation.
          </p>
        </Reveal>

        <div className="br-showcase-tabs" role="tablist" aria-label="BriefReady interface previews">
          {VIEWS.map((view) => {
            const Icon = view.icon;
            const isActive = view.id === active;
            return (
              <button
                key={view.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActive(view.id)}
                className={`br-showcase-tab ${isActive ? "is-active" : ""}`}
              >
                {isActive && (
                  <motion.span
                    layoutId="showcaseTabPill"
                    className="br-showcase-tab__pill"
                    transition={{ type: "spring", stiffness: 360, damping: 32 }}
                  />
                )}
                <Icon size={15} />
                <span>{view.label}</span>
              </button>
            );
          })}
        </div>

        <Reveal delay={0.08}>
          <div className="br-glass-panel br-showcase-window">
            <div className="br-window-bar">
              <div className="br-window-bar__dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
              <span className="br-mono-tag">{current.eyebrow}</span>
              <span className="br-mono-tag br-c-muted">INTERFACE PREVIEW</span>
            </div>

            <div className="br-showcase-body">
              <AnimatePresence mode="wait">
                <motion.div
                  key={current.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.28, ease: BR_EASE }}
                >
                  <div className="br-showcase-meta">
                    <h3 className="br-h3">{current.title}</h3>
                    <p>{current.caption}</p>
                  </div>
                  <ShowcaseFrame viewId={current.id} />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
