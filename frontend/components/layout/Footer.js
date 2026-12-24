import Link from "next/link";
import LiveIstClock from "@/components/landing/LiveIstClock";

const FOOTER_LINKS = [
  { num: "01", href: "/#home", label: "Home" },
  { num: "02", href: "/#how-it-works", label: "How It Works" },
  { num: "03", href: "/#features", label: "Features" },
  { num: "04", href: "/login/client", label: "Client Portal" },
  { num: "05", href: "/login/freelancer", label: "Freelancer Portal" },
  { num: "06", href: "/create", label: "Create Brief" },
];

export default function Footer() {
  return (
    <footer className="ed-footer">
      <div className="ed-container">
        <div className="ed-footer__top">
          <h2 className="ed-footer__headline">
            Vague emails end. Clear briefs, verified work and aligned teams{" "}
            <em>should not.</em>
          </h2>

          <ul className="ed-footer__links">
            {FOOTER_LINKS.map((item) => (
              <li key={item.href}>
                <Link href={item.href}>
                  <span>
                    <span className="ed-footer__link-num">{item.num}</span>
                    {item.label}
                  </span>
                  <span aria-hidden="true">↗</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="ed-footer__meta">
          <LiveIstClock />
          <span>© {new Date().getFullYear()} BRIEFREADY — CLIENT &amp; FREELANCER PLATFORM</span>
        </div>
      </div>

      <div className="ed-footer__giant" aria-hidden="true">
        BRIEFREADY
      </div>
    </footer>
  );
}
