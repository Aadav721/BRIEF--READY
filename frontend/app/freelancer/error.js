"use client";

import Link from "next/link";
import WorkspaceShell from "@/components/layout/WorkspaceShell";

export default function FreelancerError({ reset }) {
  return (
    <WorkspaceShell
      title="Unable to Load Page"
      description="Your Freelancer navigation stays active so you can retry or switch sections."
      breadcrumbs={[{ label: "Freelancer Dashboard", href: "/freelancer/dashboard" }]}
    >
      <section className="card" role="alert">
        <h2 className="card-title">Something went wrong on this view</h2>
        <p className="card-subtitle" style={{ marginTop: "0.4rem" }}>
          Your saved Supabase records are safe. Retry this view or choose another page from the sidebar.
        </p>
        <div className="platform-inline-actions" style={{ marginTop: "1rem" }}>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => reset?.()}>
            Try Again
          </button>
          <Link href="/freelancer/dashboard" className="btn btn--secondary btn--sm">
            Back to Overview
          </Link>
        </div>
      </section>
    </WorkspaceShell>
  );
}
