import Link from "next/link";
import LiveIstClock from "@/components/landing/LiveIstClock";

export default function Footer() {
  return (
    <footer className="cx-footer">
      <div className="cx-container">
        <div className="cx-footer__grid">
          <div>
            <Link href="/#home" className="cx-brand">
              <span className="cx-brand-dot" aria-hidden="true" />
              <span>BriefReady</span>
            </Link>
            <p className="cx-footer__desc">
              Turn vague client emails and chat threads into structured, editable project briefs
              backed by verbatim source excerpts, honest gap tracking, and isolated Client &amp;
              Freelancer workspaces.
            </p>
          </div>

          <div>
            <h3 className="cx-footer__heading">Platform</h3>
            <ul className="cx-footer__list">
              <li><Link href="/#home">Home</Link></li>
              <li><Link href="/features">Features</Link></li>
              <li><Link href="/about">About BriefReady</Link></li>
              <li><Link href="/contact">Contact</Link></li>
              <li><Link href="/create">Create Brief</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="cx-footer__heading">Portals &amp; Account</h3>
            <ul className="cx-footer__list">
              <li><Link href="/login">Sign In</Link></li>
              <li><Link href="/login/client">Client Portal</Link></li>
              <li><Link href="/login/freelancer">Freelancer Portal</Link></li>
              <li><Link href="/signup">Create Account</Link></li>
              <li><Link href="/forgot-password">Forgot Password</Link></li>
            </ul>
          </div>
        </div>

        <div className="cx-footer__bottom">
          <LiveIstClock />
          <span>© {new Date().getFullYear()} BRIEFREADY — CLIENT &amp; FREELANCER PLATFORM</span>
        </div>
      </div>
    </footer>
  );
}
