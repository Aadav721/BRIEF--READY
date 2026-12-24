"use client";

import Link from "next/link";

export default function EditorialWordmark({ href = "/", inverted = false, compact = false }) {
  return (
    <Link
      href={href}
      className={`ed-wordmark ${inverted ? "ed-wordmark--inverted" : ""} ${compact ? "ed-wordmark--compact" : ""}`}
      aria-label="BriefReady Home"
    >
      <span className="ed-wordmark__line">BRIEF</span>
      <span className="ed-wordmark__line ed-wordmark__line--accent">READY</span>
    </Link>
  );
}
