import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import FreelancerTeamsHub from "@/components/teams/FreelancerTeamsHub";

export const metadata = {
  title: "My Teams — BriefReady",
};

export default function FreelancerTeamsPage() {
  return (
    <WorkspaceShell
      title="My Teams & Collectives"
      description="Create freelancer collectives, invite teammates, collaborate in private internal chat, and deliver client projects together."
      breadcrumbs={[
        { label: "Freelancer Dashboard", href: "/freelancer/dashboard" },
        { label: "My Teams" },
      ]}
    >
      <RoleGuard requiredRole="freelancer">
        <FreelancerTeamsHub />
      </RoleGuard>
    </WorkspaceShell>
  );
}
