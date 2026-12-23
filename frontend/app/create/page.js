import WorkspaceShell from "@/components/layout/WorkspaceShell";
import ProjectInputForm from "@/components/project/ProjectInputForm";

export const metadata = {
  title: "New Project Request — BriefReady",
};

export default function CreateProjectPage() {
  return (
    <WorkspaceShell
      title="Let's Understand Your Project."
      description="Paste the project request you received from your client. We'll help identify what is clear and what needs clarification."
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard" },
        { label: "New Request" },
      ]}
    >
      <ProjectInputForm />
    </WorkspaceShell>
  );
}
