import Link from "next/link";
import PublicNavbar from "@/components/layout/PublicNavbar";
import Footer from "@/components/layout/Footer";
import CosmicScene3D from "@/components/visual/CosmicScene3D";
import VectorReticle from "@/components/visual/VectorReticle";
import AnalysisPreview from "@/components/landing/AnalysisPreview";
import FeaturesSection from "@/components/landing/FeaturesSection";
import HowItWorksSection from "@/components/landing/HowItWorksSection";
import AboutSection from "@/components/landing/AboutSection";
import HeroSignInBar from "@/components/landing/HeroSignInBar";

const BELIEFS = [
  { num: "01", text: "Assumptions are never confirmed requirements." },
  { num: "02", text: "Every quote must trace to the client's exact words." },
  { num: "03", text: "Unknown deadlines stay To Be Confirmed." },
  { num: "04", text: "Clients and freelancers operate in strict separate lanes." },
];

const FAQ_ITEMS = [
  {
    q: "Does BriefReady invent requirements when a request is vague?",
    a: "Never. Every CONFIRMED and UNCLEAR item must quote an exact substring of the client's submitted text. Missing deadlines, budgets, or providers are placed in MISSING and marked To Be Confirmed.",
  },
  {
    q: "Can freelancers generate or edit client project briefs?",
    a: "No. Role separation is enforced across navigation, route guards, FastAPI endpoints, and PostgreSQL RLS. Freelancers see read-only approved briefs and use the Project Understanding Assistant and Task Planner.",
  },
  {
    q: "Does OCR or AI automatically verify uploaded certificates?",
    a: "No. Uploaded certificates enter private storage and undergo file-integrity, metadata, and consistency checks. Automated signals can never independently verify or reject a credential without official issuer proof.",
  },
  {
    q: "How are private messages and project attachments protected?",
    a: "Files live in private Supabase Storage buckets with party-only RLS policies and short-lived signed download links. Only the assigned client and freelancer on a project selection can access its thread.",
  },
];

const MODULE_PORTALS = [
  {
    href: "/login/client",
    code: "MOD 01",
    role: "CLIENT PORTAL",
    line1: "BRIEF",
    line2: "STUDIO",
    meta: "GEMINI AI · EXCERPTS",
  },
  {
    href: "/login/client",
    code: "MOD 02",
    role: "CLIENT PORTAL",
    line1: "COST",
    line2: "ESTIMATOR",
    meta: "PLANNING RANGES",
  },
  {
    href: "/login/freelancer",
    code: "MOD 03",
    role: "FREELANCER",
    line1: "SMART",
    line2: "MATCHES",
    meta: "SKILL SCORING",
  },
  {
    href: "/login/freelancer",
    code: "MOD 04",
    role: "FREELANCER",
    line1: "PROJECT",
    line2: "ASSISTANT",
    meta: "READ-ONLY Q&A",
  },
  {
    href: "/login/freelancer",
    code: "MOD 05",
    role: "FREELANCER",
    line1: "TASK",
    line2: "PLANNER",
    meta: "AI BREAKDOWN",
  },
  {
    href: "/login",
    code: "MOD 06",
    role: "BOTH ROLES",
    line1: "LIVE",
    line2: "COLLAB",
    meta: "CHAT · FILES · REVIEWS",
  },
];

