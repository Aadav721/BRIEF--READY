import Link from "next/link";
import PublicNavbar from "@/components/layout/PublicNavbar";
import Footer from "@/components/layout/Footer";
import CosmicBackdrop from "@/components/motion/CosmicBackdrop";
import { Reveal, SpotlightCard, StaggerGroup, StaggerItem } from "@/components/motion/MotionPrimitives";
import {
  ArrowUpRightIcon,
  AwardIcon,
  CalendarIcon,
  CheckSquareIcon,
  CpuIcon,
  DollarIcon,
  FileTextIcon,
  MessageSquareIcon,
  SearchCheckIcon,
  ShieldCheckIcon,
  TrendingUpIcon,
  UsersIcon,
} from "@/components/common/Icons";

export const metadata = {
  title: "Features — AI Project Brief Generator & Requirement Management",
  description:
    "Explore BriefReady features: AI project requirements analysis, verbatim source-excerpt verification, structured project brief generation, cost estimation, freelancer matching, and client-freelancer collaboration.",
  alternates: { canonical: "/features" },
};

const FEATURE_GROUPS = [
  {
    icon: CpuIcon,
    tone: "violet",
    tag: "CLIENT STUDIO",
    title: "AI Project Requirements Analysis",
    desc: "Break raw emails, notes, and chat threads into structured requirement items backed by Gemini AI and FastAPI validation.",
  },
  {
    icon: SearchCheckIcon,
    tone: "cyan",
    tag: "EXCERPT CHECK",
    title: "Confirmed, Unclear & Missing Lanes",
    desc: "Separate explicit statements (with verbatim quotes) from vague adjectives and omitted details marked To Be Confirmed.",
  },
  {
    icon: FileTextIcon,
    tone: "violet",
    tag: "BRIEF GENERATOR",
    title: "Structured Project Brief Editor",
    desc: "Refine objective, audience, scope, acceptance criteria, constraints, and responsibilities—then export Markdown or save to a project.",
  },
  {
    icon: DollarIcon,
    tone: "cyan",
    tag: "PLANNING RANGES",
    title: "Advisory Project Cost Estimation",
    desc: "Generate editable complexity, cost range (INR/USD), and duration approximations grounded in deliverables and skills.",
  },
  {
    icon: UsersIcon,
    tone: "violet",
    tag: "DISCOVERY",
    title: "Smart Freelancer Matching & Compare",
    desc: "Filter published freelancer profiles by skill, specialization, and availability, and compare up to 3 candidates side by side.",
  },
  {
    icon: AwardIcon,
    tone: "cyan",
    tag: "TRUST",
    title: "Transparent Verification Status",
    desc: "Identity verification and certificate verification stay strictly separate. Automated checks never auto-approve credentials.",
  },
  {
    icon: CheckSquareIcon,
    tone: "violet",
    tag: "EXECUTION",
    title: "Milestones & Execution Tasks",
    desc: "Track deliverables through submission, feedback, revision requests, and final client approval.",
  },
  {
    icon: MessageSquareIcon,
    tone: "cyan",
    tag: "COLLABORATION",
    title: "Realtime Messaging & Private Files",
    desc: "Supabase Realtime chat threads paired with private storage buckets and short-lived signed download links.",
  },
  {
    icon: CalendarIcon,
    tone: "violet",
    tag: "COORDINATION",
    title: "Meetings, Reviews & Dispute Logs",
    desc: "Keep scheduling, reviews, project history, and dispute records organized inside party-isolated workspaces.",
  },
  {
    icon: TrendingUpIcon,
    tone: "cyan",
    tag: "HEALTH MONITOR",
    title: "Rule-Based Project Health",
    desc: "Surface ON TRACK, AT RISK, and DELAYED states from actual milestones, submissions, deadlines, and activity.",
  },
  {
    icon: ShieldCheckIcon,
    tone: "violet",
    tag: "SECURITY",
    title: "33 RLS-Protected Tables",
    desc: "Strict PostgreSQL Row Level Security across Client, Freelancer, and Admin roles with zero anonymous write policies.",
  },
];

const BREADCRUMB_LD = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: "https://briefready-lime.vercel.app/" },
    { "@type": "ListItem", position: 2, name: "Features", item: "https://briefready-lime.vercel.app/features" },
  ],
};

export default function FeaturesPage() {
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
                <span className="br-live-dot" aria-hidden="true" />
                PLATFORM CAPABILITIES
              </span>
              <h1 className="br-subpage-title">
                Everything required to move from <span className="br-text-gradient">vague request to delivery.</span>
              </h1>
              <p className="br-lead br-subpage-lead">
                BriefReady pairs AI project requirement management with structured briefs,
                advisory cost planning, freelancer discovery, and role-isolated execution tools.
              </p>
              <div className="br-hero__ctas">
                <Link href="/signup" className="br-pill br-pill--primary">
                  <span>Start Your Project</span>
                  <ArrowUpRightIcon size={16} />
                </Link>
                <Link href="/about" className="br-pill br-pill--secondary">
                  <span>How Trust Works</span>
                </Link>
              </div>
            </Reveal>
          </div>
        </section>

        <section className="br-section">
          <div className="br-container">
            <StaggerGroup className="br-grid-3">
              {FEATURE_GROUPS.map((feat) => {
                const Icon = feat.icon;
                return (
                  <StaggerItem key={feat.title}>
                    <SpotlightCard tone={feat.tone} className="br-feature-card">
                      <div className="br-feature-card__top">
                        <span className={`br-icon-tile br-icon-tile--${feat.tone}`}>
                          <Icon size={20} />
                        </span>
                        <span className="br-mono-tag">{feat.tag}</span>
                      </div>
                      <h2 className="br-feature-card__title">{feat.title}</h2>
                      <p className="br-feature-card__desc">{feat.desc}</p>
                    </SpotlightCard>
                  </StaggerItem>
                );
              })}
            </StaggerGroup>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
