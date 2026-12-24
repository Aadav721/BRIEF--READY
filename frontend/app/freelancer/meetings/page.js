import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import MeetingsManager from "@/components/collaboration/MeetingsManager";
export const metadata = { title: "Freelancer Meetings — BriefReady" };
export default function Page() {
  return <WorkspaceShell title="Meeting Scheduler" description="Propose, accept, reschedule, or cancel project meetings with timezone support." breadcrumbs={[{ label: "Freelancer Dashboard", href: "/freelancer/dashboard" }, { label: "Meetings" }]}><RoleGuard requiredRole="freelancer"><MeetingsManager /></RoleGuard></WorkspaceShell>;
}
