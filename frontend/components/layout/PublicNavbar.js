"use client";

import { useState } from "react";
import Link from "next/link";
import BrandLogo from "@/components/common/BrandLogo";
import { useAuth } from "@/components/providers/AuthProvider";
import { MenuIcon, XIcon } from "@/components/common/Icons";

const NAV_LINKS = [
  { href: "/#home", label: "Home" },
  { href: "/#how-it-works", label: "How It Works" },
  { href: "/#features", label: "Features" },
  { href: "/#about", label: "About" },
];

export default function PublicNavbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { user, platformProfile, signOut } = useAuth();
  const dashboardHref =
    platformProfile?.account_role === "client"
      ? "/client/dashboard"
      : platformProfile?.account_role === "freelancer"
        ? "/freelancer/dashboard"
        : "/dashboard";

  const handleSignOut = async () => {
    setMenuOpen(false);
    await signOut();
  };

  return (
    <>
      <header className="public-header">
        <div className="container public-header__inner">
          <BrandLogo href="/#home" />

          <nav className="public-nav" aria-label="Primary navigation">
            {NAV_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className="public-nav__link">
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="public-header__actions">
            {user ? (
              <>
                <button type="button" className="btn btn--ghost btn--sm" onClick={handleSignOut}>
                  Sign Out
                </button>
                <Link href={dashboardHref} className="btn btn--primary btn--sm">
                  Open Dashboard
                </Link>
              </>
            ) : (
              <>
                <Link href="/login" className="btn btn--ghost btn--sm">
                  Sign In
                </Link>
                <Link href="/signup" className="btn btn--primary btn--sm">
                  Get Started
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            className="icon-btn public-menu-toggle"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            aria-controls="mobile-public-nav"
          >
            {menuOpen ? <XIcon size={20} /> : <MenuIcon size={20} />}
          </button>
        </div>

        {menuOpen && (
          <nav
            id="mobile-public-nav"
            className="public-mobile-nav"
            aria-label="Mobile navigation"
          >
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="public-mobile-nav__link"
                onClick={() => setMenuOpen(false)}
              >
                {link.label}
              </Link>
            ))}
            <div className="public-mobile-nav__actions">
              {user ? (
                <>
                  <button
                    type="button"
                    className="btn btn--secondary btn--full"
                    onClick={handleSignOut}
                  >
                    Sign Out
                  </button>
                  <Link
                    href={dashboardHref}
                    className="btn btn--primary btn--full"
                    onClick={() => setMenuOpen(false)}
                  >
                    Open Dashboard
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="btn btn--secondary btn--full"
                    onClick={() => setMenuOpen(false)}
                  >
                    Sign In
                  </Link>
                  <Link
                    href="/signup"
                    className="btn btn--primary btn--full"
                    onClick={() => setMenuOpen(false)}
                  >
                    Get Started
                  </Link>
                </>
              )}
            </div>
          </nav>
        )}
      </header>
    </>
  );
}
