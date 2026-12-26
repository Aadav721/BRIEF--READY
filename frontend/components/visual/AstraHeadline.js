"use client";

import { useState } from "react";

function StaggerLetters({ text, baseDelay = 0.25, direction = "outward" }) {
  const words = text.split(" ");
  const totalChars = text.replace(/\s/g, "").length;
  let runningIdx = 0;

  return (
    <span className="cx-stagger-line">
      {words.map((word, wIdx) => {
        const chars = Array.from(word);
        return (
          <span key={`${word}-${wIdx}`} className="cx-stagger-word">
            {chars.map((ch, cIdx) => {
              const idx = runningIdx;
              runningIdx += 1;
              const dist = direction === "outward" ? Math.max(totalChars - 1 - idx, 0) : idx;
              const delay = (baseDelay + dist * 0.032).toFixed(3);
              const shift = direction === "outward" ? "-18px" : "18px";
              return (
                <span
                  key={`${ch}-${cIdx}`}
                  className="cx-stagger-char"
                  style={{
                    "--cx-delay": `${delay}s`,
                    "--cx-shift": shift,
                  }}
                >
                  {ch}
                </span>
              );
            })}
            {wIdx < words.length - 1 && <span aria-hidden="true">{"\u00A0"}</span>}
          </span>
        );
      })}
    </span>
  );
}

export default function AstraHeadline() {
  const [replayKey, setReplayKey] = useState(0);

  const handleReplay = () => {
    setReplayKey((k) => k + 1);
    window.dispatchEvent(new CustomEvent("briefready:replay-cosmic"));
  };

  return (
    <>
      <h1 key={replayKey} className="cx-hero__title">
        <span className="cx-hero__title-light">
          <StaggerLetters text="Turn unclear requests" baseDelay={0.14} direction="outward" />
        </span>
        <span className="cx-hero__title-bold">
          <StaggerLetters text="into clear briefs." baseDelay={0.22} direction="forward" />
        </span>
      </h1>

      <button
        type="button"
        className="cx-replay-btn"
        onClick={handleReplay}
        aria-label="Replay 3D starfield constellation animation"
        title="Replay 3D animation"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
          <path d="M3 3v5h5" />
        </svg>
      </button>
    </>
  );
}
