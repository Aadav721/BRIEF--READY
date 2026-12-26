import Link from "next/link";
import PublicNavbar from "@/components/layout/PublicNavbar";
import Footer from "@/components/layout/Footer";
import CosmicBackdrop from "@/components/motion/CosmicBackdrop";
import { Reveal, SpotlightCard, StaggerGroup, StaggerItem } from "@/components/motion/MotionPrimitives";
import { ArrowUpRightIcon, ShieldCheckIcon } from "@/components/common/Icons";

export const metadata = {
  title: "About BriefReady — Clarity, Role Isolation & Transparent AI",
  description:
    "Learn how BriefReady protects clarity between clients and freelancers through verbatim source-excerpt verification, PostgreSQL Row Level Security, private storage, and human-led verification.",
  alternates: { canonical: "/about" },
};

const PRINCIPLES = [
  {
    code: "PRINCIPLE_01",
    title: "Assumptions never become facts",
    desc: "Any requirement classified as CONFIRMED or UNCLEAR must quote an exact substring of the client's submitted request.",
  },
  {
    code: "PRINCIPLE_02",
    title: "Unknowns stay To Be Confirmed",
    desc: "Deadlines, budgets, hosting accounts, and third-party providers are never fabricated to make a document look complete.",
  },
  {
    code: "PRINCIPLE_03",
    title: "Strict Client–Freelancer separation",
    desc: "Role boundaries are locked in PostgreSQL and enforced across FastAPI endpoints, RLS policies, route guards, and navigation.",
  },
  {
    code: "PRINCIPLE_04",
    title: "Zero fake social proof",
    desc: "BriefReady never displays invented star ratings, fabricated reviews, or automated certificate approvals without proof.",
  },
];

const BREADCRUMB_LD = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: "https://briefready-lime.vercel.app/" },
    { "@type": "ListItem", position: 2, name: "About", item: "https://briefready-lime.vercel.app/about" },
  ],
};

export default function AboutPage() {
  return (
    <div className="br-landing">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(BREADCRUMB_LD) }}
      />
      <CosmicBackdrop intensity="subtle" />
      <PublicNavbar />

      <main className="br-main br-subpage">
        <section className="br-subpage-hero">
          <div className="br-container">
            <Reveal>
              <span className="br-eyebrow br-eyebrow--pill">
                <ShieldCheckIcon size={13} />
                ABOUT BRIEFREADY
              </span>
              <h1 className="br-subpage-title">
                Clarity before <span className="br-text-gradient">a single line of code.</span>
              </h1>
              <p className="br-lead br-subpage-lead">
                BriefReady was built to eliminate the most expensive failure mode in software and
                creative projects: building from vague messages instead of shared, verified scope.
              </p>
            </Reveal>
          </div>
        </section>

        <section className="br-section">
          <div className="br-container">
            <StaggerGroup className="br-grid-2">
              {PRINCIPLES.map((item) => (
                <StaggerItem key={item.code}>
                  <SpotlightCard tone="violet" className="br-node-card">
                    <div className="br-node-card__head">
                      <span className="br-mono-tag br-c-accent">{item.code}</span>
                      <span className="br-node-dot" aria-hidden="true" />
                    </div>
                    <h2 className="br-node-card__title">{item.title}</h2>
                    <p className="br-node-card__detail">{item.desc}</p>
                  </SpotlightCard>
                </StaggerItem>
              ))}
            </StaggerGroup>

            <Reveal className="br-subpage-cta">
              <div className="br-glass-panel br-subpage-cta__card">
                <h2 className="br-h3">Ready to try the workflow live?</h2>
                <p className="br-lead">
                  Open a Client or Freelancer account and experience structured AI requirements inside
                  an RLS-protected workspace.
                </p>
                <Link href="/signup" className="br-pill br-pill--primary">
                  <span>Create Free Account</span>
                  <ArrowUpRightIcon size={16} />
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
