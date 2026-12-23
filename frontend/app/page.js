import Link from "next/link";
import PublicNavbar from "@/components/layout/PublicNavbar";
import Footer from "@/components/layout/Footer";
import AnalysisPreview from "@/components/landing/AnalysisPreview";
import FeaturesSection from "@/components/landing/FeaturesSection";
import HowItWorksSection from "@/components/landing/HowItWorksSection";
import AboutSection from "@/components/landing/AboutSection";
import { ArrowRightIcon, ShieldCheckIcon } from "@/components/common/Icons";

export default function HomePage() {
  return (
    <div className="public-page">
      <PublicNavbar />

      <main>
        <section id="home" className="hero-section">
          <div className="hero-glow" aria-hidden="true" />
          <div className="container hero-layout">
            <div className="hero-copy">
              <span className="hero-eyebrow">
                <ShieldCheckIcon size={14} />
                <span>AI-Powered Project Requirement Analysis</span>
              </span>
              <h1 className="hero-title">
                Turn Unclear Requests Into Clear Project Briefs.
              </h1>
              <p className="hero-description">
                Stop guessing what your clients mean. BriefReady transforms incomplete project
                requests into structured, actionable briefs with AI-powered requirement
                analysis.
              </p>

              <div className="hero-actions">
                <Link href="/create" className="btn btn--primary btn--lg">
                  <span>Create Your First Brief</span>
                  <ArrowRightIcon size={17} />
                </Link>
                <Link href="/#how-it-works" className="btn btn--secondary btn--lg">
                  Explore How It Works
                </Link>
              </div>

              <div className="hero-pillars" aria-label="Core requirement classifications">
                <span className="pillar pillar--confirmed">Confirmed</span>
                <span className="pillar pillar--unclear">Unclear</span>
                <span className="pillar pillar--missing">Missing</span>
              </div>
            </div>

            <div className="hero-visual">
              <AnalysisPreview />
            </div>
          </div>
        </section>

        <FeaturesSection />
        <HowItWorksSection />
        <AboutSection />
      </main>

      <Footer />
    </div>
  );
}
