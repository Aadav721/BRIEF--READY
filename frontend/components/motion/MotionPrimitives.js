"use client";

import { useRef } from "react";
import {
  motion,
  MotionConfig,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
} from "framer-motion";

export const BR_EASE = [0.22, 1, 0.36, 1];
export const BR_VIEWPORT = { once: true, amount: 0.16 };

/**
 * Wraps the entire app so every Framer Motion animation respects prefers-reduced-motion.
 */
export function MotionProvider({ children }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.55, ease: BR_EASE }}>
      {children}
    </MotionConfig>
  );
}

/**
 * Thin top scroll progress indicator powered by GPU scaleX transform.
 */
export function ScrollProgressBar() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 180, damping: 28, restDelta: 0.001 });
  const reduce = useReducedMotion();

  if (reduce) return null;

  return (
    <motion.div
      className="br-scroll-progress"
      style={{ scaleX }}
      aria-hidden="true"
    />
  );
}

/**
 * Scroll-triggered entrance wrapper with subtle GPU translate + opacity.
 */
export function Reveal({
  children,
  delay = 0,
  y = 26,
  x = 0,
  duration = 0.65,
  className = "",
}) {
  const reduce = useReducedMotion();
  if (reduce) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y, x }}
      whileInView={{ opacity: 1, y: 0, x: 0 }}
      viewport={BR_VIEWPORT}
      transition={{ duration, delay, ease: BR_EASE }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Staggered headline reveal by word (keeps accessible full text intact for screen readers & SEO).
 */
export function WordReveal({ text, accentWords = [], className = "", as: Tag = "h1", delay = 0 }) {
  const reduce = useReducedMotion();
  const words = text.split(" ");
  const accentSet = new Set(accentWords.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, "")));

  if (reduce) {
    return (
      <Tag className={className}>
        {words.map((word, idx) => {
          const clean = word.toLowerCase().replace(/[^a-z0-9]/g, "");
          const isAccent = accentSet.has(clean);
          return (
            <span key={`${word}-${idx}`} className={isAccent ? "br-text-gradient" : ""}>
              {word}
              {idx < words.length - 1 ? " " : ""}
            </span>
          );
        })}
      </Tag>
    );
  }

  return (
    <Tag className={className} aria-label={text}>
      {words.map((word, idx) => {
        const clean = word.toLowerCase().replace(/[^a-z0-9]/g, "");
        const isAccent = accentSet.has(clean);
        return (
          <span key={`${word}-${idx}`} className="br-word-clip" aria-hidden="true">
            <motion.span
              className={`br-word-inner ${isAccent ? "br-text-gradient" : ""}`}
              initial={{ opacity: 0, y: "88%" }}
              animate={{ opacity: 1, y: "0%" }}
              transition={{ duration: 0.62, delay: delay + idx * 0.055, ease: BR_EASE }}
            >
              {word}
            </motion.span>
            {idx < words.length - 1 ? "\u00A0" : ""}
          </span>
        );
      })}
    </Tag>
  );
}

/**
 * Staggered container for grid cards.
 */
export function StaggerGroup({ children, className = "", delay = 0 }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;

  return (
    <motion.div
      className={className}
      initial="hidden"
      whileInView="visible"
      viewport={BR_VIEWPORT}
      variants={{
        hidden: {},
        visible: {
          transition: { staggerChildren: 0.075, delayChildren: delay },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, className = "" }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;

  return (
    <motion.div
      className={className}
      variants={{
        hidden: { opacity: 0, y: 22, scale: 0.985 },
        visible: {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: { duration: 0.56, ease: BR_EASE },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Magnetic subtle pull wrapper for primary CTAs on pointer devices.
 */
export function MagneticWrap({ children, strength = 0.2, className = "" }) {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 260, damping: 20, mass: 0.5 });
  const sy = useSpring(y, { stiffness: 260, damping: 20, mass: 0.5 });

  const handleMove = (event) => {
    if (reduce || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    x.set(dx * strength);
    y.set(dy * strength);
  };

  const handleLeave = () => {
    x.set(0);
    y.set(0);
  };

  return (
    <motion.div
      ref={ref}
      className={`br-magnetic ${className}`.trim()}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      style={reduce ? undefined : { x: sx, y: sy }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Glass card wrapper with cursor-tracking subtle radial border/surface glow.
 */
export function SpotlightCard({ children, className = "", tone = "violet" }) {
  const ref = useRef(null);

  const handleMove = (event) => {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    ref.current.style.setProperty("--mx", `${event.clientX - rect.left}px`);
    ref.current.style.setProperty("--my", `${event.clientY - rect.top}px`);
  };

  return (
    <div
      ref={ref}
      onPointerMove={handleMove}
      className={`br-spotlight br-spotlight--${tone} ${className}`.trim()}
    >
      {children}
    </div>
  );
}
