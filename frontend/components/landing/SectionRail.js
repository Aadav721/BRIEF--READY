"use client";

import { useEffect, useState } from "react";

const RAIL_SECTIONS = [
  { id: "home", num: "01", label: "INTRO" },
  { id: "problem", num: "02", label: "PROBLEM" },
  { id: "solution", num: "03", label: "SOLUTION" },
  { id: "intelligence", num: "04", label: "AI INTEL" },
  { id: "how-it-works", num: "05", label: "WORKFLOW" },
  { id: "showcase", num: "06", label: "PRODUCT" },
  { id: "discovery", num: "07", label: "TALENT" },
  { id: "management", num: "08", label: "EXECUTE" },
  { id: "why", num: "09", label: "TRUST" },
];

/**
 * Right-edge desktop narrative progress rail showing current scroll chapter.
 * Uses deterministic bounding-rect tracking so tall sections and anchor jumps
 * always highlight accurately. Hidden below 1280px.
 */
export default function SectionRail() {
  const [activeId, setActiveId] = useState("home");

  useEffect(() => {
    let rafId = 0;

    const updateActive = () => {
      rafId = 0;
      const triggerY = window.innerHeight * 0.42;
      let current = RAIL_SECTIONS[0].id;

      for (const sec of RAIL_SECTIONS) {
        const el = document.getElementById(sec.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= triggerY) {
          current = sec.id;
        }
      }

      // When scrolled near the very bottom, activate the final section
      const nearBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 40;
      if (nearBottom) {
        current = RAIL_SECTIONS[RAIL_SECTIONS.length - 1].id;
      }

      setActiveId((prev) => (prev === current ? prev : current));
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(updateActive);
    };

    updateActive();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    window.addEventListener("hashchange", schedule);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("hashchange", schedule);
    };
  }, []);

  return (
    <nav className="br-rail" aria-label="Page sections">
      {RAIL_SECTIONS.map((sec) => {
        const isActive = activeId === sec.id;
        return (
          <a
            key={sec.id}
            href={`#${sec.id}`}
            onClick={() => setActiveId(sec.id)}
            className={`br-rail__item ${isActive ? "is-active" : ""}`}
            aria-current={isActive ? "true" : undefined}
          >
            <span className="br-rail__label">
              {sec.num} / {sec.label}
            </span>
            <span className="br-rail__dot" aria-hidden="true" />
          </a>
        );
      })}
    </nav>
  );
}
