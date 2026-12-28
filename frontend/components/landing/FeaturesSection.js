import Link from "next/link";
import { ParallaxWatermark, SectionReveal } from "@/components/visual/ScrollReveal";

const NODES = [
  {
    num: "NODE_01",
    tag: "GEMINI AI",
    title: "Verbatim Excerpt Extraction",
    description:
      "Every CONFIRMED and UNCLEAR requirement must quote an exact substring of the client's message — zero fabricated facts or guessed deadlines.",
  },
  {
    num: "NODE_02",
    tag: "CLARIFY",
    title: "Prioritised Gap Surface",
    description:
      "Missing timelines, budgets, page lists, and provider ownership stay marked To Be Confirmed with High, Medium, and Low clarification questions.",
  },
  {
    num: "NODE_03",
    tag: "ISOLATED",
    title: "Strict Dual-Role Portals",
    description:
      "Clients create and approve briefs; freelancers work from read-only approved specs with the AI Assistant and Task Planner — enforced by PostgreSQL RLS.",
  },
  {
    num: "NODE_04",
    tag: "DELIVERY",
    title: "Realtime Collaboration & Trust",
    description:
      "Execution tasks, private storage attachments, live chat, meeting scheduling, and manual certificate verification in one unified workspace.",
  },
];

export default function FeaturesSection() {
  return (
    <section id="features" className="cx-section cx-section--screen">
      <ParallaxWatermark side="right">RESONANCE</ParallaxWatermark>
      <div className="cx-container">
        <SectionReveal>
          <div className="cx-eyebrow">
            <span className="cx-eyebrow__dot" aria-hidden="true" />
            <span className="cx-eyebrow__rule" aria-hidden="true" />
            <span>03 // Convergence &amp; Capabilities</span>
          </div>

          <h2 className="cx-section__title">
            Precision across <span className="cx-gradient-amber">every layer</span> of delivery.
          </h2>
        </SectionReveal>

        <div className="cx-nodes-2x2">
          {NODES.map((feat, idx) => (
            <SectionReveal key={feat.num} delay={idx * 0.08}>
              <article className="cx-node-card cx-spotlight">
                <div className="cx-node-card__meta">
                  <span>{feat.num}</span>
                  <span className="cx-pill">{feat.tag}</span>
                </div>
                <h3 className="cx-node-card__title">{feat.title}</h3>
                <p className="cx-node-card__desc">{feat.description}</p>
              </article>
            </SectionReveal>
          ))}
        </div>

        <SectionReveal delay={0.2}>
          <div className="cx-center-cta">
            <Link href="/features" className="cx-btn cx-btn--ghost-light">
              <span>Explore All Platform Features</span>
              <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </SectionReveal>
      </div>
    </section>
  );
}
