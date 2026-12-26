import Link from "next/link";
import PublicNavbar from "@/components/layout/PublicNavbar";
import Footer from "@/components/layout/Footer";
import CosmicBackdrop from "@/components/motion/CosmicBackdrop";

export const metadata = {
  title: "Page Not Found — BriefReady",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <div className="br-landing">
      <CosmicBackdrop intensity="subtle" />
      <PublicNavbar />
      <main className="br-state-page br-state-page--embedded">
        <div className="br-state-card">
          <span className="br-mono-tag br-c-accent">404 // NOT FOUND</span>
          <h1 className="br-state-title">Route not found</h1>
          <p className="br-state-text">
            The page you requested does not exist or has moved. Return home or open your portal.
          </p>
          <div className="br-hero__ctas br-hero__ctas--center">
            <Link href="/" className="br-pill br-pill--primary br-pill--sm">
              Back to Home
            </Link>
            <Link href="/login" className="br-pill br-pill--secondary br-pill--sm">
              Sign In
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
