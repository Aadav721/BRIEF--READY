import Link from "next/link";
import PublicNavbar from "@/components/layout/PublicNavbar";
import Footer from "@/components/layout/Footer";
import CosmicScene3D from "@/components/visual/CosmicScene3D";
import CursorGlow from "@/components/visual/CursorGlow";
import VectorReticle from "@/components/visual/VectorReticle";
import AstraHeadline from "@/components/visual/AstraHeadline";
import { ParallaxWatermark, SectionReveal } from "@/components/visual/ScrollReveal";
import AnalysisPreview from "@/components/landing/AnalysisPreview";
import BriefReadyCoPilot from "@/components/copilot/BriefReadyCoPilot";
import FeaturesSection from "@/components/landing/FeaturesSection";
import HowItWorksSection from "@/components/landing/HowItWorksSection";

const PORTAL_CARDS = [
  {
    href: "/login/client",
    code: "MOD 01",
    badge: "CLIENT PORTAL",
    title: "Brief Studio",
    desc: "Paste raw requests, review quote-backed classifications, edit deliverables, and publish approved briefs.",
    meta: "GEMINI AI · EXCERPTS",
  },
  {
    href: "/login/client",
    code: "MOD 02",
    badge: "CLIENT PORTAL",
    title: "Cost Estimator",
    desc: "Explore structured effort, schedule, and planning cost ranges with transparent assumptions.",
    meta: "PLANNING RANGES",
  },
  {
    href: "/login/freelancer",
    code: "MOD 03",
    badge: "FREELANCER",
    title: "Active Projects",
    desc: "Filter open client opportunities by skill, budget, or timeline, review approved briefs, and accept projects directly.",
    meta: "DISCOVERY & ACCEPT",
  },
  {
    href: "/login/freelancer",
    code: "MOD 04",
    badge: "FREELANCER",
    title: "Project Assistant",
    desc: "Ask focused clarifying questions against read-only approved briefs before starting implementation.",
    meta: "READ-ONLY Q&A",
  },
  {
    href: "/login/freelancer",
    code: "MOD 05",
    badge: "FREELANCER",
    title: "Task Planner",
    desc: "Break approved deliverables into structured implementation steps and track task progress.",
    meta: "AI BREAKDOWN",
  },
  {
    href: "/login",
    code: "MOD 06",
    badge: "BOTH ROLES",
    title: "Live Collaboration",
    desc: "Realtime chat, private signed attachments, meeting scheduling, reviews, and full audit history.",
    meta: "33 RLS TABLES",
  },
];

