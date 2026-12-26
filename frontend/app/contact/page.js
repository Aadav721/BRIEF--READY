import Link from "next/link";
import PublicNavbar from "@/components/layout/PublicNavbar";
import Footer from "@/components/layout/Footer";
import CosmicBackdrop from "@/components/motion/CosmicBackdrop";
import { Reveal, SpotlightCard } from "@/components/motion/MotionPrimitives";
import { ArrowRightIcon, LockIcon, MailIcon, ShieldCheckIcon } from "@/components/common/Icons";

export const metadata = {
  title: "Contact BriefReady — Support & Workspace Help",
  description:
    "Get in touch with BriefReady support for account assistance, authentication recovery, or client and freelancer workspace questions.",
  alternates: { canonical: "/contact" },
};

const BREADCRUMB_LD = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: "https://briefready-lime.vercel.app/" },
    { "@type": "ListItem", position: 2, name: "Contact", item: "https://briefready-lime.vercel.app/contact" },
  ],
};

export default function ContactPage() {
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
                CONTACT &amp; SUPPORT
              </span>
              <h1 className="br-subpage-title">
                Need help with <span className="br-text-gradient">your workspace?</span>
              </h1>
              <p className="br-lead br-subpage-lead">
                Reach out directly via email for account questions, certificate review inquiries,
                or platform feedback. Never send passwords or one-time verification codes by email.
              </p>
            </Reveal>
          </div>
        </section>

        <section className="br-section">
          <div className="br-container">
            <div className="br-grid-3">
              <SpotlightCard tone="cyan" className="br-feature-card">
                <span className="br-icon-tile br-icon-tile--cyan">
                  <MailIcon size={20} />
                </span>
                <h2 className="br-feature-card__title">Email Support</h2>
                <p className="br-feature-card__desc">
                  Send general support, onboarding, or feedback requests straight to the BriefReady team.
                </p>
                <a href="mailto:aadav21@gmail.com" className="br-inline-cta">
                  <span>aadav21@gmail.com</span>
                  <ArrowRightIcon size={14} />
                </a>
              </SpotlightCard>

              <SpotlightCard tone="violet" className="br-feature-card">
                <span className="br-icon-tile br-icon-tile--violet">
                  <LockIcon size={20} />
                </span>
                <h2 className="br-feature-card__title">Password Recovery</h2>
                <p className="br-feature-card__desc">
                  Locked out of your account? Use our secure Supabase email verification code flow.
                </p>
                <Link href="/forgot-password" className="br-inline-cta">
                  <span>Recover Password</span>
                  <ArrowRightIcon size={14} />
                </Link>
              </SpotlightCard>

              <SpotlightCard tone="violet" className="br-feature-card">
                <span className="br-icon-tile br-icon-tile--violet">
                  <ShieldCheckIcon size={20} />
                </span>
                <h2 className="br-feature-card__title">Role Portals</h2>
                <p className="br-feature-card__desc">
                  Clients and freelancers sign in through separate portals protected by PostgreSQL RLS.
                </p>
                <Link href="/login" className="br-inline-cta">
                  <span>Open Sign In</span>
                  <ArrowRightIcon size={14} />
                </Link>
              </SpotlightCard>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
