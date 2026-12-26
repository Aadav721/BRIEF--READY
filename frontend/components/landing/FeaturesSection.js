"use client";

import Link from "next/link";
import AmbientVideo from "@/components/motion/AmbientVideo";
import {
  Reveal,
  SpotlightCard,
  StaggerGroup,
  StaggerItem,
} from "@/components/motion/MotionPrimitives";
import {
  ArrowRightIcon,
  AwardIcon,
  CalendarIcon,
  CheckSquareIcon,
  LayersIcon,
  MessageSquareIcon,
  SearchCheckIcon,
  ShieldCheckIcon,
  TrendingUpIcon,
  UsersIcon,
} from "@/components/common/Icons";

const DISCOVERY_PILLARS = [
  {
    icon: SearchCheckIcon,
    title: "Multi-Facet Search",
    desc: "Filter published freelancer profiles by skill, specialization, and live availability status without sifting through noise.",
    tag: "FILTER & SORT",
  },
  {
    icon: AwardIcon,
    title: "Honest Verification",
    desc: "Identity verification and certificate verification stay strictly separate. OCR signals never auto-mark a credential Verified.",
    tag: "ZERO FAKE BADGES",
  },
  {
    icon: UsersIcon,
    title: "Compare Up to 3",
    desc: "Evaluate skills, experience, portfolios, and verified credentials side by side before sending a project invitation.",
    tag: "SIDE-BY-SIDE",
  },
];

const EXECUTION_ITEMS = [
  {
    icon: LayersIcon,
    title: "Milestones & Reviews",
    desc: "Track deliverables through submission, client feedback, revisions, and approval states.",
  },
  {
    icon: CheckSquareIcon,
    title: "Execution Tasks",
    desc: "Break approved briefs into actionable tasks for both client visibility and freelancer execution.",
  },
  {
    icon: MessageSquareIcon,
    title: "Realtime Chat & Private Files",
    desc: "Supabase Realtime messaging with party-only RLS buckets and short-lived signed download links.",
  },
  {
    icon: CalendarIcon,
    title: "Meetings & Project History",
    desc: "Schedule syncs and preserve a complete auditable log of decisions, reviews, and dispute records.",
  },
  {
    icon: TrendingUpIcon,
    title: "Project Health Monitor",
    desc: "Rule-based ON TRACK, AT RISK, and DELAYED alerts computed strictly from real project progress.",
  },
  {
    icon: ShieldCheckIcon,
    title: "Strict Role Boundaries",
    desc: "Clients own briefs and budgets; freelancers work from read-only approved specs and dedicated planners.",
  },
];

export default function FeaturesSection() {
  return (
    <>
      {/* Section 07 — Smart Freelancer Discovery */}
      <section id="discovery" className="br-section br-section--media">
        <AmbientVideo
          src="/media/data-horizon.mp4"
          poster="/media/data-horizon-poster.jpg"
          opacity={0.34}
        />

        <div className="br-container br-section__inner">
          <div className="br-split-head">
            <Reveal>
              <span className="br-eyebrow">
                <span className="br-eyebrow__dot" aria-hidden="true" />
                07 // SMART FREELANCER DISCOVERY
              </span>
              <h2 className="br-h2">
                Match on real skills, <span className="br-text-gradient">not inflated stars.</span>
              </h2>
            </Reveal>
            <Reveal delay={0.08} className="br-split-head__right">
              <p className="br-lead">
                Zero fabricated ratings or synthetic reviews. Discover published talent using
                genuine skills, portfolios, and transparent verification statuses.
              </p>
              <Link href="/freelancers" className="br-inline-cta">
                <span>Browse Talent Directory</span>
                <ArrowRightIcon size={15} />
              </Link>
            </Reveal>
          </div>

          <StaggerGroup className="br-grid-3">
            {DISCOVERY_PILLARS.map((item) => {
              const Icon = item.icon;
              return (
                <StaggerItem key={item.title}>
                  <SpotlightCard tone="cyan" className="br-feature-card">
                    <div className="br-feature-card__top">
                      <span className="br-icon-tile br-icon-tile--cyan">
                        <Icon size={20} />
                      </span>
                      <span className="br-mono-tag">{item.tag}</span>
                    </div>
                    <h3 className="br-feature-card__title">{item.title}</h3>
                    <p className="br-feature-card__desc">{item.desc}</p>
                  </SpotlightCard>
                </StaggerItem>
              );
            })}
          </StaggerGroup>
        </div>
      </section>

      {/* Section 08 — Project Management & Execution */}
      <section id="management" className="br-section br-section--band">
        <div className="br-watermark" aria-hidden="true">EXECUTE</div>

        <div className="br-container br-section__inner">
          <Reveal className="br-section-head">
            <span className="br-eyebrow">
              <span className="br-eyebrow__dot" aria-hidden="true" />
              08 // PROJECT MANAGEMENT &amp; COLLABORATION
            </span>
            <h2 className="br-h2">
              Keep every milestone, file, and decision <span className="br-text-gradient">aligned.</span>
            </h2>
            <p className="br-lead">
              Once a brief is approved, BriefReady stays with the team through execution, reviews,
              deliverables, and project history.
            </p>
          </Reveal>

          <StaggerGroup className="br-grid-3">
            {EXECUTION_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <StaggerItem key={item.title}>
                  <SpotlightCard tone="violet" className="br-feature-card br-feature-card--compact">
                    <span className="br-icon-tile br-icon-tile--violet">
                      <Icon size={19} />
                    </span>
                    <h3 className="br-feature-card__title">{item.title}</h3>
                    <p className="br-feature-card__desc">{item.desc}</p>
                  </SpotlightCard>
                </StaggerItem>
              );
            })}
          </StaggerGroup>
        </div>
      </section>
    </>
  );
}
