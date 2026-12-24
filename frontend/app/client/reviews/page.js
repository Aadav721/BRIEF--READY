import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import ReviewsManager from "@/components/collaboration/ReviewsManager";
export const metadata = { title: "Client Reviews — BriefReady" };
export default function Page() {
  return <WorkspaceShell title="Reviews & Feedback" description="Submit reviews on completed projects and inspect past feedback." breadcrumbs={[{ label: "Client Dashboard", href: "/client/dashboard" }, { label: "Reviews" }]}><RoleGuard requiredRole="client"><ReviewsManager role="client" /></RoleGuard></WorkspaceShell>;
}
