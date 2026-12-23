import {
  SparklesIcon,
  LayersIcon,
  FileTextIcon,
  ListChecksIcon,
  MessageSquareIcon,
  EditIcon,
} from "@/components/common/Icons";

const FEATURES = [
  {
    icon: SparklesIcon,
    title: "Smart Requirement Analysis",
    description:
      "Break down raw emails, chat threads, and messy client notes into structured requirement items instead of scanning walls of text.",
  },
  {
    icon: LayersIcon,
    title: "Confirmed, Unclear & Missing Classification",
    description:
      "Keep explicit client statements backed by source excerpts cleanly separated from vague phrases and omitted project details.",
  },
  {
    icon: FileTextIcon,
    title: "Automatic Project Brief Generation",
    description:
      "Organise overview, objectives, constraints, timeline, and responsibilities into one consistent brief—leaving gaps marked To Be Confirmed.",
  },
  {
    icon: ListChecksIcon,
    title: "Deliverables Checklist",
    description:
      "Track concrete deliverables with interactive checkboxes, inline editing, completion progress, and clear item ownership labels.",
  },
  {
    icon: MessageSquareIcon,
    title: "Client Clarification Questions",
    description:
      "Group follow-up questions by High, Medium, and Low priority so you resolve scope blockers before writing a single line of code.",
  },
  {
    icon: EditIcon,
    title: "Editable Project Briefs",
    description:
      "Refine every section as client answers arrive, add custom requirements or deliverables, and copy a formatted Markdown brief in one click.",
  },
];

export default function FeaturesSection() {
  return (
    <section id="features" className="landing-section">
      <div className="container">
        <div className="section-heading">
          <span className="section-kicker">Features</span>
          <h2 className="section-title">Built for clarity before kickoff</h2>
          <p className="section-subtitle">
            Everything freelancers and small engineering teams need to turn ambiguous client
            requests into shared, unambiguous project briefs.
          </p>
        </div>

        <div className="feature-grid">
          {FEATURES.map(({ icon: Icon, title, description }) => (
            <article key={title} className="feature-card">
              <div className="feature-card__icon">
                <Icon size={20} />
              </div>
              <h3 className="feature-card__title">{title}</h3>
              <p className="feature-card__desc">{description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
