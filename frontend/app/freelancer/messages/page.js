import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import MessagesHub from "@/components/collaboration/MessagesHub";
export const metadata = { title: "Freelancer Messages — BriefReady" };
export default function Page() {
  return <WorkspaceShell title="Messages & Shared Files" description="Real-time 1-to-1 project conversations and private signed file sharing." breadcrumbs={[{ label: "Freelancer Dashboard", href: "/freelancer/dashboard" }, { label: "Messages" }]}><RoleGuard requiredRole="freelancer"><MessagesHub /></RoleGuard></WorkspaceShell>;
}
