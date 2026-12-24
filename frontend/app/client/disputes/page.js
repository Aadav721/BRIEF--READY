import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import DisputesCenter from "@/components/collaboration/DisputesCenter";
export const metadata = { title: "Client Disputes — BriefReady" };
export default function Page() {
  return <WorkspaceShell title="Disputes & Resolution" description="Submit evidence-backed project disputes and track status updates." breadcrumbs={[{ label: "Client Dashboard", href: "/client/dashboard" }, { label: "Disputes" }]}><RoleGuard requiredRole="client"><DisputesCenter /></RoleGuard></WorkspaceShell>;
}
