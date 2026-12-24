import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import ProjectHistoryView from "@/components/collaboration/ProjectHistoryView";
export const metadata = { title: "Client Project History — BriefReady" };
export default function Page() {
  return <WorkspaceShell title="Project History" description="Archived, completed, and declined collaborations plus recorded reviews." breadcrumbs={[{ label: "Client Dashboard", href: "/client/dashboard" }, { label: "Project History" }]}><RoleGuard requiredRole="client"><ProjectHistoryView /></RoleGuard></WorkspaceShell>;
}
