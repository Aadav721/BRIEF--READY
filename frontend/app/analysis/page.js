import WorkspaceShell from "@/components/layout/WorkspaceShell";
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
        { label: "Dashboard", href: "/dashboard" },
        { label: "Analysis" },
      ]}
    >
      <AnalysisWorkspace />
    </WorkspaceShell>
  );
}
