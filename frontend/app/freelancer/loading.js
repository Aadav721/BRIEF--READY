import WorkspaceShell from "@/components/layout/WorkspaceShell";
import { SkeletonLine } from "@/components/common/Skeleton";

export default function FreelancerLoading() {
  return (
    <WorkspaceShell
      title="Loading page…"
      description="Keeping your workspace navigation active while content loads."
      breadcrumbs={[{ label: "Freelancer Dashboard", href: "/freelancer/dashboard" }]}
    >
      <section className="card" role="status" aria-live="polite" aria-label="Loading freelancer page">
        <div className="dash-skeleton-stack">
          <SkeletonLine width="35%" height={22} />
          <SkeletonLine width="100%" height={18} />
          <SkeletonLine width="90%" height={18} />
          <SkeletonLine width="75%" height={18} />
        </div>
      </section>
    </WorkspaceShell>
  );
}
