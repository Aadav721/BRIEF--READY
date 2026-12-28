import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import ProjectInputForm from "@/components/project/ProjectInputForm";

export const metadata = {
  title: "New Project — BriefReady",
};

export default function CreateProjectPage() {
  return (
    <WorkspaceShell
      title="New Project"
      description="Create your project, run verified AI requirement analysis, refine the structured brief, and save or publish in one workflow."
      breadcrumbs={[
        { label: "Client Dashboard", href: "/client/dashboard" },
        { label: "New Project" },
      ]}
    >
      <RoleGuard requiredRole="client">
        <ProjectInputForm />
      </RoleGuard>
    </WorkspaceShell>
  );
}
