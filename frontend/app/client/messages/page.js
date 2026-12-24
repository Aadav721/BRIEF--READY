import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import MessagesHub from "@/components/collaboration/MessagesHub";
export const metadata = { title: "Client Messages — BriefReady" };
export default function Page() {
  return <WorkspaceShell title="Messages & Shared Files" description="Real-time 1-to-1 project conversations and private signed file sharing." breadcrumbs={[{ label: "Client Dashboard", href: "/client/dashboard" }, { label: "Messages" }]}><RoleGuard requiredRole="client"><MessagesHub /></RoleGuard></WorkspaceShell>;
}
