import Link from "next/link";
import BrandLogo from "@/components/common/BrandLogo";

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="container site-footer__grid">
        <div className="site-footer__brand">
          <BrandLogo href="/#home" />
          <p className="site-footer__desc">
            Turn unclear project requests into clear, structured, and actionable project
            briefs—without turning assumptions into confirmed facts.
          </p>
        </div>

        <div>
          <h3 className="site-footer__heading">Product</h3>
          <ul className="site-footer__list">
            <li>
              <Link href="/#how-it-works">How It Works</Link>
            </li>
            <li>
              <Link href="/#features">Features</Link>
            </li>
            <li>
              <Link href="/#about">About</Link>
            </li>
          </ul>
        </div>

        <div>
          <h3 className="site-footer__heading">Workspace</h3>
          <ul className="site-footer__list">
            <li>
              <Link href="/dashboard">Dashboard</Link>
            </li>
            <li>
              <Link href="/create">New Project Request</Link>
            </li>
            <li>
              <Link href="/analysis">Analysis Workspace</Link>
            </li>
            <li>
              <Link href="/brief">Project Brief Editor</Link>
            </li>
          </ul>
        </div>

        <div>
          <h3 className="site-footer__heading">Status</h3>
          <p className="site-footer__note">
            Local development mode. Gemini AI analysis, Supabase Auth, RLS database,
            private Storage, and Client–Freelancer collaboration portals are active.
          </p>
        </div>
      </div>

      <div className="container site-footer__bottom">
        <p>© {new Date().getFullYear()} BriefReady. All rights reserved.</p>
        <p>Built with Next.js App Router &amp; FastAPI</p>
      </div>
    </footer>
  );
}
