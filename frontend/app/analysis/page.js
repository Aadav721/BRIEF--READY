import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import AnalysisWorkspace from "@/components/analysis/AnalysisWorkspace";

export const metadata = {
  title: "Analysis Workspace — BriefReady",
};

export default function AnalysisPage() {
  return (
    <WorkspaceShell
      title="Requirement Analysis Workspace"
      description="Inspect CONFIRMED, UNCLEAR, and MISSING details alongside prioritised clarification questions."
      breadcrumbs={[
        { label: "Client Dashboard", href: "/client/dashboard" },
        { label: "Analysis" },
      ]}
    >
      <RoleGuard requiredRole="client">
        <AnalysisWorkspace />
      </RoleGuard>
    </WorkspaceShell>
  );
}
