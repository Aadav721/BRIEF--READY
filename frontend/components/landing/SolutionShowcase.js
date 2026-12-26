"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import AmbientVideo from "@/components/motion/AmbientVideo";
import { Reveal, BR_EASE } from "@/components/motion/MotionPrimitives";
import {
  EXAMPLE_REQUEST_TEXT,
  SAMPLE_PREVIEW_SOURCE_LABEL,
} from "@/lib/samplePreview";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  FileTextIcon,
  HelpCircleIcon,
  SparklesIcon,
} from "@/components/common/Icons";

export default function SolutionShowcase() {
  const [mode, setMode] = useState("structured");

  return (
    <section id="solution" className="br-section br-section--media">
      <AmbientVideo
        src="/media/neural-flow.mp4"
        poster="/media/neural-flow-poster.jpg"
        opacity={0.42}
      />

      <div className="br-container br-section__inner">
        <Reveal className="br-section-head br-section-head--center">
          <span className="br-eyebrow">
            <span className="br-eyebrow__dot" aria-hidden="true" />
            03 // THE BRIEFREADY SOLUTION
          </span>
          <h2 className="br-h2">
            From messy messages to <span className="br-text-gradient">verified clarity.</span>
          </h2>
          <p className="br-lead">
            Paste raw client emails, chat threads, or call notes. BriefReady extracts explicit
            requirements with verbatim quotes, flags vague phrasing, and keeps every gap visibly
            marked To Be Confirmed.
          </p>
        </Reveal>

        <Reveal delay={0.1}>
          <div className="br-transform-toggle" role="tablist" aria-label="Compare raw message and structured brief">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "raw"}
              className={`br-transform-toggle__btn ${mode === "raw" ? "is-active" : ""}`}
              onClick={() => setMode("raw")}
            >
              {mode === "raw" && (
                <motion.span
                  layoutId="solutionTabPill"
                  className="br-transform-toggle__pill"
                  transition={{ type: "spring", stiffness: 360, damping: 32 }}
                />
              )}
              <span className="br-transform-toggle__text">1 · Raw Client Message</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mode === "structured"}
              className={`br-transform-toggle__btn ${mode === "structured" ? "is-active" : ""}`}
              onClick={() => setMode("structured")}
            >
              {mode === "structured" && (
                <motion.span
                  layoutId="solutionTabPill"
                  className="br-transform-toggle__pill"
                  transition={{ type: "spring", stiffness: 360, damping: 32 }}
                />
              )}
              <span className="br-transform-toggle__text">2 · BriefReady AI Output</span>
            </button>
          </div>

          <div className="br-glass-panel br-transform-panel">
            <div className="br-window-bar">
              <div className="br-window-bar__dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
              <span className="br-mono-tag">
                {mode === "raw" ? "INPUT // UNSTRUCTURED REQUEST" : SAMPLE_PREVIEW_SOURCE_LABEL}
              </span>
              <span className="br-chip br-chip--cyan">
                <SparklesIcon size={12} />
                <span>SAMPLE PREVIEW</span>
              </span>
            </div>

            <AnimatePresence mode="wait">
              {mode === "raw" ? (
                <motion.div
                  key="raw"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.3, ease: BR_EASE }}
                  className="br-raw-stage"
                >
                  <p className="br-raw-stage__label">ORIGINAL CLIENT EMAIL / NOTE</p>
                  <blockquote className="br-raw-stage__quote">
                    &ldquo;{EXAMPLE_REQUEST_TEXT}&rdquo;
                  </blockquote>
                  <div className="br-raw-stage__problems">
                    <span>No explicit deadline</span>
                    <span>&ldquo;Modern&rdquo; is undefined</span>
                    <span>Payment provider unspecified</span>
                    <span>Required page count missing</span>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="structured"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.3, ease: BR_EASE }}
                  className="br-struct-grid"
                >
                  <div className="br-struct-col br-struct-col--confirmed">
                    <div className="br-struct-col__head">
                      <CheckCircleIcon size={16} />
                      <span>Confirmed</span>
                      <span className="br-count-pill">3</span>
                    </div>
                    <ul>
                      <li>
                        <strong>Website deliverable</strong>
                        <span>&ldquo;modern website&rdquo;</span>
                      </li>
                      <li>
                        <strong>User login capability</strong>
                        <span>&ldquo;with login&rdquo;</span>
                      </li>
                      <li>
                        <strong>Payment capability</strong>
                        <span>&ldquo;payment features&rdquo;</span>
                      </li>
                    </ul>
                  </div>

                  <div className="br-struct-col br-struct-col--unclear">
                    <div className="br-struct-col__head">
                      <AlertTriangleIcon size={16} />
                      <span>Unclear</span>
                      <span className="br-count-pill">3</span>
                    </div>
                    <ul>
                      <li>
                        <strong>Visual direction</strong>
                        <span>&ldquo;modern&rdquo; lacks references</span>
                      </li>
                      <li>
                        <strong>Timeline target</strong>
                        <span>&ldquo;quickly&rdquo; has no date</span>
                      </li>
                      <li>
                        <strong>Login &amp; checkout scope</strong>
                        <span>Roles, OAuth &amp; refunds undefined</span>
                      </li>
                    </ul>
                  </div>

                  <div className="br-struct-col br-struct-col--missing">
                    <div className="br-struct-col__head">
                      <HelpCircleIcon size={16} />
                      <span>Missing · TBC</span>
                      <span className="br-count-pill">3</span>
                    </div>
                    <ul>
                      <li>
                        <strong>Delivery deadline</strong>
                        <span>To Be Confirmed</span>
                      </li>
                      <li>
                        <strong>Required page list</strong>
                        <span>To Be Confirmed</span>
                      </li>
                      <li>
                        <strong>Payment provider &amp; keys</strong>
                        <span>To Be Confirmed</span>
                      </li>
                    </ul>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="br-transform-panel__foot">
              <FileTextIcon size={14} />
              <span>
                Every CONFIRMED &amp; UNCLEAR excerpt is verified against the client&apos;s exact text
                before rendering inside the live workspace.
              </span>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
