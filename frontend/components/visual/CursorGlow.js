"use client";

import { useEffect, useRef } from "react";

/**
 * Subtle spring-smoothed cursor-following ambient spotlight + per-card radial hover sheen.
 * Automatically disabled on touch devices and when prefers-reduced-motion is active.
 */
export default function CursorGlow() {
  const glowRef = useRef(null);

  useEffect(() => {
    const glow = glowRef.current;
    if (!glow) return undefined;

    const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (coarse || reduced) return undefined;

    let x = window.innerWidth / 2;
    let y = window.innerHeight / 2;
    let tx = x;
    let ty = y;
    let visible = false;
    let rafId = 0;

    const onMove = (e) => {
      tx = e.clientX;
      ty = e.clientY;
      if (!visible) {
        visible = true;
        glow.style.opacity = "1";
      }

      // Feed cursor coordinates into any hovered glass card for subtle edge sheen
      const card = e.target?.closest?.(".cx-spotlight");
      if (card) {
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
        card.style.setProperty("--my", `${e.clientY - rect.top}px`);
      }
    };

    const onLeave = () => {
      visible = false;
      glow.style.opacity = "0";
    };

    const tick = () => {
      rafId = window.requestAnimationFrame(tick);
      if (document.hidden) return;
      x += (tx - x) * 0.1;
      y += (ty - y) * 0.1;
      glow.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    tick();

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return <div ref={glowRef} className="cx-cursor-glow" aria-hidden="true" />;
}
