"use client";

import { useEffect, useRef } from "react";

/**
 * Lightweight cosmic particle & connected data-node canvas + volumetric aurora orbs.
 * Caps DPR, reduces density on mobile, pauses when tab is hidden, and disables animation
 * for prefers-reduced-motion users.
 */
export default function CosmicBackdrop({ intensity = "full" }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) return undefined;

    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let particles = [];
    let pointerX = -9999;
    let pointerY = -9999;
    const isSubtle = intensity === "subtle";

    const palette = [
      [118, 87, 255], // violet #7657FF
      [57, 139, 255], // blue #398BFF
      [0, 214, 201],  // cyan #00D6C9
    ];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const isMobile = width < 768;
      const baseCount = isSubtle ? (isMobile ? 16 : 30) : isMobile ? 22 : 52;
      particles = Array.from({ length: baseCount }, (_, idx) => {
        const color = palette[idx % palette.length];
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * (isSubtle ? 0.16 : 0.28),
          vy: (Math.random() - 0.5) * (isSubtle ? 0.16 : 0.28),
          r: Math.random() * 1.6 + 0.8,
          a: Math.random() * 0.45 + 0.22,
          c: color,
        };
      });
    };

    const onPointerMove = (e) => {
      pointerX = e.clientX;
      pointerY = e.clientY;
    };

    const onPointerLeave = () => {
      pointerX = -9999;
      pointerY = -9999;
    };

    const draw = () => {
      if (document.hidden) {
        rafId = window.requestAnimationFrame(draw);
        return;
      }

      ctx.clearRect(0, 0, width, height);
      const maxDist = width < 768 ? 92 : 128;

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;

        if (p.x < -20) p.x = width + 20;
        if (p.x > width + 20) p.x = -20;
        if (p.y < -20) p.y = height + 20;
        if (p.y > height + 20) p.y = -20;

        // Faint pointer tether for interactive depth on desktop
        if (!isSubtle && width >= 768) {
          const pdx = p.x - pointerX;
          const pdy = p.y - pointerY;
          const pd = Math.hypot(pdx, pdy);
          if (pd < 150) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(pointerX, pointerY);
            ctx.strokeStyle = `rgba(0, 214, 201, ${(1 - pd / 150) * 0.16})`;
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }

        // Particle-to-particle neural links
        for (let j = i + 1; j < particles.length; j += 1) {
          const q = particles[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const dist = Math.hypot(dx, dy);
          if (dist < maxDist) {
            const alpha = (1 - dist / maxDist) * (isSubtle ? 0.08 : 0.15);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = `rgba(${p.c[0]}, ${p.c[1]}, ${p.c[2]}, ${alpha})`;
            ctx.lineWidth = 0.7;
            ctx.stroke();
          }
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${p.c[0]}, ${p.c[1]}, ${p.c[2]}, ${isSubtle ? p.a * 0.6 : p.a})`;
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(draw);
    };

    resize();
    draw();

    window.addEventListener("resize", resize, { passive: true });
    if (!isSubtle) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("pointerleave", onPointerLeave, { passive: true });
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [intensity]);

  return (
    <div className={`br-backdrop ${intensity === "subtle" ? "br-backdrop--subtle" : ""}`} aria-hidden="true">
      <div className="br-aurora br-aurora--violet" />
      <div className="br-aurora br-aurora--blue" />
      <div className="br-aurora br-aurora--cyan" />
      <div className="br-grid-overlay" />
      <canvas ref={canvasRef} className="br-particle-canvas" />
      <div className="br-noise-overlay" />
    </div>
  );
}
