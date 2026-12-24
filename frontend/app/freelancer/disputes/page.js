import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import DisputesCenter from "@/components/collaboration/DisputesCenter";
export const metadata = { title: "Freelancer Disputes — BriefReady" };
export default function Page() {
  return <WorkspaceShell title="Disputes & Resolution" description="Submit evidence-backed project disputes and track status updates." breadcrumbs={[{ label: "Freelancer Dashboard", href: "/freelancer/dashboard" }, { label: "Disputes" }]}><RoleGuard requiredRole="freelancer"><DisputesCenter /></RoleGuard></WorkspaceShell>;
}
