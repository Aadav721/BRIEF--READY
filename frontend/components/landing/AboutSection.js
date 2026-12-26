"use client";

import {
  Reveal,
  SpotlightCard,
  StaggerGroup,
  StaggerItem,
} from "@/components/motion/MotionPrimitives";

const NODES = [
  {
    code: "NODE_01",
    title: "Verbatim Excerpt Proof",
    detail:
      "Every CONFIRMED and UNCLEAR requirement must quote an exact substring of the submitted request—blocking hallucinated facts before they enter scope.",
  },
  {
    code: "NODE_02",
    title: "Locked Role Isolation",
    detail:
      "Supabase Auth with Client, Freelancer, and Admin permissions enforced across navigation, route guards, FastAPI endpoints, and PostgreSQL RLS.",
  },
  {
    code: "NODE_03",
    title: "33 RLS-Protected Tables",
    detail:
      "Zero anonymous write policies. Every private project, message, attachment, and profile query respects strict row-level ownership.",
  },
  {
    code: "NODE_04",
    title: "Private Signed Storage",
    detail:
      "Certificates, profile photos, reference documents, and chat attachments live in private buckets served via short-lived signed URLs.",
  },
  {
    code: "NODE_05",
    title: "Human-Led Verification",
    detail:
      "OCR and heuristic checks assist review but can never auto-mark a freelancer certificate VERIFIED or reject a credential without proof.",
  },
  {
    code: "NODE_06",
    title: "Honest AI Approximations",
    detail:
      "Cost ranges, duration estimates, and health indicators are clearly labeled advisory planning guides—never guaranteed bids or silent approvals.",
  },
];

export default function AboutSection() {
  return (
    <section id="why" className="br-section">
      <div className="br-container">
        <Reveal className="br-section-head">
          <span className="br-eyebrow">
            <span className="br-eyebrow__dot" aria-hidden="true" />
            09 // WHY BRIEFREADY
          </span>
          <h2 className="br-h2">
            Engineered for <span className="br-text-gradient">trust and transparency.</span>
          </h2>
          <p className="br-lead">
            No black boxes, no invented deadlines, no fake star ratings. Every architectural choice
            protects clarity between clients and freelancers.
          </p>
        </Reveal>

        <StaggerGroup className="br-grid-3 br-node-grid">
          {NODES.map((node) => (
            <StaggerItem key={node.code}>
              <SpotlightCard tone="violet" className="br-node-card">
                <div className="br-node-card__head">
                  <span className="br-mono-tag br-c-accent">{node.code}</span>
                  <span className="br-node-dot" aria-hidden="true" />
                </div>
                <h3 className="br-node-card__title">{node.title}</h3>
                <p className="br-node-card__detail">{node.detail}</p>
              </SpotlightCard>
            </StaggerItem>
          ))}
        </StaggerGroup>
      </div>
    </section>
  );
}
