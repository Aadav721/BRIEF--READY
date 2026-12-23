import "./globals.css";
import { WorkspaceProvider } from "@/components/providers/WorkspaceProvider";

export const metadata = {
  title: "BriefReady — Turn Unclear Requests Into Clear Project Briefs",
  description:
    "BriefReady helps freelancers and small teams transform vague client requests into structured, actionable project briefs with clear CONFIRMED, UNCLEAR, and MISSING tracking.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <WorkspaceProvider>{children}</WorkspaceProvider>
      </body>
    </html>
  );
}
