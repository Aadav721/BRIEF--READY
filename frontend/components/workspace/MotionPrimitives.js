"use client";

import { useEffect, useRef, useState } from "react";
import {
  animate,
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
  useTransform,
  useScroll,
} from "framer-motion";

export const COSMIC_EASE = [0.22, 1, 0.36, 1];
export const COSMIC_SPRING = { type: "spring", stiffness: 260, damping: 24, mass: 0.9 };

/**
 * Depth-aware cinematic transition wrapper keyed by route pathname.
 */
export function CosmicPageTransition({ children, routeKey }) {
  return (
    <motion.div
      key={routeKey}
      initial={{ opacity: 0, y: 14, scale: 0.992 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.42, ease: COSMIC_EASE }}
      className="wsc-page-stage"
    >
      {children}
    </motion.div>
  );
}

/**
 * Animated numerical counter — strictly animates real application numbers.
 */
export function AnimatedCounter({ value = 0, duration = 0.85, suffix = "", prefix = "" }) {
  const numVal = Number.isFinite(Number(value)) ? Number(value) : 0;
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const controls = animate(0, numVal, {
      duration,
      ease: COSMIC_EASE,
      onUpdate: (latest) => setDisplay(Math.round(latest)),
    });
    return () => controls.stop();
  }, [numVal, duration]);

  return (
    <span className="wsc-counter">
      {prefix}
      {display.toLocaleString()}
      {suffix}
    </span>
  );
}

/**
 * Glass card with cursor-responsive radial spotlight border & optional subtle 3D tilt.
 */
export function SpotlightCard({
  children,
  className = "",
  tilt = false,
  tone = "default",
  as = "div",
  ...props
}) {
  const ref = useRef(null);
  const mx = useMotionValue(50);
  const my = useMotionValue(50);
  const rotateX = useSpring(0, { stiffness: 240, damping: 24 });
  const rotateY = useSpring(0, { stiffness: 240, damping: 24 });

  const spotColor =
    tone === "cyan"
      ? "rgba(0, 214, 201, 0.14)"
      : tone === "blue"
        ? "rgba(57, 139, 255, 0.15)"
        : tone === "amber"
          ? "rgba(245, 158, 11, 0.12)"
          : tone === "rose"
            ? "rgba(244, 63, 94, 0.12)"
            : "rgba(118, 87, 255, 0.16)";

  const spotlightBg = useMotionTemplate`radial-gradient(380px circle at ${mx}% ${my}%, ${spotColor}, transparent 68%)`;

  const handleMove = (e) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * 100;
    const py = ((e.clientY - rect.top) / rect.height) * 100;
    mx.set(px);
    my.set(py);
    if (tilt) {
      rotateY.set(((px - 50) / 50) * 5.2);
      rotateX.set(((50 - py) / 50) * 4.5);
    }
  };

  const handleLeave = () => {
    mx.set(50);
    my.set(50);
    if (tilt) {
      rotateX.set(0);
      rotateY.set(0);
    }
  };

  const MotionTag = motion[as] || motion.div;

  return (
    <MotionTag
      ref={ref}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      style={tilt ? { rotateX, rotateY, transformPerspective: 900 } : undefined}
      className={`wsc-spot-card wsc-spot-card--${tone} ${className}`}
      {...props}
    >
      <motion.span className="wsc-spot-card__glow" style={{ background: spotlightBg }} aria-hidden="true" />
      <div className="wsc-spot-card__body">{children}</div>
    </MotionTag>
  );
}

/**
 * Magnetic wrapper giving primary CTAs gentle pointer attraction.
 */
export function MagneticWrap({ children, strength = 0.22, className = "" }) {
  const x = useSpring(0, { stiffness: 320, damping: 20 });
  const y = useSpring(0, { stiffness: 320, damping: 20 });

  const handleMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    x.set((e.clientX - (rect.left + rect.width / 2)) * strength);
    y.set((e.clientY - (rect.top + rect.height / 2)) * strength);
  };

  const handleLeave = () => {
    x.set(0);
    y.set(0);
  };

  return (
    <motion.div
      className={`wsc-magnetic ${className}`}
      style={{ x, y }}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      whileTap={{ scale: 0.97 }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Coordinated staggered scroll reveal container (uses amount: "some" so tall blocks always reveal).
 */
export function StaggerGroup({ children, className = "", delay = 0 }) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: "some" }}
      variants={{
        hidden: {},
        visible: {
          transition: {
            delayChildren: delay,
            staggerChildren: 0.065,
          },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, className = "" }) {
  return (
    <motion.div
      className={className}
      variants={{
        hidden: { opacity: 0, y: 16, scale: 0.985 },
        visible: {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: { duration: 0.48, ease: COSMIC_EASE },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Scroll-linked parallax depth layer for floating hero visuals & ornaments.
 */
export function ParallaxFloat({ children, offset = 28, className = "" }) {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });
  const y = useTransform(scrollYProgress, [0, 1], [-offset, offset]);

  return (
    <motion.div ref={ref} style={{ y }} className={className}>
      {children}
    </motion.div>
  );
}

/**
 * Animated SVG orbital progress ring with glowing gradient stroke.
 */
export function OrbitalProgressRing({
  percent = 0,
  size = 92,
  stroke = 7,
  label = "",
  sublabel = "",
  tone = "cyan",
}) {
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const targetOffset = circ - (clamped / 100) * circ;
  const gradId = `wsc-ring-${tone}-${size}`;

  const stops =
    tone === "amber"
      ? ["#f59e0b", "#fcd34d"]
      : tone === "rose"
        ? ["#f43f5e", "#fda4af"]
        : tone === "violet"
          ? ["#7657ff", "#a594ff"]
          : ["#7657ff", "#398bff", "#00d6c9"];

  return (
    <div className="wsc-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            {stops.map((c, idx) => (
              <stop
                key={c}
                offset={`${(idx / Math.max(1, stops.length - 1)) * 100}%`}
                stopColor={c}
              />
            ))}
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="rgba(167, 178, 200, 0.14)"
          strokeWidth={stroke}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          initial={{ strokeDashoffset: circ }}
          animate={{ strokeDashoffset: targetOffset }}
          transition={{ duration: 0.95, ease: COSMIC_EASE }}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ filter: "drop-shadow(0 0 6px rgba(0, 214, 201, 0.35))" }}
        />
      </svg>
      <div className="wsc-ring__center">
        <span className="wsc-ring__val">{label || `${Math.round(clamped)}%`}</span>
        {sublabel && <span className="wsc-ring__sub">{sublabel}</span>}
      </div>
    </div>
  );
}

/**
 * Floating translucent 3D geometric CSS polyhedron ornament (lightweight ambient depth).
 */
export function FloatingGlassCube({ size = 42, className = "" }) {
  return (
    <div
      className={`wsc-cube-wrap ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <div className="wsc-cube" style={{ "--cube-size": `${size}px` }}>
        <span className="wsc-cube__face wsc-cube__front" />
        <span className="wsc-cube__face wsc-cube__back" />
        <span className="wsc-cube__face wsc-cube__left" />
        <span className="wsc-cube__face wsc-cube__right" />
        <span className="wsc-cube__face wsc-cube__top" />
        <span className="wsc-cube__face wsc-cube__bottom" />
      </div>
    </div>
  );
}
