import Link from "next/link";
import PublicNavbar from "@/components/layout/PublicNavbar";
import Footer from "@/components/layout/Footer";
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

const TICKER_LIME = [
  "VERBATIM EXCERPTS ONLY",
  "DEADLINES STAY HONEST",
  "CONFIRMED · UNCLEAR · MISSING",
  "AI NEVER AUTO-APPROVES",
];

const TICKER_PINK = [
  "ZERO FABRICATED RATINGS",
  "RLS ISOLATED WORKSPACES",
  "APPROVE BEFORE YOU BUILD",
  "REALTIME COLLABORATION",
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

const MODULE_POSTERS = [
  {
    href: "/login/client",
    variant: "navy",
    code: "MOD 01",
    role: "CLIENT PORTAL",
    line1: "BRIEF",
    line2: "STUDIO",
    outlineSecond: true,
    meta: "GEMINI AI · EXCERPTS",
  },
  {
    href: "/login/client",
    variant: "lime",
    code: "MOD 02",
    role: "CLIENT PORTAL",
    line1: "COST",
    line2: "ESTIMATOR",
    outlineSecond: true,
    meta: "PLANNING RANGES",
  },
  {
    href: "/login/freelancer",
    variant: "cream",
    code: "MOD 03",
    role: "FREELANCER",
    line1: "SMART",
    line2: "MATCHES",
    outlineSecond: true,
    meta: "SKILL SCORING",
  },
  {
    href: "/login/freelancer",
    variant: "pink",
    code: "MOD 04",
    role: "FREELANCER",
    line1: "PROJECT",
    line2: "ASSISTANT",
    outlineSecond: true,
    meta: "READ-ONLY Q&A",
  },
  {
    href: "/login/freelancer",
    variant: "red",
    code: "MOD 05",
    role: "FREELANCER",
    line1: "TASK",
    line2: "PLANNER",
    outlineSecond: true,
    meta: "AI BREAKDOWN",
  },
  {
    href: "/login",
    variant: "navy",
    code: "MOD 06",
    role: "BOTH ROLES",
    line1: "LIVE",
    line2: "COLLAB",
    outlineSecond: true,
    meta: "CHAT · FILES · REVIEWS",
  },
];

export default function HomePage() {
  return (
    <div className="ed-page">
      <PublicNavbar />

      <main>
        {/* Hero */}
        <section id="home" className="ed-hero">
          <div className="ed-container">
            <div className="ed-eyebrow">
              <span>
                <span className="ed-eyebrow__bracket">[ BRIEFREADY ]</span> //{" "}
                <strong>CLARITY BEFORE CODE</strong>
              </span>
              <span>AI REQUIREMENT ANALYSIS PLATFORM</span>
            </div>

            <HeroSignInBar />

            <div className="ed-hero__grid">
              <div>
                <h1 className="ed-hero__title">
                  Turn unclear requests into <em>clear</em> project briefs.
                </h1>

                <div className="ed-hero__metrics" aria-label="Platform pillars">
                  <span><strong>03</strong> Classifications</span>
                  <span><strong>02</strong> Isolated Portals</span>
                  <span><strong>33</strong> RLS Tables</span>
                  <span><strong>00</strong> Guessed Facts</span>
                </div>

                <p className="ed-hero__manifesto">
                  <span className="ed-dropcap" aria-hidden="true">S</span>
                  top guessing what your clients mean. BriefReady turns incomplete emails and
                  chat threads into structured, editable project briefs—backing every confirmed
                  fact with the client&apos;s exact words while flagging vague phrases and gaps.
                </p>

                <div className="ed-hero__actions">
                  <Link href="/create" className="ed-btn ed-btn--primary">
                    <span>Create Your First Brief</span>
                    <span aria-hidden="true">↗</span>
                  </Link>
                  <Link href="/#how-it-works" className="ed-btn ed-btn--secondary">
                    <span>Explore How It Works</span>
                    <span aria-hidden="true">↓</span>
                  </Link>
                </div>

                <p className="ed-hero__footnote">
                  CONFIRMED · UNCLEAR · MISSING — POWERED BY GEMINI AI &amp; SUPABASE RLS
                </p>
              </div>

              <AnalysisPreview />
            </div>
          </div>
        </section>

        {/* Section 01 — Why It Exists */}
        <section className="ed-section">
          <div className="ed-container">
            <div className="ed-eyebrow">
              <span>
                <span className="ed-eyebrow__bracket">[ 01 ]</span> //{" "}
                <strong>WHY IT EXISTS</strong>
              </span>
              <span>THE COST OF AMBIGUITY</span>
            </div>

            <div className="ed-why-grid">
              <h2 className="ed-serif-statement">
                Most client requests are things you <em>guess.</em> Very few are things you{" "}
                <em>know.</em>
              </h2>

              <div className="ed-prose-col">
                <p>
                  Missed deadlines, unpaid revisions, and awkward handoffs rarely start with bad
                  engineering. They start with one sentence that meant one thing to a client and
                  another to a developer.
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

        {/* Section 02 — What We Believe */}
        <section className="ed-section">
          <div className="ed-container">
            <div className="ed-eyebrow">
              <span>
                <span className="ed-eyebrow__bracket">[ 02 ]</span> //{" "}
                <strong>WHAT WE BELIEVE</strong>
              </span>
              <span>FOUR NON-NEGOTIABLE RULES</span>
            </div>

            <ol className="ed-manifesto-list">
              {BELIEFS.map((item) => (
                <li key={item.num} className="ed-manifesto-row">
                  <span className="ed-manifesto-row__num">{item.num}</span>
                  <p className="ed-manifesto-row__text">{item.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Full-Bleed Dark Band with Crossed Diagonal Ticker Ribbons */}
        <section className="ed-dark-band" aria-label="BriefReady core manifesto">
          <div className="ed-container">
            <p className="ed-dark-band__headline">
              STOP GUESSING. SHIP WITH PROOF.
            </p>
          </div>

          <div className="ed-ribbons" aria-hidden="true">
            <div className="ed-ribbon ed-ribbon--lime">
              <div className="ed-ribbon__track">
                {[...TICKER_LIME, ...TICKER_LIME, ...TICKER_LIME, ...TICKER_LIME].map((txt, idx) => (
                  <span key={`l-${idx}`}>{txt} ↗</span>
                ))}
              </div>
            </div>
            <div className="ed-ribbon ed-ribbon--pink">
              <div className="ed-ribbon__track">
                {[...TICKER_PINK, ...TICKER_PINK, ...TICKER_PINK, ...TICKER_PINK].map((txt, idx) => (
                  <span key={`p-${idx}`}>{txt} ↘</span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Section 03 — How It Works */}
        <HowItWorksSection />

        {/* Section 04 — Six Core Modules */}
        <FeaturesSection />

        {/* Section 05 — Transparency & Verification */}
        <AboutSection />

        {/* Section 06 — FAQ */}
        <section id="faq" className="ed-section">
          <div className="ed-container">
            <div className="ed-eyebrow">
              <span>
                <span className="ed-eyebrow__bracket">[ 06 ]</span> //{" "}
                <strong>FREQUENTLY ASKED</strong>
              </span>
              <span>HONEST ANSWERS</span>
            </div>

            <div className="ed-faq-list">
              {FAQ_ITEMS.map((item) => (
                <article key={item.q} className="ed-faq-item">
                  <h3 className="ed-faq-item__q">{item.q}</h3>
                  <p className="ed-faq-item__a">{item.a}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Section 07 — Poster Showcase Grid */}
        <section id="modules" className="ed-section">
          <div className="ed-container">
            <div className="ed-eyebrow">
              <span>
                <span className="ed-eyebrow__bracket">[ 07 ]</span> //{" "}
                <strong>PLATFORM ARCHIVE</strong>
              </span>
              <span>CHOOSE YOUR WORKSPACE</span>
            </div>

            <div className="ed-poster-grid">
              {MODULE_POSTERS.map((card) => (
                <Link
                  key={card.code}
                  href={card.href}
                  className={`ed-poster ed-poster--${card.variant}`}
                >
                  <div className="ed-poster__top">
                    <span>{card.code}</span>
                    <span>{card.role}</span>
                  </div>
                  <div className="ed-poster__title">
                    <span>{card.line1}</span>
                    <span className={card.outlineSecond ? "ed-poster__outline" : ""}>
                      {card.line2}
                    </span>
                  </div>
                  <div className="ed-poster__bottom">
                    <span>{card.meta}</span>
                    <span aria-hidden="true">↗</span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
