import Link from "next/link";
import PublicNavbar from "@/components/layout/PublicNavbar";
import Footer from "@/components/layout/Footer";
import CosmicBackdrop from "@/components/motion/CosmicBackdrop";
import {
  MagneticWrap,
  Reveal,
  ScrollProgressBar,
  SpotlightCard,
  StaggerGroup,
  StaggerItem,
  WordReveal,
} from "@/components/motion/MotionPrimitives";
import HeroPrism from "@/components/landing/HeroPrism";
import HeroSignInBar from "@/components/landing/HeroSignInBar";
import SectionRail from "@/components/landing/SectionRail";
import SolutionShowcase from "@/components/landing/SolutionShowcase";
import IntelligenceExplorer from "@/components/landing/IntelligenceExplorer";
import HowItWorksSection from "@/components/landing/HowItWorksSection";
import ProductShowcase from "@/components/landing/ProductShowcase";
import FeaturesSection from "@/components/landing/FeaturesSection";
import AboutSection from "@/components/landing/AboutSection";
import FaqAccordion from "@/components/landing/FaqAccordion";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  ClockIcon,
  HelpCircleIcon,
} from "@/components/common/Icons";

export const metadata = {
  title: "BriefReady — Turn Unclear Requirements Into Brilliant Projects",
  description:
    "BriefReady AI transforms messy client messages into structured project briefs, verified CONFIRMED/UNCLEAR/MISSING requirements, realistic cost planning ranges, and transparent freelancer collaboration.",
  alternates: {
    canonical: "/",
  },
};

const PROBLEM_CARDS = [
  {
    icon: AlertTriangleIcon,
    code: "RISK_01",
    title: "Subjective Scope",
    desc: "“Make it modern and clean” means one thing to a founder and something completely different to a developer.",
  },
  {
    icon: ClockIcon,
    code: "RISK_02",
    title: "Unspoken Deadlines",
    desc: "“Need it quickly” hides launch dates, milestone gates, and approval windows until it is already too late.",
  },
  {
    icon: HelpCircleIcon,
    code: "RISK_03",
    title: "Silent Gaps",
    desc: "Missing payment providers, content owners, and acceptance criteria quietly trigger rework and missed handoffs.",
  },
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
  {
    q: "Are AI cost and duration estimates guaranteed quotes?",
    a: "No. Estimates are advisory planning ranges in INR or USD derived from project scope, skills, and deliverables so teams can align early. Clients can edit or ignore every suggested value.",
  },
];

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://briefready-lime.vercel.app/#organization",
      name: "BriefReady",
      url: "https://briefready-lime.vercel.app",
      email: "aadav21@gmail.com",
      description:
        "AI-powered project requirement analysis, project brief generation, cost planning, and client-freelancer collaboration platform.",
    },
    {
      "@type": "WebSite",
      "@id": "https://briefready-lime.vercel.app/#website",
      url: "https://briefready-lime.vercel.app",
      name: "BriefReady",
      publisher: { "@id": "https://briefready-lime.vercel.app/#organization" },
    },
    {
      "@type": "SoftwareApplication",
      name: "BriefReady",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: "https://briefready-lime.vercel.app",
      description:
        "Transform unclear client conversations into structured project briefs with verified CONFIRMED, UNCLEAR, and MISSING requirement tracking, cost planning ranges, and role-isolated collaboration.",
      featureList: [
        "AI project requirement analysis",
        "Verbatim source-excerpt verification",
        "Structured project brief generator",
        "Advisory project cost estimation",
        "Freelancer discovery and comparison",
        "Milestones, execution tasks, realtime chat, and project health monitoring",
      ],
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQ_ITEMS.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.a,
        },
      })),
    },
  ],
};

