"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Lazy-loaded, muted, seamless looping ambient video background for desktop sections.
 * Falls back cleanly to a lightweight static poster image on mobile (<768px) or when
 * prefers-reduced-motion is active — never impacts initial LCP or readability.
 */
export default function AmbientVideo({
  src,
  poster,
  className = "",
  opacity = 0.34,
}) {
  const containerRef = useRef(null);
  const [shouldPlay, setShouldPlay] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isDesktop = window.matchMedia("(min-width: 768px)").matches;
    if (reduceMotion || !isDesktop) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldPlay(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px 0px" }
    );
    observer.observe(el);

    return () => observer.disconnect();
  }, []);

  return (
    <div ref={containerRef} className={`br-ambient-media ${className}`.trim()} aria-hidden="true">
      {shouldPlay ? (
        <video
          className="br-ambient-media__video"
          style={{ opacity }}
          src={src}
          poster={poster}
          autoPlay
          loop
          muted
          playsInline
          preload="none"
        />
      ) : (
        <img
          className="br-ambient-media__poster"
          style={{ opacity: opacity * 0.85 }}
          src={poster}
          alt=""
          loading="lazy"
          decoding="async"
        />
      )}
      <div className="br-ambient-media__scrim" />
    </div>
  );
}
