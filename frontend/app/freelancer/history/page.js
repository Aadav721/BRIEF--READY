import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import ProjectHistoryView from "@/components/collaboration/ProjectHistoryView";
export const metadata = { title: "Freelancer Project History — BriefReady" };
export default function Page() {
  return <WorkspaceShell title="Project History" description="Completed and declined collaborations plus recorded reviews." breadcrumbs={[{ label: "Freelancer Dashboard", href: "/freelancer/dashboard" }, { label: "Project History" }]}><RoleGuard requiredRole="freelancer"><ProjectHistoryView /></RoleGuard></WorkspaceShell>;
}
