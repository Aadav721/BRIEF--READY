import WorkspaceShell from "@/components/layout/WorkspaceShell";
import { SkeletonLine } from "@/components/common/Skeleton";

export default function AnalysisLoading() {
  return (
    <WorkspaceShell
      title="Loading Analysis…"
      description="Keeping your workspace navigation active while content loads."
      breadcrumbs={[{ label: "Client Dashboard", href: "/client/dashboard" }, { label: "Analysis" }]}
    >
      <section className="card" role="status" aria-live="polite" aria-label="Loading analysis page">
        <div className="dash-skeleton-stack">
          <SkeletonLine width="40%" height={22} />
          <SkeletonLine width="100%" height={18} />
          <SkeletonLine width="85%" height={18} />
        </div>
      </section>
    </WorkspaceShell>
  );
}
