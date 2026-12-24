import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import ProjectInputForm from "@/components/project/ProjectInputForm";

export const metadata = {
  title: "New Project Request — BriefReady",
};

export default function CreateProjectPage() {
  return (
    <WorkspaceShell
      title="Let's Understand Your Project."
      description="Paste the project request you received or plan to submit. We'll help identify what is clear and what needs clarification."
      breadcrumbs={[
        { label: "Client Dashboard", href: "/client/dashboard" },
        { label: "New Request" },
      ]}
    >
      <RoleGuard requiredRole="client">
        <ProjectInputForm />
      </RoleGuard>
    </WorkspaceShell>
  );
}
