import Link from "next/link";
import { ShieldCheckIcon, ArrowRightIcon } from "@/components/common/Icons";

export default function AboutSection() {
  return (
    <section id="about" className="landing-section">
      <div className="container">
        <div className="about-panel">
          <div className="about-panel__content">
            <span className="section-kicker">About BriefReady</span>
            <h2 className="section-title">Assumptions are never confirmed requirements</h2>
            <p className="about-panel__text">
              Missed deadlines and scope creep usually start with a single sentence that meant
              one thing to a client and another to a developer. BriefReady is built around one
              non-negotiable rule: only explicitly quoted client statements belong in{" "}
              <strong>CONFIRMED</strong>. Everything vague is flagged{" "}
              <strong>UNCLEAR</strong>, and every omission stays <strong>MISSING</strong>{" "}
              until confirmed.
            </p>
            <div className="about-panel__actions">
              <Link href="/create" className="btn btn--primary">
                <span>Create Your First Brief</span>
                <ArrowRightIcon size={16} />
              </Link>
              <Link href="/analysis" className="btn btn--secondary">
                Explore Analysis Workspace
              </Link>
            </div>
          </div>

          <div className="about-panel__card">
            <div className="about-panel__card-icon">
              <ShieldCheckIcon size={22} />
            </div>
            <h3>Current Development Transparency</h3>
            <ul className="transparency-list">
              <li>
                <span className="dot dot--green" aria-hidden="true" />
                <span>AI requirement analysis active (strict verbatim excerpt checks)</span>
              </li>
              <li>
                <span className="dot dot--green" aria-hidden="true" />
                <span>Editable briefs, deliverables checklist &amp; Markdown export ready</span>
              </li>
              <li>
                <span className="dot dot--green" aria-hidden="true" />
                <span>Supabase Auth, Client–Freelancer portals &amp; RLS database active</span>
              </li>
              <li>
                <span className="dot dot--amber" aria-hidden="true" />
                <span>Local development build · Certificate issuer APIs pending (manual review active)</span>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