export default function HomePage() {
  return (
    <div className="cx-page cx-drag-hint">
      <CosmicScene3D variant="hero" />
      <CursorGlow />
      <VectorReticle />
      <PublicNavbar />

      <main className="cx-main">
        {/* Hero — Pure IdeaEra editorial lockup + Astra spiral starfield & letter stagger */}
        <section id="home" className="cx-hero cx-hero--pure">
          <div className="cx-container cx-hero__single">
            <div className="cx-eyebrow">
              <span className="cx-eyebrow__dot" aria-hidden="true" />
              <span>Clarity Before Code // AI Requirement Platform</span>
            </div>

            <AstraHeadline />

            <p className="cx-hero__subtitle">
              Stop guessing what clients mean. BriefReady transforms vague emails and chat threads
              into structured, quote-backed project briefs—isolating confirmed facts from unclear
              requests and honest gaps.
            </p>

            <div className="cx-hero__actions cp-hero-actions">
              <Link href="/create" className="cx-btn cx-btn--primary">
                <span>Create First Brief</span>
                <span aria-hidden="true">↗</span>
              </Link>
              <Link href="/#discovery" className="cx-btn cx-btn--ghost-light">
                <span>Explore Sample Dossier</span>
                <span aria-hidden="true">↓</span>
              </Link>
              <BriefReadyCoPilot variant="hero" roleContext="visitor" />
            </div>

            <p className="cp-hero-subline">
              <span className="cp-hero-subline__brand">BRIEF-AI // UNIFIED PROJECT &amp; TASK ASSISTANT</span>
              <span aria-hidden="true">·</span>
              <span>Your Unclear Request. Our intelligence. A clear path forward.</span>
            </p>
          </div>

          <div className="cx-container cx-hero__bottom">
            <span>2026 · DRAG OR USE ARROWS TO ROTATE</span>
            <a href="#why" className="cx-scroll-cue">
              Scroll to explore ↓
            </a>
          </div>
        </section>

        {/* 01 // THE ORIGIN */}
        <section id="why" className="cx-section cx-section--screen">
          <ParallaxWatermark side="right">ORIGIN</ParallaxWatermark>
          <div className="cx-container">
            <SectionReveal>
              <div className="cx-eyebrow">
                <span className="cx-eyebrow__dot" aria-hidden="true" />
                <span className="cx-eyebrow__rule" aria-hidden="true" />
                <span>01 // The Origin</span>
              </div>
            </SectionReveal>

            <div className="cx-why-grid">
              <SectionReveal delay={0.08}>
                <h2 className="cx-section__title">
                  Most requests are things you <span className="cx-gradient-amber">guess.</span> Very
                  few are things you know.
                </h2>
              </SectionReveal>

              <SectionReveal delay={0.18} className="cx-prose">
                <p>
                  Missed deadlines, unpaid revisions, and awkward handoffs rarely start with bad
                  engineering. They start with one vague sentence that meant one thing to a client
                  and another to a developer.
                </p>
                <p>
                  BriefReady inserts a disciplined verification step between the first message and
                  the first commit—backed by Google Gemini verbatim source checks and 33
                  RLS-protected PostgreSQL tables.
                </p>
              </SectionReveal>
            </div>
          </div>
        </section>

        {/* 02 // DISCOVERY (Featured Single Glass Card matching IdeaEra) */}
        <section id="discovery" className="cx-section cx-section--screen">
          <ParallaxWatermark side="left">DISCOVER</ParallaxWatermark>
          <div className="cx-container">
            <SectionReveal>
              <div className="cx-section__head-split">
                <div>
                  <div className="cx-eyebrow">
                    <span className="cx-eyebrow__dot" aria-hidden="true" />
                    <span className="cx-eyebrow__rule" aria-hidden="true" />
                    <span>02 // Discovery</span>
                  </div>
                  <h2 className="cx-section__title" style={{ marginBottom: 0 }}>
                    Every claim <span className="cx-gradient-amber">traced</span> to exact words.
                  </h2>
                </div>
                <Link href="/create" className="cx-text-link">
                  <span>Open Requirement Studio</span>
                  <span aria-hidden="true">↗</span>
                </Link>
              </div>
            </SectionReveal>

            <SectionReveal delay={0.12}>
              <AnalysisPreview />
            </SectionReveal>
          </div>
        </section>

        {/* 03 // CONVERGENCE & RESONANCE (2x2 NODE grid) */}
        <FeaturesSection />

        {/* 04 // MANIFESTATION PIPELINE (2x3 interactive phases) */}
        <HowItWorksSection />

        {/* 05 // PORTALS / ARENAS (3-col dark glass grid) */}
        <section id="modules" className="cx-section cx-section--screen">
          <ParallaxWatermark side="right">PORTALS</ParallaxWatermark>
          <div className="cx-container">
            <SectionReveal>
              <div className="cx-section__head-split">
                <div>
                  <div className="cx-eyebrow">
                    <span className="cx-eyebrow__dot" aria-hidden="true" />
                    <span className="cx-eyebrow__rule" aria-hidden="true" />
                    <span>05 // Workspaces &amp; Portals</span>
                  </div>
                  <h2 className="cx-section__title" style={{ marginBottom: 0 }}>
                    Enter your <span className="cx-gradient-amber">portal.</span>
                  </h2>
                </div>
                <Link href="/login" className="cx-text-link">
                  <span>View All Sign-In Options</span>
                  <span aria-hidden="true">↗</span>
                </Link>
              </div>
            </SectionReveal>

            <div className="cx-portals-grid">
              {PORTAL_CARDS.map((card, idx) => (
                <SectionReveal key={card.code} delay={idx * 0.06}>
                  <Link href={card.href} className="cx-portal-card cx-spotlight">
                    <div className="cx-portal-card__top">
                      <span>{card.code}</span>
                      <span className="cx-pill cx-pill--amber">{card.badge}</span>
                    </div>
                    <div>
                      <h3 className="cx-portal-card__heading">{card.title}</h3>
                      <p className="cx-portal-card__desc">{card.desc}</p>
                    </div>
                    <div className="cx-portal-card__bottom">
                      <span>{card.meta}</span>
                      <span aria-hidden="true">↗</span>
                    </div>
                  </Link>
                </SectionReveal>
              ))}
            </div>
          </div>
        </section>

        {/* 06 // FINAL CONVERGENCE CTA */}
        <section id="converge" className="cx-cta-section cx-section--screen">
          <div className="cx-cta-orb" aria-hidden="true" />
          <div className="cx-container cx-cta-inner">
            <SectionReveal>
              <div className="cx-eyebrow">
                <span className="cx-eyebrow__dot" aria-hidden="true" />
                <span>06 // Convergence</span>
              </div>
              <h2 className="cx-section__title">
                Stop guessing. <span className="cx-gradient-amber">Ship with proof.</span>
              </h2>
              <p>
                Launch your isolated Client or Freelancer workspace and convert your very next
                project thread into an approved, quote-backed brief.
              </p>
              <div className="cx-hero__actions" style={{ justifyContent: "center" }}>
                <Link href="/signup" className="cx-btn cx-btn--primary">
                  <span>Create Free Account</span>
                  <span aria-hidden="true">↗</span>
                </Link>
                <Link href="/login" className="cx-btn cx-btn--ghost-light">
                  <span>Sign In</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
            </SectionReveal>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
