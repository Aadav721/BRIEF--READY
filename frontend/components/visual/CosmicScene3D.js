"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

const CORE_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewPosition = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const CORE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCoreColor;
  uniform vec3 uAmberRim;
  uniform vec3 uIndigoRim;
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying vec2 vUv;

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPosition);
    float ndotv = clamp(dot(normal, viewDir), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.35);
    float rimTight = pow(1.0 - ndotv, 4.5);

    // Subtle internal warm caustic shimmer
    float wave = 0.5 + 0.5 * sin(vUv.x * 18.0 + uTime * 0.55) * cos(vUv.y * 14.0 - uTime * 0.4);
    float swirl = 0.5 + 0.5 * sin((vUv.y * 10.0 - vUv.x * 6.0) + uTime * 0.35);

    vec3 base = mix(uCoreColor, uAmberRim * 0.48, 0.22 * wave + 0.14 * swirl);
    vec3 warmSide = mix(uAmberRim, uIndigoRim, smoothstep(-0.35, 0.85, normal.x) * 0.52);
    vec3 color = base + warmSide * (fresnel * 1.15) + vec3(1.0, 0.96, 0.85) * (rimTight * 0.9);
    float alpha = mix(0.92, 0.98, fresnel);

    gl_FragColor = vec4(color, alpha);
  }
`;

const HALO_FRAGMENT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  uniform vec3 uGlowColor;
  uniform float uIntensity;

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPosition);
    float intensity = pow(0.66 - dot(normal, viewDir), 3.1);
    float clamped = clamp(intensity * uIntensity, 0.0, 1.0);
    gl_FragColor = vec4(uGlowColor, clamped);
  }
`;

const STAR_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float dist = max(-mvPosition.z, 1.0);
    float twinkle = 0.72 + 0.28 * sin(uTime * 1.15 + aPhase);
    vAlpha = twinkle * smoothstep(26.0, 5.0, dist);
    gl_PointSize = clamp(aSize * uPixelRatio * (16.0 / dist), 1.4, 9.5);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const STAR_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    // Crisp soft-square pixel fleck matching the cosmic telemetry aesthetic
    vec2 p = abs(gl_PointCoord - 0.5) * 2.0;
    float box = max(p.x, p.y);
    float core = 1.0 - smoothstep(0.42, 0.98, box);
    float halo = (1.0 - smoothstep(0.0, 1.0, length(p))) * 0.42;
    float alpha = clamp(core + halo, 0.0, 1.0) * vAlpha;
    if (alpha < 0.02) discard;
    gl_FragColor = vec4(vColor, alpha);
  }
