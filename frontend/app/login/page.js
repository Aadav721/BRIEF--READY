import PublicDemoLoginView from "@/components/auth/PublicDemoLoginView";
import StandardLoginView from "@/components/auth/StandardLoginView";
import { isDemoLoginModeEnabled } from "@/lib/demoMode";

export const dynamic = "force-dynamic";

export default function LoginSelectionPage() {
  // Centralized feature flag toggle: see docs/DEMO_LOGIN_MODE_RESTORATION.md (command `721`).
  if (isDemoLoginModeEnabled()) {
    return <PublicDemoLoginView />;
  }
  return <StandardLoginView />;
}
