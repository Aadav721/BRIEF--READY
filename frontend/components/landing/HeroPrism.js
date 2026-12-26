"use client";

import { useRef } from "react";
import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  FileTextIcon,
  HelpCircleIcon,
  SparklesIcon,
} from "@/components/common/Icons";
import { BR_EASE } from "@/components/motion/MotionPrimitives";

/**
 * Interactive 3D AI Requirement Prism centerpiece — unique to BriefReady.
 * Combines a glowing refractive intelligence core, orbiting glass rings, connected SVG
 * neural vector paths, and floating domain-authentic requirement cards.
 */
export default function HeroPrism() {
  const stageRef = useRef(null);
  const reduce = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ["start start", "end start"],
  });

  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rotateY = useSpring(useTransform(mx, [-1, 1], [-8, 8]), { stiffness: 120, damping: 20 });
  const rotateX = useSpring(useTransform(my, [-1, 1], [6, -6]), { stiffness: 120, damping: 20 });

  const driftUp = useTransform(scrollYProgress, [0, 1], [0, -48]);
  const driftDown = useTransform(scrollYProgress, [0, 1], [0, 42]);
  const coreScale = useTransform(scrollYProgress, [0, 1], [1, 0.9]);

  const handlePointerMove = (event) => {
    if (reduce || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    mx.set(((event.clientX - rect.left) / rect.width) * 2 - 1);
    my.set(((event.clientY - rect.top) / rect.height) * 2 - 1);
  };

  const handlePointerLeave = () => {
    mx.set(0);
    my.set(0);
  };

  return (
    <div
      ref={stageRef}
      className="br-prism-stage"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      aria-label="Interactive illustration of BriefReady AI transforming a raw request into Confirmed, Unclear, and Missing requirements"
    >
      <motion.div
        className="br-prism-tilt"
        style={reduce ? undefined : { rotateX, rotateY }}
      >
        {/* Connected neural vector lines */}
        <svg className="br-prism-links" viewBox="0 0 560 520" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="brLinkCyan" x1="280" y1="260" x2="115" y2="95" gradientUnits="userSpaceOnUse">
              <stop stopColor="#7657FF" stopOpacity="0.6" />
              <stop offset="1" stopColor="#00D6C9" stopOpacity="0.85" />
            </linearGradient>
            <linearGradient id="brLinkAmber" x1="280" y1="260" x2="465" y2="145" gradientUnits="userSpaceOnUse">
              <stop stopColor="#7657FF" stopOpacity="0.6" />
              <stop offset="1" stopColor="#F59E0B" stopOpacity="0.8" />
            </linearGradient>
            <linearGradient id="brLinkRose" x1="280" y1="260" x2="450" y2="395" gradientUnits="userSpaceOnUse">
              <stop stopColor="#398BFF" stopOpacity="0.55" />
              <stop offset="1" stopColor="#F43F5E" stopOpacity="0.8" />
            </linearGradient>
            <linearGradient id="brLinkBlue" x1="280" y1="260" x2="115" y2="395" gradientUnits="userSpaceOnUse">
              <stop stopColor="#7657FF" stopOpacity="0.6" />
              <stop offset="1" stopColor="#398BFF" stopOpacity="0.85" />
            </linearGradient>
          </defs>
          <path d="M280 260 Q180 180 120 108" stroke="url(#brLinkCyan)" strokeWidth="1.2" strokeDasharray="4 5" />
          <path d="M280 260 Q385 180 445 140" stroke="url(#brLinkAmber)" strokeWidth="1.2" strokeDasharray="4 5" />
          <path d="M280 260 Q375 340 432 390" stroke="url(#brLinkRose)" strokeWidth="1.2" strokeDasharray="4 5" />
          <path d="M280 260 Q190 345 126 392" stroke="url(#brLinkBlue)" strokeWidth="1.2" strokeDasharray="4 5" />
          <circle cx="280" cy="260" r="154" stroke="rgba(167,178,200,0.12)" strokeWidth="1" strokeDasharray="2 7" />
          <circle cx="280" cy="260" r="218" stroke="rgba(118,87,255,0.12)" strokeWidth="1" />
        </svg>

        {/* Orbital refractive rings */}
        <div className="br-orbit br-orbit--outer" aria-hidden="true" />
        <div className="br-orbit br-orbit--mid" aria-hidden="true" />
        <div className="br-orbit br-orbit--tilt" aria-hidden="true" />

        {/* Central AI Clarity Core — static centering wrapper keeps Framer Motion scale dead-center */}
        <div className="br-prism-core-anchor">
          <motion.div
            className="br-prism-core"
            style={reduce ? undefined : { scale: coreScale }}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.85, ease: BR_EASE }}
          >
            <div className="br-prism-core__halo" aria-hidden="true" />
            <div className="br-prism-core__sphere">
              <div className="br-prism-core__glint" aria-hidden="true" />
              <SparklesIcon size={26} className="br-prism-core__icon" />
              <span className="br-prism-core__tag">GEMINI AI</span>
              <span className="br-prism-core__sub">VERBATIM CHECK</span>
            </div>
          </motion.div>
        </div>

        {/* Floating Card 01 — Confirmed */}
        <motion.div
          className="br-float-card br-float-card--confirmed"
          style={reduce ? undefined : { y: driftUp }}
          initial={{ opacity: 0, y: 18, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.7, delay: 0.18, ease: BR_EASE }}
        >
          <div className="br-float-card__head">
            <CheckCircleIcon size={14} />
            <span>CONFIRMED</span>
            <span className="br-float-card__badge">EXACT QUOTE</span>
          </div>
          <p className="br-float-card__title">User login &amp; payments</p>
          <p className="br-float-card__quote">&ldquo;with login and payment features&rdquo;</p>
        </motion.div>

        {/* Floating Card 02 — Unclear */}
        <motion.div
          className="br-float-card br-float-card--unclear"
          style={reduce ? undefined : { y: driftDown }}
          initial={{ opacity: 0, y: 20, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.7, delay: 0.3, ease: BR_EASE }}
        >
          <div className="br-float-card__head">
            <AlertTriangleIcon size={14} />
            <span>UNCLEAR</span>
            <span className="br-float-card__badge">FLAGGED</span>
          </div>
          <p className="br-float-card__title">&ldquo;Modern&rdquo; &amp; &ldquo;quickly&rdquo;</p>
          <p className="br-float-card__quote">Needs visual scope &amp; target date</p>
        </motion.div>

        {/* Floating Card 03 — Brief Ready Preview */}
        <motion.div
          className="br-float-card br-float-card--brief"
          style={reduce ? undefined : { y: driftUp }}
          initial={{ opacity: 0, y: 24, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.7, delay: 0.42, ease: BR_EASE }}
        >
          <div className="br-float-card__head">
            <FileTextIcon size={14} />
            <span>PROJECT BRIEF</span>
            <span className="br-float-card__badge">SAMPLE</span>
          </div>
          <div className="br-mini-bars" aria-hidden="true">
            <span style={{ width: "86%" }} />
            <span style={{ width: "68%" }} />
            <span style={{ width: "52%" }} />
          </div>
          <p className="br-float-card__quote">Editable brief · .md export</p>
        </motion.div>

        {/* Floating Card 04 — Missing */}
        <motion.div
          className="br-float-card br-float-card--missing"
          style={reduce ? undefined : { y: driftDown }}
          initial={{ opacity: 0, y: 24, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.7, delay: 0.52, ease: BR_EASE }}
        >
          <div className="br-float-card__head">
            <HelpCircleIcon size={14} />
            <span>MISSING</span>
            <span className="br-float-card__badge">TBC</span>
          </div>
          <p className="br-float-card__title">Deadline &amp; provider</p>
          <p className="br-float-card__quote">Never guessed — To Be Confirmed</p>
        </motion.div>
      </motion.div>
    </div>
  );
}
