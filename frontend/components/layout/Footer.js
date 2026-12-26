import Link from "next/link";
import BrandLogo from "@/components/common/BrandLogo";
import LiveIstClock from "@/components/landing/LiveIstClock";
import { ArrowUpRightIcon, MailIcon } from "@/components/common/Icons";

const PRODUCT_LINKS = [
  { href: "/features", label: "Platform Features" },
  { href: "/#how-it-works", label: "How It Works" },
  { href: "/#intelligence", label: "Requirement Intelligence" },
  { href: "/#showcase", label: "Product Showcase" },
  { href: "/#faq", label: "FAQ" },
];

const PORTAL_LINKS = [
  { href: "/login/client", label: "Client Portal" },
  { href: "/login/freelancer", label: "Freelancer Portal" },
  { href: "/signup/client", label: "Create Client Account" },
  { href: "/signup/freelancer", label: "Join as Freelancer" },
  { href: "/create", label: "AI Requirement Studio" },
];

const RESOURCE_LINKS = [
  { href: "/about", label: "About & Transparency" },
  { href: "/contact", label: "Contact Support" },
  { href: "/forgot-password", label: "Password Recovery" },
  { href: "/sitemap.xml", label: "XML Sitemap" },
];

export default function Footer() {
  return (
    <footer className="br-footer">
      <div className="br-container">
        <div className="br-footer__grid">
          <div className="br-footer__brand-col">
            <BrandLogo href="/" size={32} />
            <p className="br-footer__tagline">
              AI-powered project requirement analysis, structured brief generation, cost planning
              ranges, and transparent client–freelancer collaboration.
            </p>
            <a href="mailto:aadav21@gmail.com" className="br-footer__contact">
              <MailIcon size={15} />
              <span>aadav21@gmail.com</span>
            </a>
            <div className="br-footer__telemetry">
              <span className="br-live-dot" aria-hidden="true" />
              <span>RLS ISOLATED · VERBATIM EXCERPTS</span>
            </div>
          </div>

          <div className="br-footer__col">
            <h2 className="br-footer__heading">Product</h2>
            <ul className="br-footer__list">
              {PRODUCT_LINKS.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="br-footer__link">
                    <span>{item.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="br-footer__col">
            <h2 className="br-footer__heading">Workspaces</h2>
            <ul className="br-footer__list">
              {PORTAL_LINKS.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="br-footer__link">
                    <span>{item.label}</span>
                    <ArrowUpRightIcon size={13} className="br-footer__arrow" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="br-footer__col">
            <h2 className="br-footer__heading">Company &amp; Trust</h2>
            <ul className="br-footer__list">
              {RESOURCE_LINKS.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="br-footer__link">
                    <span>{item.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="br-footer__bottom">
          <p className="br-footer__copy">
            © {new Date().getFullYear()} BriefReady. Clarity before code.
          </p>
          <div className="br-footer__clock">
            <LiveIstClock />
          </div>
        </div>
      </div>

      <div className="br-footer__watermark" aria-hidden="true">
        BRIEFREADY
      </div>
    </footer>
  );
}
