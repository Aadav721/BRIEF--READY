import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import BriefStudio from "@/components/brief/BriefStudio";

export const metadata = {
  title: "Brief Studio — BriefReady",
};

export default function BriefStudioPage() {
  return (
    <WorkspaceShell
      title="Brief Studio"
      description="Review original client requests, inspect verified AI analysis, refine your structured project brief, validate completeness, and approve or publish."
      breadcrumbs={[
        { label: "Client Dashboard", href: "/client/dashboard" },
        { label: "Brief Studio" },
      ]}
    >
      <RoleGuard requiredRole="client">
        <BriefStudio />
      </RoleGuard>
    </WorkspaceShell>
  );
}