export default function HomePage() {
  return (
    <div className="br-landing">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
      />

      <CosmicBackdrop intensity="full" />
      <ScrollProgressBar />
      <PublicNavbar />
      <SectionRail />

      <main className="br-main">
        {/* 01. CINEMATIC HERO */}
        <section id="home" className="br-hero">
          <div className="br-container br-hero__grid">
            <div className="br-hero__content">
              <div className="br-hero__eyebrow-row">
                <span className="br-eyebrow br-eyebrow--pill">
                  <span className="br-live-dot" aria-hidden="true" />
                  AI REQUIREMENT INTELLIGENCE
                </span>
                <HeroSignInBar />
              </div>

              <WordReveal
                as="h1"
                className="br-hero__title"
                text="Turn Unclear Requirements Into Brilliant Projects."
                accentWords={["Unclear", "Brilliant", "Projects."]}
              />

              <p className="br-hero__lead">
                BriefReady AI transforms conversations into structured project briefs, actionable
                requirements, realistic estimates, and meaningful freelancer connections.
              </p>

              <div className="br-hero__ctas">
                <MagneticWrap>
                  <Link href="/signup" className="br-pill br-pill--primary br-pill--lg">
                    <span>Start Your Project</span>
                    <ArrowUpRightIcon size={17} />
                  </Link>
                </MagneticWrap>
                <Link href="/#how-it-works" className="br-pill br-pill--secondary br-pill--lg">
                  <span>Explore How It Works</span>
                  <ArrowRightIcon size={16} />
                </Link>
              </div>

              <div className="br-hero__metrics" aria-label="Core platform architecture">
                <span><strong>03</strong> Clarity Lanes</span>
                <span><strong>02</strong> Isolated Portals</span>
                <span><strong>33</strong> RLS Tables</span>
                <span><strong>00</strong> Guessed Facts</span>
              </div>
            </div>

            <div className="br-hero__visual">
              <HeroPrism />
            </div>
          </div>
        </section>

        {/* 02. THE PROBLEM */}
        <section id="problem" className="br-section br-section--band">
          <div className="br-watermark" aria-hidden="true">AMBIGUITY</div>

          <div className="br-container br-section__inner">
            <div className="br-split-head">
              <Reveal>
                <span className="br-eyebrow">
                  <span className="br-eyebrow__dot" aria-hidden="true" />
                  02 // THE PROBLEM
                </span>
                <h2 className="br-h2">
                  Most missed deadlines start with <span className="br-text-gradient">one vague sentence.</span>
                </h2>
              </Reveal>
              <Reveal delay={0.08} className="br-split-head__right">
                <p className="br-lead">
                  Scope creep, awkward revisions, and broken handoffs rarely begin with bad code.
                  They begin when teams build on assumptions instead of confirmed facts.
                </p>
              </Reveal>
            </div>

            <StaggerGroup className="br-grid-3">
              {PROBLEM_CARDS.map((card) => {
                const Icon = card.icon;
                return (
                  <StaggerItem key={card.code}>
                    <SpotlightCard tone="violet" className="br-problem-card">
                      <div className="br-feature-card__top">
                        <span className="br-icon-tile br-icon-tile--rose">
                          <Icon size={20} />
                        </span>
                        <span className="br-mono-tag">{card.code}</span>
                      </div>
                      <h3 className="br-feature-card__title">{card.title}</h3>
                      <p className="br-feature-card__desc">{card.desc}</p>
                    </SpotlightCard>
                  </StaggerItem>
                );
              })}
            </StaggerGroup>
          </div>
        </section>

        {/* 03. THE BRIEFREADY SOLUTION */}
        <SolutionShowcase />

        {/* 04. AI REQUIREMENT INTELLIGENCE */}
        <IntelligenceExplorer />

        {/* 05. HOW IT WORKS (7-STAGE PIPELINE) */}
        <HowItWorksSection />

        {/* 06. LIVE PRODUCT SHOWCASE */}
        <ProductShowcase />

        {/* 07. SMART FREELANCER DISCOVERY & 08. PROJECT MANAGEMENT */}
        <FeaturesSection />

        {/* 09. WHY BRIEFREADY */}
        <AboutSection />

        {/* 10. FAQ */}
        <section id="faq" className="br-section br-section--band">
          <div className="br-container">
            <Reveal className="br-section-head br-section-head--center">
              <span className="br-eyebrow">
                <span className="br-eyebrow__dot" aria-hidden="true" />
                10 // FREQUENTLY ASKED
              </span>
              <h2 className="br-h2">
                Honest answers before <span className="br-text-gradient">you commit.</span>
              </h2>
            </Reveal>

            <Reveal delay={0.08} className="br-faq-wrap">
              <FaqAccordion items={FAQ_ITEMS} />
            </Reveal>
          </div>
        </section>

        {/* 11. FINAL CTA */}
        <section id="cta" className="br-section br-cta-section">
          <div className="br-container">
            <Reveal className="br-cta-box">
              <div className="br-cta-box__glow" aria-hidden="true" />
              <span className="br-eyebrow br-eyebrow--pill">
                <span className="br-live-dot" aria-hidden="true" />
                11 // START WITH CLARITY
              </span>
              <h2 className="br-cta-box__title">
                Your Next Great Project Starts With <span className="br-text-gradient">Clarity.</span>
              </h2>
              <p className="br-cta-box__lead">
                Eliminate guesswork between client intent and freelancer execution — inside one
                role-isolated AI workspace.
              </p>
              <div className="br-hero__ctas br-hero__ctas--center">
                <MagneticWrap>
                  <Link href="/signup" className="br-pill br-pill--primary br-pill--lg">
                    <span>Create Free Account</span>
                    <ArrowUpRightIcon size={17} />
                  </Link>
                </MagneticWrap>
                <Link href="/login" className="br-pill br-pill--secondary br-pill--lg">
                  <span>Sign In to Portal</span>
                  <ArrowRightIcon size={16} />
                </Link>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