`;

function createFloatingCard(width, height, borderHex, fillHex) {
  const group = new THREE.Group();
  const planeGeo = new THREE.PlaneGeometry(width, height);
  const planeMat = new THREE.MeshBasicMaterial({
    color: fillHex,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(planeGeo, planeMat);
  group.add(mesh);

  const edges = new THREE.EdgesGeometry(planeGeo);
  const lineMat = new THREE.LineBasicMaterial({
    color: borderHex,
    transparent: true,
    opacity: 0.72,
  });
  const border = new THREE.LineSegments(edges, lineMat);
  group.add(border);

  // Subtle mock text rules inside each floating dossier frame
  const rulePositions = [];
  for (let i = 0; i < 3; i += 1) {
    const y = height * 0.22 - i * (height * 0.18);
    const w = width * (i === 0 ? 0.52 : i === 1 ? 0.72 : 0.44);
    rulePositions.push(-width * 0.36, y, 0.01, -width * 0.36 + w, y, 0.01);
  }
  const ruleGeo = new THREE.BufferGeometry();
  ruleGeo.setAttribute("position", new THREE.Float32BufferAttribute(rulePositions, 3));
  const ruleMat = new THREE.LineBasicMaterial({
    color: borderHex,
    transparent: true,
    opacity: 0.45,
  });
  group.add(new THREE.LineSegments(ruleGeo, ruleMat));

  return group;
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
    camera.position.set(0, 0, isAuth ? 11.2 : 9.4);

    // Master hero assembly positioned slightly right on desktop hero for clean headline clearance
    const orbGroup = new THREE.Group();
    const getBaseX = (w) => {
      if (isAuth) return 0;
      return w >= 1024 ? 2.15 : w >= 768 ? 1.15 : 0;
    };
    const getBaseScale = (w) => {
      if (isAuth) return w >= 768 ? 1.0 : 0.78;
      return w >= 1024 ? 1.08 : w >= 768 ? 0.92 : 0.72;
    };
    orbGroup.position.set(getBaseX(initial.w), isAuth ? 0.15 : 0.1, 0);
    orbGroup.scale.setScalar(getBaseScale(initial.w));
    scene.add(orbGroup);

    // 1. Central Golden-Amber Glass Core Sphere
    const coreGeo = new THREE.SphereGeometry(1.55, 64, 64);
    const coreMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uCoreColor: { value: new THREE.Color("#070913") },
        uAmberRim: { value: new THREE.Color("#fbbf24") },
        uIndigoRim: { value: new THREE.Color("#818cf8") },
      },
      vertexShader: CORE_VERTEX,
      fragmentShader: CORE_FRAGMENT,
      transparent: true,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    orbGroup.add(coreMesh);

    // Outer ambient glow shell
    const haloGeo = new THREE.SphereGeometry(2.15, 48, 48);
    const haloMat = new THREE.ShaderMaterial({
      uniforms: {
        uGlowColor: { value: new THREE.Color("#f59e0b") },
        uIntensity: { value: isAuth ? 0.75 : 1.12 },
      },
      vertexShader: CORE_VERTEX,
      fragmentShader: HALO_FRAGMENT,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    orbGroup.add(haloMesh);

    // Faint cool indigo secondary aura
    const indigoHaloGeo = new THREE.SphereGeometry(2.55, 36, 36);
    const indigoHaloMat = new THREE.ShaderMaterial({
      uniforms: {
        uGlowColor: { value: new THREE.Color("#6366f1") },
        uIntensity: { value: isAuth ? 0.36 : 0.42 },
      },
      vertexShader: CORE_VERTEX,
      fragmentShader: HALO_FRAGMENT,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
    });
    orbGroup.add(new THREE.Mesh(indigoHaloGeo, indigoHaloMat));

    // 2. Concentric Tilted Orbital Rings
    const ringConfigs = [
      { radius: 2.35, tube: 0.022, color: 0xfbbf24, opacity: 0.62, rx: 1.24, ry: 0.32, rz: -0.18, speed: 0.12 },
      { radius: 2.85, tube: 0.032, color: 0x1e293b, opacity: 0.78, rx: 1.38, ry: -0.45, rz: 0.25, speed: -0.09 },
      { radius: 3.35, tube: 0.015, color: 0xfde68a, opacity: 0.42, rx: 1.12, ry: 0.64, rz: 0.12, speed: 0.065 },
      { radius: 3.85, tube: 0.011, color: 0x818cf8, opacity: 0.32, rx: 1.52, ry: -0.22, rz: -0.42, speed: -0.05 },
    ];
    const rings = ringConfigs.map((cfg) => {
      const geo = new THREE.TorusGeometry(cfg.radius, cfg.tube, 18, 140);
      const mat = new THREE.MeshBasicMaterial({
        color: cfg.color,
        transparent: true,
        opacity: cfg.opacity,
        blending: cfg.color === 0x1e293b ? THREE.NormalBlending : THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.set(cfg.rx, cfg.ry, cfg.rz);
      orbGroup.add(mesh);
      return { mesh, speed: cfg.speed, baseRz: cfg.rz };
    });

    // 3. Swirling Golden Orbital Light Trails (particle stream hugging the main orbital plane)
    const trailCount = isAuth ? 280 : 420;
    const trailPos = new Float32Array(trailCount * 3);
    const trailCol = new Float32Array(trailCount * 3);
    const trailSize = new Float32Array(trailCount);
    const trailPhase = new Float32Array(trailCount);
    const goldColor = new THREE.Color("#fcd34d");
    const whiteColor = new THREE.Color("#ffffff");
    const amberColor = new THREE.Color("#f59e0b");

    for (let i = 0; i < trailCount; i += 1) {
      const angle = (i / trailCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.12;
      const radius = 2.2 + Math.random() * 1.45;
      const spreadY = (Math.random() - 0.5) * 0.45;
      trailPos[i * 3] = Math.cos(angle) * radius;
      trailPos[i * 3 + 1] = spreadY;
      trailPos[i * 3 + 2] = Math.sin(angle) * radius;
      const c = i % 5 === 0 ? whiteColor : i % 2 === 0 ? goldColor : amberColor;
      trailCol[i * 3] = c.r;
      trailCol[i * 3 + 1] = c.g;
      trailCol[i * 3 + 2] = c.b;
      trailSize[i] = 1.6 + Math.random() * 2.4;
      trailPhase[i] = Math.random() * Math.PI * 2;
    }

    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPos, 3));
    trailGeo.setAttribute("aColor", new THREE.BufferAttribute(trailCol, 3));
    trailGeo.setAttribute("aSize", new THREE.BufferAttribute(trailSize, 1));
    trailGeo.setAttribute("aPhase", new THREE.BufferAttribute(trailPhase, 1));
    const trailMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: dpr } },
      vertexShader: STAR_VERTEX,
      fragmentShader: STAR_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const trailPoints = new THREE.Points(trailGeo, trailMat);
    trailPoints.rotation.set(0.32, 0.2, -0.24);
    orbGroup.add(trailPoints);

    // 4. Floating Tilted Glass Brief Cards (BriefReady motif: Confirmed / Unclear / Missing)
    const cardSpecs = [
      { pos: [-2.85, 1.38, 1.15], rot: [0.16, 0.42, -0.09], w: 1.18, h: 0.78, border: 0x34d399, fill: 0x064e3b },
      { pos: [2.75, 1.1, 0.75], rot: [-0.14, -0.46, 0.08], w: 1.12, h: 0.74, border: 0xfbbf24, fill: 0x78350f },
      { pos: [2.55, -1.52, 1.28], rot: [0.12, -0.35, -0.06], w: 1.05, h: 0.68, border: 0xfb7185, fill: 0x881337 },
      { pos: [-2.5, -1.32, 0.85], rot: [-0.12, 0.38, 0.05], w: 1.02, h: 0.66, border: 0x818cf8, fill: 0x1e1b4b },
    ];
    const floatingCards = cardSpecs.map((spec, idx) => {
      const card = createFloatingCard(spec.w, spec.h, spec.border, spec.fill);
      card.position.set(...spec.pos);
      card.rotation.set(...spec.rot);
      orbGroup.add(card);
      return { card, baseY: spec.pos[1], baseRotY: spec.rot[1], phase: idx * 1.45 };
    });

    // 5. Full-Viewport 3D Drifting Starfield / Pixel Flecks
    const starCount = isAuth ? 900 : 1450;
    const starPos = new Float32Array(starCount * 3);
    const starCol = new Float32Array(starCount * 3);
    const starSize = new Float32Array(starCount);
    const starPhase = new Float32Array(starCount);
    const iceBlue = new THREE.Color("#93c5fd");

    for (let i = 0; i < starCount; i += 1) {
      starPos[i * 3] = (Math.random() - 0.5) * 34;
      starPos[i * 3 + 1] = (Math.random() - 0.5) * 24;
      starPos[i * 3 + 2] = (Math.random() - 0.5) * 26 - 3;

      const pick = Math.random();
      const c = pick < 0.62 ? whiteColor : pick < 0.86 ? goldColor : iceBlue;
      starCol[i * 3] = c.r;
      starCol[i * 3 + 1] = c.g;
      starCol[i * 3 + 2] = c.b;

      starSize[i] = Math.random() < 0.12 ? 3.2 + Math.random() * 2.4 : 1.3 + Math.random() * 1.9;
      starPhase[i] = Math.random() * Math.PI * 2;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute("aColor", new THREE.BufferAttribute(starCol, 3));
    starGeo.setAttribute("aSize", new THREE.BufferAttribute(starSize, 1));
    starGeo.setAttribute("aPhase", new THREE.BufferAttribute(starPhase, 1));
    const starMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: dpr } },
      vertexShader: STAR_VERTEX,
      fragmentShader: STAR_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const starField = new THREE.Points(starGeo, starMat);
    scene.add(starField);

    // Interactive state
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    let scrollTarget = 0;
    let scrollSmooth = 0;

    const onPointerMove = (e) => {
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
    };

    const onScroll = () => {
      const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
      scrollTarget = Math.min(Math.max(window.scrollY / maxScroll, 0), 1);
    };

    const onResize = () => {
      const s = getSize();
      camera.aspect = s.w / s.h;
      camera.updateProjectionMatrix();
      renderer.setSize(s.w, s.h, false);
      orbGroup.position.x = getBaseX(s.w);
      orbGroup.scale.setScalar(getBaseScale(s.w));
    };

    const onContextLost = (e) => {
      e.preventDefault();
      setFallback(true);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);
    onScroll();

    let rafId = 0;
    const clock = new THREE.Clock();

    const renderFrame = (elapsed) => {
      coreMat.uniforms.uTime.value = elapsed;
      trailMat.uniforms.uTime.value = elapsed;
      starMat.uniforms.uTime.value = elapsed;

      pointer.x += (pointer.tx - pointer.x) * 0.045;
      pointer.y += (pointer.ty - pointer.y) * 0.045;
      scrollSmooth += (scrollTarget - scrollSmooth) * 0.06;

      // Subtle mouse parallax + scroll fade-back on hero
      const heroScrollFactor = isAuth ? 0 : Math.min(scrollSmooth * 2.2, 1);
      orbGroup.rotation.y = pointer.x * 0.28 + elapsed * 0.07;
      orbGroup.rotation.x = pointer.y * 0.16 + heroScrollFactor * 0.25;
      orbGroup.position.y = (isAuth ? 0.15 : 0.1) + heroScrollFactor * 1.45 - pointer.y * 0.18;
      orbGroup.position.z = -heroScrollFactor * 4.4;

      const s = getSize();
      const baseScale = getBaseScale(s.w);
      const shrink = isAuth ? 1 : 1 - heroScrollFactor * 0.34;
      orbGroup.scale.setScalar(baseScale * shrink);

      rings.forEach((r) => {
        r.mesh.rotation.z = r.baseRz + elapsed * r.speed;
      });
      trailPoints.rotation.y = elapsed * 0.09;

      floatingCards.forEach((fc) => {
        fc.card.position.y = fc.baseY + Math.sin(elapsed * 0.8 + fc.phase) * 0.12;
        fc.card.rotation.y = fc.baseRotY + Math.cos(elapsed * 0.55 + fc.phase) * 0.07;
      });

      // Gentle starfield drift & depth parallax
      starField.rotation.y = elapsed * 0.018 + pointer.x * 0.06;
      starField.rotation.x = pointer.y * 0.04 - scrollSmooth * 0.32;
      starField.position.y = scrollSmooth * 1.6;

      renderer.render(scene, camera);
    };

    if (prefersReducedMotion) {
      renderFrame(1.5);
    } else {
      const animate = () => {
        rafId = window.requestAnimationFrame(animate);
        if (document.hidden) return;
        renderFrame(clock.getElapsedTime());
      };
      animate();
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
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
      {!fallback && <div ref={hostRef} className="cx-scene__mount" />}
      <div className="cx-scene__scrim" />
      <div className="cx-scene__vignette" />
    </div>
  );
}
