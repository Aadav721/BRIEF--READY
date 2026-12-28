import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import ClientTeamsHub from "@/components/teams/ClientTeamsHub";

export const metadata = {
  title: "Find Freelancer Teams — BriefReady",
};

export default function ClientTeamsPage() {
  return (
    <WorkspaceShell
      title="Find Freelancer Teams"
      description="Compare active freelancer collectives by combined expertise and member skills, invite a team to your project, and coordinate with its leader."
      breadcrumbs={[
        { label: "Client Dashboard", href: "/client/dashboard" },
        { label: "Find Teams" },
      ]}
    >
      <RoleGuard requiredRole="client">
        <ClientTeamsHub />
      </RoleGuard>
    </WorkspaceShell>
  );
}
