"use client";

import { useEffect, useRef } from "react";

/**
 * OrbitalSculpture3D — Real-time perspective-projected 3D geometric sculpture engine.
 * Renders smoothly on HTML5 Canvas with DPR scaling, pointer-reactive 3D inertia,
 * depth-sorted translucent facets, gyroscopic orbital rings, and glowing satellite nodes.
 * Zero WebGL context exhaustion on mobile or route transitions.
 *
 * Variants:
 *  - "icosahedron" : Client Dashboard hero centerpiece (violet + blue + cyan crystal core)
 *  - "prism"       : Freelancer Dashboard hero centerpiece (nested octahedron + dual gyro rings)
 *  - "neural"      : AI Requirement Analysis & Input Studio (live interconnected nodes reacting to real counts/stage!)
 *  - "helix"       : Project execution & milestones (orbital timeline rings + glowing checkpoints)
 *  - "radar"       : Freelancer Discovery (sweeping orbital talent match sphere)
 */

const PHI = (1 + Math.sqrt(5)) / 2;

function createIcosahedron() {
  const rawVerts = [
    [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
    [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
    [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
  ];
  const verts = rawVerts.map(([x, y, z]) => {
    const len = Math.hypot(x, y, z);
    return [x / len, y / len, z / len];
  });
  const faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  const edgeSet = new Set();
  const edges = [];
  for (const [a, b, c] of faces) {
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = u < v ? `${u}-${v}` : `${v}-${u}`;
      if (!edgeSet.has(key)) {
        edgeSet.add(key);
        edges.push([u, v]);
      }
    }
  }
  return { verts, edges, faces };
}

function createNestedOctahedron() {
  const outer = [
    [1, 0, 0], [-1, 0, 0], [0, 1.25, 0], [0, -1.25, 0], [0, 0, 1], [0, 0, -1],
  ];
  const inner = outer.map(([x, y, z]) => [x * 0.56, y * 0.56, z * 0.56]);
  const verts = [...outer, ...inner];
  const baseFaces = [
    [0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0],
    [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5],
  ];
  const faces = [
    ...baseFaces,
    ...baseFaces.map(([a, b, c]) => [a + 6, b + 6, c + 6]),
  ];
  const edgeSet = new Set();
  const edges = [];
  for (const [a, b, c] of faces) {
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = u < v ? `${u}-${v}` : `${v}-${u}`;
      if (!edgeSet.has(key)) {
        edgeSet.add(key);
        edges.push([u, v]);
      }
    }
  }
  // Connect outer to inner corners for glass strut depth
  for (let i = 0; i < 6; i += 1) {
    edges.push([i, i + 6]);
  }
  return { verts, edges, faces: baseFaces };
}

function rotatePoint([x, y, z], rx, ry, rz = 0) {
  // X rotation
  const cosX = Math.cos(rx);
  const sinX = Math.sin(rx);
  const y1 = y * cosX - z * sinX;
  const z1 = y * sinX + z * cosX;
  // Y rotation
  const cosY = Math.cos(ry);
  const sinY = Math.sin(ry);
  const x2 = x * cosY + z1 * sinY;
  const z2 = -x * sinY + z1 * cosY;
  // Z rotation
  const cosZ = Math.cos(rz);
  const sinZ = Math.sin(rz);
  const x3 = x2 * cosZ - y1 * sinZ;
  const y3 = x2 * sinZ + y1 * cosZ;
  return [x3, y3, z2];
}

function project([x, y, z], cx, cy, scale, fov = 3.4) {
  const persp = fov / (fov + z);
  return {
    x: cx + x * scale * persp,
    y: cy + y * scale * persp,
    z,
    persp,
  };
}

function drawRing(ctx, cx, cy, radius, tiltX, tiltY, rotZ, scale, color, lineWidth = 1.15, dash = []) {
  ctx.save();
  ctx.beginPath();
  if (dash.length) ctx.setLineDash(dash);
  const steps = 72;
  for (let i = 0; i <= steps; i += 1) {
    const a = (i / steps) * Math.PI * 2;
    const pt = rotatePoint([Math.cos(a) * radius, Math.sin(a) * radius, 0], tiltX, tiltY, rotZ);
    const p = project(pt, cx, cy, scale);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
  ctx.restore();
}

export default function OrbitalSculpture3D({
  variant = "icosahedron",
  size = 290,
  className = "",
  confirmedCount = 0,
  unclearCount = 0,
  missingCount = 0,
  activeStage = -1,
  processing = false,
  label = "",
}) {
  const canvasRef = useRef(null);
  const stateRef = useRef({
    confirmedCount,
    unclearCount,
    missingCount,
    activeStage,
    processing,
  });

  useEffect(() => {
    stateRef.current = { confirmedCount, unclearCount, missingCount, activeStage, processing };
  }, [confirmedCount, unclearCount, missingCount, activeStage, processing]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const reduced = mq.matches;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(size * dpr);
    canvas.height = Math.floor(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = size / 2;
    const cy = size / 2;
    const baseScale = size * 0.255;

    const ico = createIcosahedron();
    const octa = createNestedOctahedron();

    // Seed neural nodes on a Fibonacci sphere
    const neuralCount = 18;
    const neuralNodes = Array.from({ length: neuralCount }, (_, i) => {
      const y = 1 - (i / (neuralCount - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = i * 2.399963229728653;
      const radius = 0.88 + (i % 3) * 0.16;
      return {
        pos: [Math.cos(theta) * r * radius, y * radius, Math.sin(theta) * r * radius],
        group: i % 3, // 0=confirmed(cyan), 1=unclear(amber), 2=missing(rose)
      };
    });

    const neuralEdges = [];
    for (let i = 0; i < neuralNodes.length; i += 1) {
      for (let j = i + 1; j < neuralNodes.length; j += 1) {
        const a = neuralNodes[i].pos;
        const b = neuralNodes[j].pos;
        const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        if (d < 1.15) neuralEdges.push([i, j]);
      }
    }

    let rafId = 0;
    let time = 0;
    let targetTiltX = 0;
    let targetTiltY = 0;
    let tiltX = 0;
    let tiltY = 0;

    const onPointerMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      const nx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
      const ny = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
      targetTiltY = Math.max(-1, Math.min(1, nx)) * 0.45;
      targetTiltX = Math.max(-1, Math.min(1, ny)) * -0.35;
    };

    const onPointerLeave = () => {
      targetTiltX = 0;
      targetTiltY = 0;
    };

    canvas.addEventListener("pointermove", onPointerMove, { passive: true });
    canvas.addEventListener("pointerleave", onPointerLeave, { passive: true });

    const drawCoreGlow = (pulse, colorA, colorB) => {
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, baseScale * (1.72 + pulse * 0.12));
      g.addColorStop(0, colorA);
      g.addColorStop(0.45, colorB);
      g.addColorStop(1, "rgba(8, 13, 26, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, baseScale * 1.9, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawFrame = (t) => {
      const { confirmedCount: cCount, unclearCount: uCount, missingCount: mCount, processing: isProc, activeStage: stage } =
        stateRef.current;

      ctx.clearRect(0, 0, size, size);
      tiltX += (targetTiltX - tiltX) * 0.08;
      tiltY += (targetTiltY - tiltY) * 0.08;

      const speedMult = isProc ? 2.4 : 1;
      const rx = 0.42 + Math.sin(t * 0.008 * speedMult) * 0.18 + tiltX;
      const ry = t * 0.009 * speedMult + tiltY;
      const pulse = Math.sin(t * 0.04 * speedMult);

      if (variant === "icosahedron" || variant === "prism") {
        const isPrism = variant === "prism";
        drawCoreGlow(
          pulse,
          isPrism ? "rgba(0, 214, 201, 0.28)" : "rgba(118, 87, 255, 0.32)",
          isPrism ? "rgba(57, 139, 255, 0.14)" : "rgba(0, 214, 201, 0.12)"
        );

        // Layered gyroscopic orbital rings
        drawRing(ctx, cx, cy, 1.48, 1.18 + tiltX * 0.4, 0.35 + tiltY * 0.3, t * 0.006, baseScale, "rgba(118, 87, 255, 0.38)", 1.25);
        drawRing(ctx, cx, cy, 1.66, -0.78 + tiltX * 0.25, 0.92, -t * 0.005, baseScale, "rgba(0, 214, 201, 0.32)", 1, [6, 8]);
        drawRing(ctx, cx, cy, 1.28, 1.45, -0.6 + tiltY * 0.4, t * 0.008, baseScale, "rgba(57, 139, 255, 0.28)", 0.95);

        const shape = isPrism ? octa : ico;
        const projVerts = shape.verts.map((v) => project(rotatePoint(v, rx, ry), cx, cy, baseScale));

        // Depth-sorted translucent glass facets
        const sortedFaces = shape.faces
          .map((f) => {
            const avgZ = (projVerts[f[0]].z + projVerts[f[1]].z + projVerts[f[2]].z) / 3;
            return { f, avgZ };
          })
          .sort((a, b) => b.avgZ - a.avgZ);

        for (const { f, avgZ } of sortedFaces) {
          const a = projVerts[f[0]];
          const b = projVerts[f[1]];
          const c = projVerts[f[2]];
          const shade = Math.max(0.03, Math.min(0.24, (1 - (avgZ + 1) / 2) * 0.22));
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.lineTo(c.x, c.y);
          ctx.closePath();
          ctx.fillStyle = isPrism
            ? `rgba(0, 214, 201, ${shade * 0.85})`
            : avgZ < 0
              ? `rgba(118, 87, 255, ${shade})`
              : `rgba(57, 139, 255, ${shade * 0.6})`;
          ctx.fill();
        }

        // Luminous metallic wireframe edges
        for (const [u, v] of shape.edges) {
          const p1 = projVerts[u];
          const p2 = projVerts[v];
          const depthAlpha = Math.max(0.18, Math.min(0.92, (1 - ((p1.z + p2.z) / 2 + 1.1) / 2.2) * 0.9));
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.strokeStyle = isPrism
            ? `rgba(110, 245, 235, ${depthAlpha})`
            : `rgba(165, 148, 255, ${depthAlpha})`;
          ctx.lineWidth = 1.05;
          ctx.stroke();
        }

        // Glowing vertex nodes
        for (const p of projVerts) {
          const r = 1.8 + p.persp * 1.4;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fillStyle = p.z < 0 ? "#6ef5eb" : "rgba(165, 148, 255, 0.72)";
          ctx.fill();
        }

        // Orbiting telemetry satellites
        const satellites = [
          { r: 1.48, tx: 1.18 + tiltX * 0.4, ty: 0.35 + tiltY * 0.3, speed: 0.018, color: "#6ef5eb", offset: 0 },
          { r: 1.66, tx: -0.78 + tiltX * 0.25, ty: 0.92, speed: -0.014, color: "#a594ff", offset: 2.1 },
          { r: 1.28, tx: 1.45, ty: -0.6 + tiltY * 0.4, speed: 0.022, color: "#7db4ff", offset: 4.2 },
        ];
        for (const sat of satellites) {
          const ang = t * sat.speed + sat.offset;
          const pt = project(rotatePoint([Math.cos(ang) * sat.r, Math.sin(ang) * sat.r, 0], sat.tx, sat.ty, t * 0.004), cx, cy, baseScale);
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 7.5, 0, Math.PI * 2);
          ctx.fillStyle = sat.color === "#6ef5eb" ? "rgba(0,214,201,0.22)" : sat.color === "#a594ff" ? "rgba(118,87,255,0.24)" : "rgba(57,139,255,0.22)";
          ctx.fill();
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2);
          ctx.fillStyle = sat.color;
          ctx.fill();
        }
      } else if (variant === "neural") {
        const total = cCount + uCount + mCount;
        drawCoreGlow(
          pulse,
          isProc ? "rgba(0, 214, 201, 0.34)" : "rgba(118, 87, 255, 0.26)",
          "rgba(57, 139, 255, 0.1)"
        );

        drawRing(ctx, cx, cy, 1.38, 1.05 + tiltX * 0.3, 0.45 + tiltY * 0.3, t * 0.005 * speedMult, baseScale, "rgba(0, 214, 201, 0.28)", 1, [4, 7]);
        drawRing(ctx, cx, cy, 1.56, -0.65, 1.1, -t * 0.004 * speedMult, baseScale, "rgba(118, 87, 255, 0.3)", 1.1);

        const groupColors = [
          [0, 214, 201],  // Confirmed — Cyan
          [245, 158, 11], // Unclear — Amber
          [244, 63, 94],  // Missing — Rose
        ];

        const proj = neuralNodes.map((n) => ({
          ...project(rotatePoint(n.pos, rx * 0.8, ry * 1.15), cx, cy, baseScale * 1.08),
          group: n.group,
        }));

        // Neural connections + traveling data pulse packets
        for (let i = 0; i < neuralEdges.length; i += 1) {
          const [u, v] = neuralEdges[i];
          const p1 = proj[u];
          const p2 = proj[v];
          const c = groupColors[p1.group];
          const avgDepth = (p1.z + p2.z) / 2;
          const alpha = Math.max(0.08, Math.min(0.45, (1 - (avgDepth + 1.2) / 2.4) * (isProc ? 0.52 : 0.32)));
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.strokeStyle = `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})`;
          ctx.lineWidth = isProc ? 1.15 : 0.85;
          ctx.stroke();

          if (i % (isProc ? 2 : 5) === 0) {
            const pct = ((t * (isProc ? 0.025 : 0.009) + i * 0.21) % 1);
            const px = p1.x + (p2.x - p1.x) * pct;
            const py = p1.y + (p2.y - p1.y) * pct;
            ctx.beginPath();
            ctx.arc(px, py, isProc ? 2.4 : 1.7, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${isProc ? 0.95 : 0.72})`;
            ctx.fill();
          }
        }

        // Core nucleus pulsing based on active stage or counts
        const nucleusR = (isProc ? 14 + stage * 3 : 12) + pulse * 2.5;
        const ng = ctx.createRadialGradient(cx, cy, 1, cx, cy, nucleusR * 2.1);
        ng.addColorStop(0, "rgba(255, 255, 255, 0.9)");
        ng.addColorStop(0.32, isProc ? "rgba(0, 214, 201, 0.75)" : "rgba(118, 87, 255, 0.65)");
        ng.addColorStop(1, "rgba(57, 139, 255, 0)");
        ctx.fillStyle = ng;
        ctx.beginPath();
        ctx.arc(cx, cy, nucleusR * 2.1, 0, Math.PI * 2);
        ctx.fill();

        // Weighted nodes (visually reflect real Confirmed / Unclear / Missing balance)
        for (const p of proj) {
          const c = groupColors[p.group];
          const weight =
            total === 0
              ? 1
              : p.group === 0
                ? 0.8 + (cCount / Math.max(1, total)) * 1.15
                : p.group === 1
                  ? 0.8 + (uCount / Math.max(1, total)) * 1.15
                  : 0.8 + (mCount / Math.max(1, total)) * 1.15;
          const rad = (2.1 + p.persp * 1.6) * weight;
          ctx.beginPath();
          ctx.arc(p.x, p.y, rad * 2.2, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${c[0]}, ${c[1]}, ${c[2]}, 0.16)`;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${c[0]}, ${c[1]}, ${c[2]}, 0.92)`;
          ctx.fill();
        }
      } else if (variant === "helix") {
        drawCoreGlow(pulse, "rgba(57, 139, 255, 0.28)", "rgba(118, 87, 255, 0.12)");
        const ptsA = [];
        const ptsB = [];
        const steps = 28;
        for (let i = 0; i < steps; i += 1) {
          const frac = i / (steps - 1);
          const y = (frac - 0.5) * 2.4;
          const ang = frac * Math.PI * 3.2 + t * 0.016;
          ptsA.push(project(rotatePoint([Math.cos(ang) * 0.72, y, Math.sin(ang) * 0.72], 0.18 + tiltX * 0.4, tiltY * 0.6), cx, cy, baseScale));
          ptsB.push(project(rotatePoint([Math.cos(ang + Math.PI) * 0.72, y, Math.sin(ang + Math.PI) * 0.72], 0.18 + tiltX * 0.4, tiltY * 0.6), cx, cy, baseScale));
        }

        // Rungs
        for (let i = 0; i < steps; i += 2) {
          ctx.beginPath();
          ctx.moveTo(ptsA[i].x, ptsA[i].y);
          ctx.lineTo(ptsB[i].x, ptsB[i].y);
          ctx.strokeStyle = "rgba(165, 148, 255, 0.28)";
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Strands
        const drawStrand = (pts, stroke) => {
          ctx.beginPath();
          pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 1.6;
          ctx.stroke();
          pts.forEach((p, idx) => {
            if (idx % 2 === 0) {
              ctx.beginPath();
              ctx.arc(p.x, p.y, 2 + p.persp * 1.4, 0, Math.PI * 2);
              ctx.fillStyle = stroke;
              ctx.fill();
            }
          });
        };
        drawStrand(ptsA, "#00d6c9");
        drawStrand(ptsB, "#a594ff");
      } else if (variant === "radar") {
        drawCoreGlow(pulse, "rgba(0, 214, 201, 0.22)", "rgba(57, 139, 255, 0.08)");
        const rMax = size * 0.38;
        for (let ring = 1; ring <= 4; ring += 1) {
          ctx.beginPath();
          ctx.arc(cx, cy, (rMax * ring) / 4, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(118, 87, 255, ${0.12 + ring * 0.05})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        // Crosshairs
        ctx.beginPath();
        ctx.moveTo(cx - rMax, cy);
        ctx.lineTo(cx + rMax, cy);
        ctx.moveTo(cx, cy - rMax);
        ctx.lineTo(cx, cy + rMax);
        ctx.strokeStyle = "rgba(167, 178, 200, 0.14)";
        ctx.stroke();

        // Rotating sweep arc
        const sweep = (t * 0.024) % (Math.PI * 2);
        const sweepGrad = ctx.createConicGradient(sweep, cx, cy);
        sweepGrad.addColorStop(0, "rgba(0, 214, 201, 0.28)");
        sweepGrad.addColorStop(0.18, "rgba(57, 139, 255, 0.06)");
        sweepGrad.addColorStop(0.25, "rgba(0, 214, 201, 0)");
        ctx.fillStyle = sweepGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, rMax, 0, Math.PI * 2);
        ctx.fill();

        // Pulsing beacon blips
        const blips = [
          { a: 0.7, d: 0.56, c: "#6ef5eb" },
          { a: 2.3, d: 0.78, c: "#a594ff" },
          { a: 3.9, d: 0.42, c: "#7db4ff" },
          { a: 5.2, d: 0.68, c: "#6ef5eb" },
          { a: 1.4, d: 0.85, c: "#a594ff" },
        ];
        for (const b of blips) {
          const bx = cx + Math.cos(b.a) * rMax * b.d;
          const by = cy + Math.sin(b.a) * rMax * b.d;
          const ping = (Math.sin(t * 0.05 + b.a * 2) + 1) / 2;
          ctx.beginPath();
          ctx.arc(bx, by, 4 + ping * 6, 0, Math.PI * 2);
          ctx.strokeStyle = b.c === "#6ef5eb" ? `rgba(110,245,235,${0.4 - ping * 0.35})` : `rgba(165,148,255,${0.4 - ping * 0.35})`;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(bx, by, 3, 0, Math.PI * 2);
          ctx.fillStyle = b.c;
          ctx.fill();
        }
      }
    };

    if (reduced) {
      drawFrame(42);
    } else {
      const loop = () => {
        if (!document.hidden) {
          time += 1;
          drawFrame(time);
        }
        rafId = window.requestAnimationFrame(loop);
      };
      loop();
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [variant, size]);

  return (
    <div
      className={`wsc-sculpture ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <canvas
        ref={canvasRef}
        className="wsc-sculpture__canvas"
        style={{ width: size, height: size }}
      />
      {label && <span className="wsc-sculpture__tag">{label}</span>}
    </div>
  );
}
