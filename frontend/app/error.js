"use client";

import Link from "next/link";

export default function GlobalError({ reset }) {
  return (
    <main className="br-state-page" role="alert">
      <div className="br-state-card">
        <span className="br-mono-tag br-c-rose">ERROR</span>
        <h1 className="br-state-title">Something went wrong</h1>
        <p className="br-state-text">
          An unexpected view error occurred. Your saved Supabase data remains safe.
        </p>
        <div className="br-hero__ctas br-hero__ctas--center">
          <button type="button" className="br-pill br-pill--primary br-pill--sm" onClick={() => reset?.()}>
            Try Again
          </button>
          <Link href="/" className="br-pill br-pill--secondary br-pill--sm">
            Back to Home
          </Link>
        </div>
      </div>
    </main>
  );
}
