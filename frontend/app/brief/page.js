import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import BriefEditor from "@/components/brief/BriefEditor";

export const metadata = {
  title: "Project Brief Editor — BriefReady",
};

export default function BriefPage() {
  return (
    <WorkspaceShell
      title="Project Brief Editor"
      description="Refine every section, manage deliverables, and copy a structured brief while keeping unresolved items marked To Be Confirmed."
      breadcrumbs={[
        { label: "Client Dashboard", href: "/client/dashboard" },
        { label: "Project Brief" },
      ]}
    >
      <RoleGuard requiredRole="client">
        <BriefEditor />
      </RoleGuard>
    </WorkspaceShell>
  );
}
