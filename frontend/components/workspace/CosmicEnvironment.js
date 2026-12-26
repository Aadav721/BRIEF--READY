"use client";

import { useEffect, useRef } from "react";

/**
 * CosmicEnvironment — Deep space starfield, constellation neural graph,
 * volumetric nebula/aurora lights, perspective horizon grid, and film grain.
 *
 * STRICTLY mounted inside WorkspaceShell (authenticated pages only).
 * Automatically adapts to mobile density, pauses when hidden, caps DPR at 1.5,
 * and renders a calm static sky for prefers-reduced-motion users.
 */
export default function CosmicEnvironment({ variant = "default" }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const reducedMotion = mq.matches;

    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let stars = [];
    let nodes = [];
    let shootingStar = null;
    let nextShootAt = Date.now() + 5500;
    let pointerX = -9999;
    let pointerY = -9999;
    let scrollOffset = 0;

    const palette = [
      [118, 87, 255], // electric violet
      [57, 139, 255], // cosmic blue
      [0, 214, 201],  // quantum cyan
      [165, 148, 255], // soft lavender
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
      const starCount = isMobile ? 65 : 130;
      const nodeCount = isMobile ? 16 : 36;

      stars = Array.from({ length: starCount }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 1.4 + 0.35,
        depth: Math.random() * 0.65 + 0.15,
        baseAlpha: Math.random() * 0.55 + 0.18,
        phase: Math.random() * Math.PI * 2,
        twinkleSpeed: 0.008 + Math.random() * 0.022,
        tint: i % 5 === 0 ? [165, 148, 255] : i % 7 === 0 ? [110, 245, 235] : [226, 234, 255],
      }));

      nodes = Array.from({ length: nodeCount }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.22,
        vy: (Math.random() - 0.5) * 0.22,
        r: Math.random() * 1.6 + 0.9,
        alpha: Math.random() * 0.45 + 0.22,
        c: palette[i % palette.length],
      }));
    };

    const drawStatic = () => {
      ctx.clearRect(0, 0, width, height);
      for (const s of stars) {
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${s.tint[0]}, ${s.tint[1]}, ${s.tint[2]}, ${s.baseAlpha})`;
        ctx.fill();
      }
      for (const n of nodes) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${n.c[0]}, ${n.c[1]}, ${n.c[2]}, ${n.alpha * 0.6})`;
        ctx.fill();
      }
    };

    const onPointerMove = (e) => {
      pointerX = e.clientX;
      pointerY = e.clientY;
    };

    const onPointerLeave = () => {
      pointerX = -9999;
      pointerY = -9999;
    };

    const onScroll = () => {
      scrollOffset = window.scrollY || 0;
    };

    let t = 0;
    const render = () => {
      if (document.hidden) {
        rafId = window.requestAnimationFrame(render);
        return;
      }
      t += 1;
      ctx.clearRect(0, 0, width, height);

      // 1. Multi-depth twinkling starfield with gentle scroll parallax
      for (const s of stars) {
        const twinkle = 0.68 + 0.32 * Math.sin(t * s.twinkleSpeed + s.phase);
        const sy = ((s.y - scrollOffset * s.depth * 0.14) % height + height) % height;
        ctx.beginPath();
        ctx.arc(s.x, sy, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${s.tint[0]}, ${s.tint[1]}, ${s.tint[2]}, ${s.baseAlpha * twinkle})`;
        ctx.fill();
      }

      // 2. Interconnected ambient data constellation nodes
      const maxDist = width < 768 ? 96 : 138;
      for (let i = 0; i < nodes.length; i += 1) {
        const p = nodes[i];
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < -24) p.x = width + 24;
        if (p.x > width + 24) p.x = -24;
        if (p.y < -24) p.y = height + 24;
        if (p.y > height + 24) p.y = -24;

        // Subtle pointer tether on desktop
        if (width >= 768 && pointerX > 0) {
          const pdx = p.x - pointerX;
          const pdy = p.y - pointerY;
          const pd = Math.hypot(pdx, pdy);
          if (pd < 165) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(pointerX, pointerY);
            ctx.strokeStyle = `rgba(0, 214, 201, ${(1 - pd / 165) * 0.16})`;
            ctx.lineWidth = 0.75;
            ctx.stroke();
          }
        }

        // Pairwise subtle neural links
        for (let j = i + 1; j < nodes.length; j += 1) {
          const q = nodes[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const dist = Math.hypot(dx, dy);
          if (dist < maxDist) {
            const a = (1 - dist / maxDist) * 0.11;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = `rgba(${p.c[0]}, ${p.c[1]}, ${p.c[2]}, ${a})`;
            ctx.lineWidth = 0.65;
            ctx.stroke();
          }
        }

        // Soft glowing core dot
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${p.c[0]}, ${p.c[1]}, ${p.c[2]}, ${p.alpha})`;
        ctx.fill();
      }

      // 3. Occasional distant comet / telemetry streak (calm, subtle)
      const now = Date.now();
      if (!shootingStar && width >= 768 && now > nextShootAt) {
        shootingStar = {
          x: Math.random() * width * 0.7,
          y: Math.random() * height * 0.35,
          vx: 6.5 + Math.random() * 2.5,
          vy: 2.2 + Math.random() * 1.4,
          life: 1,
        };
        nextShootAt = now + 9000 + Math.random() * 9000;
      }

      if (shootingStar) {
        const s = shootingStar;
        s.x += s.vx;
        s.y += s.vy;
        s.life -= 0.018;
        if (s.life <= 0) {
          shootingStar = null;
        } else {
          const grad = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 14, s.y - s.vy * 14);
          grad.addColorStop(0, `rgba(110, 245, 235, ${s.life * 0.65})`);
          grad.addColorStop(0.5, `rgba(118, 87, 255, ${s.life * 0.25})`);
          grad.addColorStop(1, "rgba(118, 87, 255, 0)");
          ctx.beginPath();
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(s.x - s.vx * 14, s.y - s.vy * 14);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      }

      rafId = window.requestAnimationFrame(render);
    };

    resize();
    if (reducedMotion) {
      drawStatic();
    } else {
      render();
    }

    window.addEventListener("resize", resize, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave, { passive: true });

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [variant]);

  return (
    <div className={`wsc-backdrop wsc-backdrop--${variant}`} aria-hidden="true">
      <div className="wsc-nebula wsc-nebula--violet" />
      <div className="wsc-nebula wsc-nebula--blue" />
      <div className="wsc-nebula wsc-nebula--cyan" />
      <div className="wsc-horizon-grid" />
      <canvas ref={canvasRef} className="wsc-starfield-canvas" />
      <div className="wsc-vignette" />
      <div className="wsc-grain" />
    </div>
  );
}
