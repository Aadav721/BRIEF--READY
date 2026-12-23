import Link from "next/link";
import { ArrowRightIcon } from "@/components/common/Icons";

const STEPS = [
  {
    number: "01",
    title: "Paste the client request",
    description:
      "Copy an email, chat message, or project note directly into the BriefReady input workspace.",
  },
  {
    number: "02",
    title: "Analyse the requirements",
    description:
      "Separate explicit client statements from vague descriptions and ambiguous feature phrases.",
  },
  {
    number: "03",
    title: "Review missing information",
    description:
      "Spot omitted deadlines, deliverables, payment rules, and responsibilities—plus prioritised questions to ask.",
  },
  {
    number: "04",
    title: "Generate an organised project brief",
    description:
      "Refine the editable brief, manage your deliverables checklist, and copy a ready-to-share summary.",
  },
];

export default function HowItWorksSection() {
  return (
    <section id="how-it-works" className="landing-section landing-section--alt">
      <div className="container">
        <div className="section-heading">
          <span className="section-kicker">How It Works</span>
          <h2 className="section-title">Four steps from vague email to aligned brief</h2>
          <p className="section-subtitle">
            A structured workflow designed to surface risk early—never filling client gaps with
            guesses.
          </p>
        </div>

        <ol className="steps-grid">
          {STEPS.map((step) => (
            <li key={step.number} className="step-card">
              <span className="step-card__num">{step.number}</span>
              <h3 className="step-card__title">{step.title}</h3>
              <p className="step-card__desc">{step.description}</p>
            </li>
          ))}
        </ol>

        <div className="steps-cta">
          <Link href="/create" className="btn btn--primary">
            <span>Try the Request Workspace</span>
            <ArrowRightIcon size={16} />
          </Link>
        </div>
      </div>
    </section>
  );
}
