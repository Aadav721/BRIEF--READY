"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Reveal, SpotlightCard, BR_EASE } from "@/components/motion/MotionPrimitives";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  HelpCircleIcon,
  MessageSquareIcon,
} from "@/components/common/Icons";

const CATEGORIES = [
  {
    id: "confirmed",
    label: "Confirmed",
    tone: "cyan",
    icon: CheckCircleIcon,
    badge: "VERBATIM VERIFIED",
    headline: "Explicit facts tied to exact client quotes",
    summary:
      "BriefReady refuses to mark any assumption as confirmed. If an item lands here, the AI quote must exist word-for-word in the submitted project text.",
    items: [
      {
        title: "Customer login module",
        quote: "with login",
        detail: "Verified substring match found in submitted request; promoted to scope draft.",
      },
      {
        title: "Payment processing",
        quote: "payment features",
        detail: "Explicit capability request; provider and currency remain open for clarification.",
      },
    ],
  },
  {
    id: "unclear",
    label: "Unclear",
    tone: "amber",
    icon: AlertTriangleIcon,
    badge: "NEEDS CLARIFICATION",
    headline: "Ambiguous phrases caught before estimating",
    summary:
      "Words like “modern”, “simple”, “scalable”, or “quickly” mean different things to every stakeholder. BriefReady isolates them with plain-English risk notes.",
    items: [
      {
        title: "Timeline expectation",
        quote: "quickly",
        detail: "No calendar date or delivery window stated — blocks realistic delivery commitments.",
      },
      {
        title: "Design direction",
        quote: "modern website",
        detail: "Subjective aesthetic target requiring brand guidelines or layout references.",
      },
    ],
  },
  {
    id: "missing",
    label: "Missing",
    tone: "rose",
    icon: HelpCircleIcon,
    badge: "TO BE CONFIRMED",
    headline: "Critical omissions left visibly honest",
    summary:
      "Deadlines, budgets, hosting ownership, and acceptance criteria are never fabricated. Missing details stay tagged To Be Confirmed until the client approves.",
    items: [
      {
        title: "Target launch deadline",
        quote: "Not mentioned",
        detail: "Flagged To Be Confirmed so freelancers never commit to invented schedules.",
      },
      {
        title: "Gateway & account ownership",
        quote: "Not mentioned",
        detail: "Clarifies whether the client supplies payment merchant accounts and API credentials.",
      },
    ],
  },
  {
    id: "clarifications",
    label: "AI Clarifications",
    tone: "violet",
    icon: MessageSquareIcon,
    badge: "PRIORITY SORTED",
    headline: "Actionable questions grouped by impact",
    summary:
      "BriefReady generates targeted clarification questions ranked High, Medium, and Low priority — editable, copyable, and ready to send before coding starts.",
    items: [
      {
        title: "High · Launch window",
        quote: "What exact target launch date or phase schedule is required?",
        detail: "Resolves schedule risk before cost estimation and freelancer selection.",
      },
      {
        title: "High · Checkout scope",
        quote: "One-time payments, subscriptions, or invoicing?",
        detail: "Directly shapes architecture, backend endpoints, and testing scope.",
      },
    ],
  },
];

export default function IntelligenceExplorer() {
  const [activeId, setActiveId] = useState("confirmed");
  const current = CATEGORIES.find((c) => c.id === activeId) || CATEGORIES[0];
  const ActiveIcon = current.icon;

  return (
    <section id="intelligence" className="br-section">
      <div className="br-container">
        <Reveal className="br-section-head">
          <span className="br-eyebrow">
            <span className="br-eyebrow__dot" aria-hidden="true" />
            04 // AI REQUIREMENT INTELLIGENCE
          </span>
          <h2 className="br-h2">
            Four distinct lanes. <span className="br-text-gradient">Zero guesswork.</span>
          </h2>
          <p className="br-lead">
            Explore how the Gemini-backed analysis engine classifies raw client text into
            auditable buckets and prioritized clarification prompts.
          </p>
        </Reveal>

        <div className="br-intel-grid">
          <div className="br-intel-tabs" role="tablist" aria-label="AI classification categories">
            {CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const isActive = cat.id === activeId;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveId(cat.id)}
                  className={`br-intel-tab br-intel-tab--${cat.tone} ${isActive ? "is-active" : ""}`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="intelActiveBar"
                      className="br-intel-tab__bar"
                      transition={{ type: "spring", stiffness: 360, damping: 32 }}
                    />
                  )}
                  <span className="br-intel-tab__icon">
                    <Icon size={18} />
                  </span>
                  <span className="br-intel-tab__copy">
                    <strong>{cat.label}</strong>
                    <small>{cat.badge}</small>
                  </span>
                </button>
              );
            })}
          </div>

          <SpotlightCard tone={current.tone === "cyan" ? "cyan" : "violet"} className="br-intel-stage">
            <AnimatePresence mode="wait">
              <motion.div
                key={current.id}
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={{ duration: 0.28, ease: BR_EASE }}
                className="br-intel-panel"
              >
                <div className={`br-intel-panel__head br-intel-panel__head--${current.tone}`}>
                  <span className="br-intel-panel__badge">
                    <ActiveIcon size={14} />
                    <span>{current.badge}</span>
                  </span>
                  <span className="br-mono-tag">ILLUSTRATIVE OUTPUT</span>
                </div>

                <h3 className="br-h3">{current.headline}</h3>
                <p className="br-intel-panel__summary">{current.summary}</p>

                <div className="br-intel-items">
                  {current.items.map((item) => (
                    <article key={item.title} className={`br-intel-card br-intel-card--${current.tone}`}>
                      <div className="br-intel-card__top">
                        <strong>{item.title}</strong>
                      </div>
                      <p className="br-intel-card__quote">{item.quote}</p>
                      <p className="br-intel-card__detail">{item.detail}</p>
                    </article>
                  ))}
                </div>
              </motion.div>
            </AnimatePresence>
          </SpotlightCard>
        </div>
      </div>
    </section>
  );
}
