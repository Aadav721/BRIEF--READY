"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

const BOKEH_VERTEX = /* glsl */ `
  attribute vec3 aPos0;
  attribute vec3 aPos1;
  attribute vec3 aPos2;
  attribute vec3 aScatter;
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aPhase;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uMorph01;
  uniform float uMorph12;
  uniform float uScatterAmt;
  uniform float uBloom;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    // Smooth morph between 3 constellations with a transient scatter burst in between
    vec3 target = mix(aPos0, aPos1, uMorph01);
    target = mix(target, aPos2, uMorph12);
    target = mix(target, aScatter, uScatterAmt);

    // Hero bloom expands outward from center on load / replay
    vec3 pos = mix(vec3(0.0, 0.0, 0.0), target, uBloom);

    // Subtle organic breathing drift
    pos.x += sin(uTime * 0.45 + aPhase) * 0.06;
    pos.y += cos(uTime * 0.38 + aPhase * 1.3) * 0.06;

    vColor = aColor;
    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float dist = max(-mvPosition.z, 1.2);
    float twinkle = 0.72 + 0.28 * sin(uTime * 1.4 + aPhase * 2.1);
    vAlpha = twinkle * smoothstep(30.0, 4.5, dist) * clamp(uBloom * 1.15, 0.0, 1.0);
    gl_PointSize = clamp(aSize * uPixelRatio * (18.5 / dist), 1.6, 22.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const BOKEH_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;
    // Soft glowing circular bokeh star speck matching the Astra aesthetic
    float core = exp(-d * d * 7.2);
    float halo = pow(max(1.0 - d, 0.0), 2.3) * 0.55;
    float alpha = clamp(core + halo, 0.0, 1.0) * vAlpha;
    vec3 col = mix(vColor, vec3(1.0), core * 0.65);
    gl_FragColor = vec4(col, alpha);
  }
`;

const CORE_GLOW_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  uniform float uBloom;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float core = exp(-d * d * 6.5) * 0.78;
    float aura = exp(-d * d * 1.9) * 0.26;
    float alpha = clamp((core + aura) * uBloom, 0.0, 1.0);
    vec3 col = mix(vec3(0.45, 0.62, 0.85), vec3(1.0, 0.99, 0.97), core);
    gl_FragColor = vec4(col, alpha);
  }
