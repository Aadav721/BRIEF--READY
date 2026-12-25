"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import { useAuth } from "@/components/providers/AuthProvider";

export default function DashboardRedirectPage() {
  const router = useRouter();
  const { loading, profileLoading, platformProfile } = useAuth();

  useEffect(() => {
    if (loading || profileLoading) return;
    const role = platformProfile?.account_role ?? null;
    if (role === "client") {
      router.replace("/client/dashboard");
    } else if (role === "freelancer") {
      router.replace("/freelancer/dashboard");
    } else if (role === "admin") {
      router.replace("/admin");
    } else {
      router.replace("/onboarding");
    }
  }, [loading, profileLoading, platformProfile, router]);

  return (
    <WorkspaceShell
      title="Opening Your Workspace…"
      description="Routing to your role-specific BriefReady dashboard."
      breadcrumbs={[{ label: "Dashboard" }]}
    >
      <section className="card">
        <p className="card-subtitle">Verifying your account role securely…</p>
      </section>
    </WorkspaceShell>
  );
}
