const FEATURES = [
  {
    num: "NODE_01",
    tag: "GEMINI AI",
    title: "Smart Requirement Analysis",
    description:
      "Break down raw emails, chat threads, and messy client notes into structured requirement items instead of scanning walls of text.",
  },
  {
    num: "NODE_02",
    tag: "EXCERPT CHECK",
    title: "Confirmed, Unclear & Missing",
    description:
      "Keep explicit client statements backed by verbatim source excerpts cleanly separated from vague phrases and omitted details.",
  },
  {
    num: "NODE_03",
    tag: "STRUCTURED",
    title: "Automatic Brief Generation",
    description:
      "Organise overview, objectives, constraints, timeline, and responsibilities into one consistent brief—leaving gaps marked To Be Confirmed.",
  },
  {
    num: "NODE_04",
    tag: "WORKFLOW",
    title: "Deliverables & Milestones",
    description:
      "Track concrete deliverables with interactive checklists, client review states, completion progress, and clear ownership.",
  },
  {
    num: "NODE_05",
    tag: "PRIORITISED",
    title: "Clarification Questions",
    description:
      "Group follow-up questions by High, Medium, and Low priority so you resolve scope blockers before writing a single line of code.",
  },
  {
    num: "NODE_06",
    tag: "PORTALS",
    title: "Client–Freelancer Collaboration",
    description:
      "Publish approved briefs, compare matched freelancers, chat in realtime, share private files, schedule meetings, and log project history.",
  },
];

export default function FeaturesSection() {
  return (
    <section id="features" className="cx-section">
      <div className="cx-watermark cx-watermark--right" aria-hidden="true">
        MODULES
      </div>
      <div className="cx-container">
        <div className="cx-eyebrow">
          <span className="cx-eyebrow__dot" aria-hidden="true" />
          <span className="cx-eyebrow__rule" aria-hidden="true" />
          <span>04 // Six Core Modules</span>
        </div>

        <h2 className="cx-section__title">
          Built for <span className="cx-gradient-amber">precision</span> across both portals.
        </h2>

        <div className="cx-nodes-grid">
          {FEATURES.map((feat) => (
            <article key={feat.num} className="cx-node-card">
              <div className="cx-node-card__meta">
                <span>{feat.num}</span>
                <span className="cx-pill">{feat.tag}</span>
              </div>
              <h3 className="cx-node-card__title">{feat.title}</h3>
              <p className="cx-node-card__desc">{feat.description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
