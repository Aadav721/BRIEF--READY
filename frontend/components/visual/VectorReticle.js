"use client";

import { useEffect, useState } from "react";

const WAYPOINTS = [
  { id: "home", label: "VECTOR // INTENT", left: "73%", top: "45%" },
  { id: "why", label: "VECTOR // THESIS", left: "36%", top: "52%" },
  { id: "discovery", label: "VECTOR // DISCOVERY", left: "64%", top: "46%" },
  { id: "features", label: "VECTOR // RESONANCE", left: "34%", top: "50%" },
  { id: "how-it-works", label: "VECTOR // PIPELINE", left: "66%", top: "54%" },
  { id: "modules", label: "VECTOR // PORTALS", left: "38%", top: "48%" },
  { id: "converge", label: "VECTOR // CONVERGENCE", left: "50%", top: "52%" },
];

export default function VectorReticle() {
  const [active, setActive] = useState(WAYPOINTS[0]);

  useEffect(() => {
    const update = () => {
      const midY = window.scrollY + window.innerHeight * 0.48;
      let current = WAYPOINTS[0];
      for (const wp of WAYPOINTS) {
        const el = document.getElementById(wp.id);
        if (el && el.offsetTop <= midY) {
          current = wp;
        }
      }
      setActive((prev) => (prev.id === current.id ? prev : current));
    };

    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <div
      className="cx-reticle"
      aria-hidden="true"
      style={{ left: active.left, top: active.top }}
    >
      <span className="cx-reticle__axis cx-reticle__axis--a" />
      <span className="cx-reticle__axis cx-reticle__axis--b" />
      <span className="cx-reticle__ring cx-reticle__ring--outer" />
      <span className="cx-reticle__ring cx-reticle__ring--inner" />
      <span className="cx-reticle__orbit">
        <span className="cx-reticle__sat" />
      </span>
      <span className="cx-reticle__core" />
      <span className="cx-reticle__label">{active.label}</span>
    </div>
  );
}