export default function HomePage() {
  return (
    <div className="cx-page">
      <CosmicScene3D variant="hero" />
      <VectorReticle />
      <PublicNavbar />

      <main className="cx-main">
        {/* Hero */}
        <section id="home" className="cx-hero">
          <div className="cx-container cx-hero__content">
            <div>
              <div className="cx-eyebrow">
                <span className="cx-eyebrow__dot" aria-hidden="true" />
                <span>Clarity Before Code // AI Requirement Platform</span>
              </div>

              <HeroSignInBar />

              <h1 className="cx-hero__title">
                <span className="cx-hero__title-light">Turn unclear requests</span>
                <span className="cx-hero__title-bold">into clear briefs.</span>
              </h1>

              <p className="cx-hero__subtitle">
                Stop guessing what clients mean. BriefReady converts vague emails and chat threads
                into structured, editable project briefs—backing every confirmed fact with verbatim
                client excerpts while surfacing unclear phrases and honest gaps.
              </p>

              <div className="cx-hero__actions">
                <Link href="/create" className="cx-btn cx-btn--primary">
                  <span>Create First Brief</span>
                  <span aria-hidden="true">↗</span>
                </Link>
                <Link href="/#how-it-works" className="cx-btn cx-btn--ghost-light">
                  <span>Explore Pipeline</span>
                  <span aria-hidden="true">↓</span>
                </Link>
              </div>

              <div className="cx-hero__metrics" aria-label="Platform pillars">
                <span><strong>03</strong> Classifications</span>
                <span><strong>02</strong> Isolated Portals</span>
                <span><strong>33</strong> RLS Tables</span>
                <span><strong>00</strong> Guessed Facts</span>
              </div>
            </div>

            <AnalysisPreview />
          </div>

          <div className="cx-container cx-hero__bottom">
            <span>2026 · GEMINI AI &amp; SUPABASE RLS</span>
            <a href="#why" className="cx-scroll-cue">
              Scroll to explore ↓
            </a>
          </div>
        </section>

        {/* Section 01 — The Origin / Why It Exists */}
        <section id="why" className="cx-section">
          <div className="cx-watermark cx-watermark--right" aria-hidden="true">
            ORIGIN
          </div>
          <div className="cx-container">
            <div className="cx-eyebrow">
              <span className="cx-eyebrow__dot" aria-hidden="true" />
              <span className="cx-eyebrow__rule" aria-hidden="true" />
              <span>01 // Why It Exists</span>
            </div>

            <div className="cx-why-grid">
              <h2 className="cx-section__title">
                Most requests are things you <span className="cx-gradient-amber">guess.</span> Very
                few are things you know.
              </h2>

              <div className="cx-prose">
                <p>
                  Missed deadlines, unpaid revisions, and awkward handoffs rarely start with bad
                  engineering. They start with one vague sentence that meant one thing to a client
                  and another to a developer.
                </p>
                <p>
                  BriefReady inserts a disciplined review step between the first message and the
                  first commit—so clients approve real scope, freelancers plan real deliverables,
                  and nobody invents a deadline that was never agreed upon.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Section 02 — Core Rules */}
        <section id="principles" className="cx-section">
          <div className="cx-watermark cx-watermark--left" aria-hidden="true">
            PROOF
          </div>
          <div className="cx-container">
            <div className="cx-eyebrow">
              <span className="cx-eyebrow__dot" aria-hidden="true" />
              <span className="cx-eyebrow__rule" aria-hidden="true" />
              <span>02 // Core Principles</span>
            </div>

            <h2 className="cx-section__title">
              Four non-negotiable <span className="cx-gradient-amber">rules.</span>
            </h2>

            <ol className="cx-principles">
              {BELIEFS.map((item) => (
                <li key={item.num} className="cx-principle-row">
                  <span className="cx-principle-row__num">{item.num}</span>
                  <p className="cx-principle-row__text">{item.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Section 03 — Interactive Pipeline */}
        <HowItWorksSection />

        {/* Section 04 — Core Modules */}
        <FeaturesSection />

        {/* Section 05 — Transparency & Verification */}
        <AboutSection />

        {/* Section 06 — Workspaces / Portals */}
        <section id="modules" className="cx-section">
          <div className="cx-watermark cx-watermark--right" aria-hidden="true">
            PORTALS
          </div>
          <div className="cx-container">
            <div className="cx-section__head-split">
              <div>
                <div className="cx-eyebrow">
                  <span className="cx-eyebrow__dot" aria-hidden="true" />
                  <span className="cx-eyebrow__rule" aria-hidden="true" />
                  <span>06 // Isolated Workspaces</span>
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

            <div className="cx-portals-grid">
              {MODULE_PORTALS.map((card) => (
                <Link key={card.code} href={card.href} className="cx-portal-card">
                  <div className="cx-portal-card__top">
                    <span>{card.code}</span>
                    <span className="cx-pill">{card.role}</span>
                  </div>
                  <div className="cx-portal-card__title">
                    <span>{card.line1}</span>
                    <strong>{card.line2}</strong>
                  </div>
                  <div className="cx-portal-card__bottom">
                    <span>{card.meta}</span>
                    <span aria-hidden="true">↗</span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="cx-section">
          <div className="cx-container">
            <div className="cx-eyebrow">
              <span className="cx-eyebrow__dot" aria-hidden="true" />
              <span className="cx-eyebrow__rule" aria-hidden="true" />
              <span>07 // Honest Answers</span>
            </div>

            <h2 className="cx-section__title">Frequently asked.</h2>

            <div className="cx-faq-grid">
              {FAQ_ITEMS.map((item) => (
                <article key={item.q} className="cx-faq-card">
                  <h3 className="cx-faq-card__q">{item.q}</h3>
                  <p className="cx-faq-card__a">{item.a}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Final Centered CTA */}
        <section className="cx-cta-section">
          <div className="cx-cta-orb" aria-hidden="true" />
          <div className="cx-container cx-cta-inner">
            <div className="cx-eyebrow">
              <span className="cx-eyebrow__dot" aria-hidden="true" />
              <span>Vector // Convergence</span>
            </div>
            <h2 className="cx-section__title">
              Stop guessing. <span className="cx-gradient-amber">Ship with proof.</span>
            </h2>
            <p>
              Launch your isolated Client or Freelancer workspace and turn your very next project
              thread into an approved, quote-backed brief.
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
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
