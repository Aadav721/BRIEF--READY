import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import NotificationsCenter from "@/components/collaboration/NotificationsCenter";
export const metadata = { title: "Freelancer Notifications — BriefReady" };
export default function Page() {
  return <WorkspaceShell title="Notifications" description="Invitations, milestones, revisions, approvals, messages, meetings, and certificate alerts." breadcrumbs={[{ label: "Freelancer Dashboard", href: "/freelancer/dashboard" }, { label: "Notifications" }]}><RoleGuard requiredRole="freelancer"><NotificationsCenter /></RoleGuard></WorkspaceShell>;
}
