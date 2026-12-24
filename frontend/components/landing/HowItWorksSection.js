import Link from "next/link";

const STEPS = [
  {
    number: "01",
    label: "INPUT",
    title: "Paste",
    description:
      "Copy an email, chat message, or project note directly into the BriefReady client workspace.",
  },
  {
    number: "02",
    label: "CLASSIFY",
    title: "Analyse",
    description:
      "Separate explicit client statements with verbatim excerpts from vague descriptions and ambiguous feature phrases.",
  },
  {
    number: "03",
    label: "SURFACE",
    title: "Clarify",
    description:
      "Spot omitted deadlines, deliverables, payment rules, and responsibilities—plus prioritised questions to ask.",
  },
  {
    number: "04",
    label: "APPROVE",
    title: "Align",
    description:
      "Refine the editable brief, publish it to matched freelancers, manage milestones, and export Markdown in one click.",
  },
];

export default function HowItWorksSection() {
  return (
    <section id="how-it-works" className="ed-section">
      <div className="ed-container">
        <div className="ed-eyebrow">
          <span>
            <span className="ed-eyebrow__bracket">[ 03 ]</span> //{" "}
            <strong>HOW IT WORKS</strong>
          </span>
          <span>FOUR PHASES · ZERO GUESSING</span>
        </div>

        <ol className="ed-steps-grid">
          {STEPS.map((step) => (
            <li key={step.number} className="ed-cell">
              <div className="ed-cell__meta">
                <span>{step.number}</span>
                <span>{step.label}</span>
              </div>
              <h3 className="ed-cell__title">{step.title}</h3>
              <p className="ed-cell__desc">{step.description}</p>
            </li>
          ))}
        </ol>

        <Link href="/create" className="ed-banner-link">
          <span>Open the client requirement studio &amp; run live analysis</span>
          <span aria-hidden="true">↗</span>
        </Link>
      </div>
    </section>
  );
}
