import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import NotificationsCenter from "@/components/collaboration/NotificationsCenter";
export const metadata = { title: "Client Notifications — BriefReady" };
export default function Page() {
  return <WorkspaceShell title="Notifications" description="Updates across invitations, messages, milestones, deliverables, and meetings." breadcrumbs={[{ label: "Client Dashboard", href: "/client/dashboard" }, { label: "Notifications" }]}><RoleGuard requiredRole="client"><NotificationsCenter /></RoleGuard></WorkspaceShell>;
}