`;

const SPRITE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Generates Constellation 0: 3D Cosmic Spiral Arms + Orbital Dust (BriefReady hero).
 */
function buildSpiralTargets(count) {
  const out = new Float32Array(count * 3);
  const arms = 4;
  for (let i = 0; i < count; i += 1) {
    if (i < count * 0.76) {
      const arm = i % arms;
      const t = Math.pow(Math.random(), 0.78);
      const r = 0.28 + t * 4.95;
      const spin = r * 1.08;
      const baseAngle = (arm / arms) * Math.PI * 2 + spin;
      const spread = (Math.random() - 0.5) * (0.28 + t * 0.42);
      const angle = baseAngle + spread;
      const z = (Math.random() - 0.5) * (0.65 + (1 - t) * 0.8);
      out[i * 3] = Math.cos(angle) * r;
      out[i * 3 + 1] = Math.sin(angle) * r * 0.96;
      out[i * 3 + 2] = z;
    } else {
      // Deep ambient field stars around the spiral
      out[i * 3] = (Math.random() - 0.5) * 26;
      out[i * 3 + 1] = (Math.random() - 0.5) * 18;
      out[i * 3 + 2] = (Math.random() - 0.5) * 18 - 4;
    }
  }
  return out;
}

/**
 * Generates Constellation 1: 3D Pointer / Precision Cursor Arrow Sculpture.
 */
function buildCursorTargets(count) {
  const out = new Float32Array(count * 3);
  // Classic clean cursor polygon in normalized coordinates
  const verts = [
    [-0.85, 2.35],
    [-0.85, -1.65],
    [0.08, -0.78],
    [0.72, -2.28],
    [1.32, -2.02],
    [0.68, -0.52],
    [1.92, -0.52],
  ];
  for (let i = 0; i < count; i += 1) {
    if (i < count * 0.7) {
      const seg = i % verts.length;
      const a = verts[seg];
      const b = verts[(seg + 1) % verts.length];
      const t = Math.random();
      const jitter = (Math.random() - 0.5) * 0.22;
      const x = a[0] + (b[0] - a[0]) * t + jitter;
      const y = a[1] + (b[1] - a[1]) * t + (Math.random() - 0.5) * 0.22;
      const depth = (Math.random() - 0.5) * 0.65;
      // Gently fill some interior points toward centroid
      const fill = Math.random() < 0.34 ? 0.45 + Math.random() * 0.45 : 1.0;
      out[i * 3] = x * fill + 0.12;
      out[i * 3 + 1] = y * fill + 0.2;
      out[i * 3 + 2] = depth;
    } else {
      out[i * 3] = (Math.random() - 0.5) * 26;
      out[i * 3 + 1] = (Math.random() - 0.5) * 18;
      out[i * 3 + 2] = (Math.random() - 0.5) * 16 - 4;
    }
  }
  return out;
}

/**
 * Generates Constellation 2: 3D Geometric Diamond-Prism Shield (verified brief emblem).
 */
function buildPrismTargets(count) {
  const out = new Float32Array(count * 3);
  const rings = 6;
  for (let i = 0; i < count; i += 1) {
    if (i < count * 0.74) {
      const layer = i % rings;
      const angle = Math.random() * Math.PI * 2;
      if (layer < 3) {
        // Interlocking diamond wireframe petals
        const rBase = 2.0 + layer * 0.68;
        const lobe = 0.72 + 0.28 * Math.cos(angle * 4);
        const r = rBase * lobe + (Math.random() - 0.5) * 0.18;
        out[i * 3] = Math.cos(angle) * r;
        out[i * 3 + 1] = Math.sin(angle) * r;
        out[i * 3 + 2] = Math.sin(angle * 2 + layer) * 0.75 + (Math.random() - 0.5) * 0.25;
      } else {
        // Outer orbital halo ring
        const r = 3.25 + (Math.random() - 0.5) * 0.45;
        const tilt = layer === 4 ? 0.65 : -0.58;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        out[i * 3] = x;
        out[i * 3 + 1] = y * Math.cos(tilt);
        out[i * 3 + 2] = y * Math.sin(tilt) + (Math.random() - 0.5) * 0.2;
      }
    } else {
      out[i * 3] = (Math.random() - 0.5) * 26;
      out[i * 3 + 1] = (Math.random() - 0.5) * 18;
      out[i * 3 + 2] = (Math.random() - 0.5) * 16 - 4;
    }
  }
  return out;
}

function buildScatterTargets(count) {
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const r = 3.2 + Math.random() * 8.5;
    out[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    out[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta) * 0.78;
    out[i * 3 + 2] = r * Math.cos(phi) - 2;
  }
  return out;
}

export default function CosmicScene3D({ variant = "hero" }) {
  const hostRef = useRef(null);
  const [fallback, setFallback] = useState(false);
  const isAuth = variant === "auth";

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setFallback(true);
      return undefined;
    }

    const getSize = () => ({
      w: Math.max(host.clientWidth || window.innerWidth, 1),
      h: Math.max(host.clientHeight || window.innerHeight, 1),
    });

    const initial = getSize();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(initial.w, initial.h, false);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.className = "cx-scene__canvas";
    host.innerHTML = "";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(46, initial.w / initial.h, 0.1, 80);
    camera.position.set(0, 0, isAuth ? 11.4 : 10.6);

    const masterGroup = new THREE.Group();
    const getBaseX = (w) => {
      if (isAuth) return 0;
      return w >= 1024 ? 1.55 : 0;
    };
    const getBaseScale = (w) => {
      if (isAuth) return w >= 768 ? 0.92 : 0.72;
      return w >= 1024 ? 1.0 : w >= 768 ? 0.85 : 0.66;
    };
    masterGroup.position.set(getBaseX(initial.w), 0, 0);
    masterGroup.scale.setScalar(getBaseScale(initial.w));
    scene.add(masterGroup);

    // 1. Central Soft White/Cool-Blue Core Bloom (NO garish pink/magenta!)
    const corePlaneGeo = new THREE.PlaneGeometry(4.4, 4.4);
    const corePlaneMat = new THREE.ShaderMaterial({
      uniforms: { uBloom: { value: prefersReducedMotion ? 1.0 : 0.0 } },
      vertexShader: SPRITE_VERTEX,
      fragmentShader: CORE_GLOW_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const corePlane = new THREE.Mesh(corePlaneGeo, corePlaneMat);
    corePlane.position.z = -0.35;
    masterGroup.add(corePlane);

    // 2. Subtle Dark-Gold Concentric Orbital Rings (nodding to IdeaEra's obsidian orb)
    const ringDefs = [
      { r: 2.35, tube: 0.011, color: 0xf59e0b, opacity: isAuth ? 0.2 : 0.28, rx: 1.24, ry: 0.3, rz: -0.18, speed: 0.09 },
      { r: 3.15, tube: 0.012, color: 0x64748b, opacity: isAuth ? 0.16 : 0.22, rx: 1.38, ry: -0.42, rz: 0.24, speed: -0.06 },
      { r: 3.9, tube: 0.008, color: 0x93c5fd, opacity: isAuth ? 0.1 : 0.16, rx: 1.15, ry: 0.56, rz: 0.1, speed: 0.045 },
    ];
    const rings = ringDefs.map((cfg) => {
      const geo = new THREE.TorusGeometry(cfg.r, cfg.tube, 12, 128);
      const mat = new THREE.MeshBasicMaterial({
        color: cfg.color,
        transparent: true,
        opacity: cfg.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.set(cfg.rx, cfg.ry, cfg.rz);
      masterGroup.add(mesh);
      return { mesh, baseOpacity: cfg.opacity, baseRz: cfg.rz, speed: cfg.speed };
    });

    // 3. Morphing 2,600-Star 3D Bokeh Particle System (Spiral ↔ Cursor ↔ Prism)
    const particleCount = isAuth ? 1100 : initial.w < 768 ? 1400 : 2600;
    const pos0 = buildSpiralTargets(particleCount);
    const pos1 = buildCursorTargets(particleCount);
    const pos2 = buildPrismTargets(particleCount);
    const scatter = buildScatterTargets(particleCount);

    const colors = new Float32Array(particleCount * 3);
    const sizes = new Float32Array(particleCount);
    const phases = new Float32Array(particleCount);

    // Astra palette: cool ice-blue, crisp starlight white, warm amber/peach
    const palette = [
      new THREE.Color("#dbeafe"),
      new THREE.Color("#93c5fd"),
      new THREE.Color("#ffffff"),
      new THREE.Color("#fdba74"),
      new THREE.Color("#f59e0b"),
    ];

    for (let i = 0; i < particleCount; i += 1) {
      const roll = Math.random();
      const c =
        roll < 0.36
          ? palette[0]
          : roll < 0.62
            ? palette[1]
            : roll < 0.78
              ? palette[2]
              : roll < 0.92
                ? palette[3]
                : palette[4];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
      sizes[i] = Math.random() < 0.08 ? 4.4 + Math.random() * 2.8 : 1.4 + Math.random() * 2.4;
      phases[i] = Math.random() * Math.PI * 2;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(pos0, 3));
    starGeo.setAttribute("aPos0", new THREE.BufferAttribute(pos0, 3));
    starGeo.setAttribute("aPos1", new THREE.BufferAttribute(pos1, 3));
    starGeo.setAttribute("aPos2", new THREE.BufferAttribute(pos2, 3));
    starGeo.setAttribute("aScatter", new THREE.BufferAttribute(scatter, 3));
    starGeo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    starGeo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    starGeo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));

    const starMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
        uMorph01: { value: 0 },
        uMorph12: { value: 0 },
        uScatterAmt: { value: 0 },
        uBloom: { value: prefersReducedMotion ? 1.0 : 0.0 },
      },
      vertexShader: BOKEH_VERTEX,
      fragmentShader: BOKEH_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const starPoints = new THREE.Points(starGeo, starMat);
    masterGroup.add(starPoints);

    // Interactive state: pointer parallax + click-drag/arrow rotation + scroll morph + bloom replay
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const drag = { active: false, lastX: 0, lastY: 0, rotX: 0, rotY: 0, velX: 0, velY: 0 };
    let scrollTarget = 0;
    let scrollSmooth = 0;
    let bloomStart = performance.now();

    const onPointerMove = (e) => {
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
      if (drag.active) {
        const dx = e.clientX - drag.lastX;
        const dy = e.clientY - drag.lastY;
        drag.velY = dx * 0.0065;
        drag.velX = dy * 0.005;
        drag.rotY += drag.velY;
        drag.rotX += drag.velX;
        drag.lastX = e.clientX;
        drag.lastY = e.clientY;
      }
    };

    const onPointerDown = (e) => {
      if (isAuth) return;
      // Ignore interactive controls so clicking buttons/links never triggers dragging
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === "a" || tag === "button" || tag === "input" || tag === "textarea" || tag === "select") {
        return;
      }
      drag.active = true;
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
    };

    const onPointerUp = () => {
      drag.active = false;
    };

    const onKeyDown = (e) => {
      if (isAuth) return;
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (e.key === "ArrowLeft") drag.velY -= 0.04;
      if (e.key === "ArrowRight") drag.velY += 0.04;
      if (e.key === "ArrowUp") drag.velX -= 0.035;
      if (e.key === "ArrowDown") drag.velX += 0.035;
    };

    const onScroll = () => {
      const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
      scrollTarget = Math.min(Math.max(window.scrollY / maxScroll, 0), 1);
    };

    const onReplay = () => {
      bloomStart = performance.now();
      drag.rotX = 0;
      drag.rotY = 0;
      drag.velX = 0;
      drag.velY = 0;
    };

    const onResize = () => {
      const s = getSize();
      camera.aspect = s.w / s.h;
      camera.updateProjectionMatrix();
      renderer.setSize(s.w, s.h, false);
      masterGroup.position.x = getBaseX(s.w);
      masterGroup.scale.setScalar(getBaseScale(s.w));
    };

    const onContextLost = (e) => {
      e.preventDefault();
      setFallback(true);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    window.addEventListener("briefready:replay-cosmic", onReplay);
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);
    onScroll();

    let rafId = 0;
    const clock = new THREE.Clock();

    const renderFrame = (elapsed, nowMs) => {
      pointer.x += (pointer.tx - pointer.x) * 0.045;
      pointer.y += (pointer.ty - pointer.y) * 0.045;
      scrollSmooth += (scrollTarget - scrollSmooth) * 0.055;

      if (!drag.active) {
        drag.rotY += drag.velY;
        drag.rotX += drag.velX;
        drag.velX *= 0.92;
        drag.velY *= 0.92;
      }

      const bloomRaw = prefersReducedMotion ? 1.0 : Math.min((nowMs - bloomStart) / 2100, 1.0);
      const bloom = 1 - Math.pow(1 - bloomRaw, 3);

      // Scroll-driven 3-stage Astra constellation morphs (strictly hero variant)
      let morph01 = 0;
      let morph12 = 0;
      let scatterAmt = 0;
      if (!isAuth) {
        morph01 = smoothstep(0.18, 0.42, scrollSmooth);
        morph12 = smoothstep(0.56, 0.78, scrollSmooth);
        const burstA = Math.sin(smoothstep(0.14, 0.46, scrollSmooth) * Math.PI) * 0.58;
        const burstB = Math.sin(smoothstep(0.52, 0.82, scrollSmooth) * Math.PI) * 0.54;
        scatterAmt = Math.max(burstA, burstB);
      }

      starMat.uniforms.uTime.value = elapsed;
      starMat.uniforms.uMorph01.value = morph01;
      starMat.uniforms.uMorph12.value = morph12;
      starMat.uniforms.uScatterAmt.value = scatterAmt;
      starMat.uniforms.uBloom.value = bloom;

      // Core glow & orbital rings gently dissolve as user scrolls into Cursor & Prism constellations
      const coreFade = isAuth ? 0.55 : Math.max(0.12, 1.0 - smoothstep(0.05, 0.34, scrollSmooth));
      corePlaneMat.uniforms.uBloom.value = bloom * coreFade;
      rings.forEach((r) => {
        r.mesh.rotation.z = r.baseRz + elapsed * r.speed;
        r.mesh.material.opacity = r.baseOpacity * (isAuth ? 1 : Math.max(0.28, coreFade));
      });

      // Gently slide sculpture horizontally across sections for editorial balance
      const s = getSize();
      const baseX = getBaseX(s.w);
      const shiftX = isAuth
        ? 0
        : s.w >= 1024
          ? baseX * (1 - morph01 * 1.55 + morph12 * 1.15)
          : 0;
      masterGroup.position.x = shiftX;
      masterGroup.position.y = pointer.y * -0.14;

      // Combine slow orbital drift + pointer parallax + interactive drag/arrow rotation
      masterGroup.rotation.y = elapsed * (isAuth ? 0.032 : 0.055) + pointer.x * 0.22 + drag.rotY;
      masterGroup.rotation.x = pointer.y * 0.14 + drag.rotX;

      renderer.render(scene, camera);
    };

    if (prefersReducedMotion) {
      renderFrame(1.5, performance.now() + 3000);
    } else {
      const animate = () => {
        rafId = window.requestAnimationFrame(animate);
        if (document.hidden) return;
        renderFrame(clock.getElapsedTime(), performance.now());
      };
      animate();
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("briefready:replay-cosmic", onReplay);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [isAuth]);

  return (
    <div className={`cx-scene ${isAuth ? "cx-scene--auth" : ""}`} aria-hidden="true">
      <div className="cx-scene__fallback" />
      <div className="cx-scene__ambient" />
      {!fallback && <div ref={hostRef} className="cx-scene__mount" />}
      <div className="cx-scene__scrim" />
      <div className="cx-scene__vignette" />
    </div>
  );
}
