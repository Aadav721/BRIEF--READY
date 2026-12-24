import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import ReviewsManager from "@/components/collaboration/ReviewsManager";
export const metadata = { title: "Freelancer Reviews — BriefReady" };
export default function Page() {
  return <WorkspaceShell title="Reviews & Feedback" description="Share feedback on clients after completed projects and inspect past reviews." breadcrumbs={[{ label: "Freelancer Dashboard", href: "/freelancer/dashboard" }, { label: "Reviews" }]}><RoleGuard requiredRole="freelancer"><ReviewsManager role="freelancer" /></RoleGuard></WorkspaceShell>;
}
