const FEATURES = [
  {
    num: "01",
    tag: "GEMINI AI",
    title: "Smart Requirement Analysis",
    description:
      "Break down raw emails, chat threads, and messy client notes into structured requirement items instead of scanning walls of text.",
  },
  {
    num: "02",
    tag: "EXCERPT CHECK",
    title: "Confirmed, Unclear & Missing",
    description:
      "Keep explicit client statements backed by verbatim source excerpts cleanly separated from vague phrases and omitted details.",
  },
  {
    num: "03",
    tag: "STRUCTURED",
    title: "Automatic Brief Generation",
    description:
      "Organise overview, objectives, constraints, timeline, and responsibilities into one consistent brief—leaving gaps marked To Be Confirmed.",
  },
  {
    num: "04",
    tag: "WORKFLOW",
    title: "Deliverables & Milestones",
    description:
      "Track concrete deliverables with interactive checklists, client review states, completion progress, and clear ownership.",
  },
  {
    num: "05",
    tag: "PRIORITISED",
    title: "Clarification Questions",
    description:
      "Group follow-up questions by High, Medium, and Low priority so you resolve scope blockers before writing a single line of code.",
  },
  {
    num: "06",
    tag: "PORTALS",
    title: "Client–Freelancer Collaboration",
    description:
      "Publish approved briefs, compare matched freelancers, chat in realtime, share private files, schedule meetings, and log project history.",
  },
];

export default function FeaturesSection() {
  return (
    <section id="features" className="ed-section">
      <div className="ed-container">
        <div className="ed-eyebrow">
          <span>
            <span className="ed-eyebrow__bracket">[ 04 ]</span> //{" "}
            <strong>SIX CORE MODULES</strong>
          </span>
          <span>CLIENT + FREELANCER WORKSPACES</span>
        </div>

        <div className="ed-features-grid">
          {FEATURES.map((feat) => (
            <article key={feat.num} className="ed-cell">
              <div className="ed-cell__meta">
                <span>{feat.num}</span>
                <span>{feat.tag}</span>
              </div>
              <h3 className="ed-cell__title">{feat.title}</h3>
              <p className="ed-cell__desc">{feat.description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
