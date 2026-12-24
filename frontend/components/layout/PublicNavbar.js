"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import EditorialWordmark from "@/components/common/EditorialWordmark";
import LiveIstClock from "@/components/landing/LiveIstClock";
import { useAuth } from "@/components/providers/AuthProvider";

const PUBLIC_MENU_LINKS = [
  { num: "01", href: "/#home", label: "Home" },
  { num: "02", href: "/#how-it-works", label: "How It Works" },
  { num: "03", href: "/#features", label: "Features" },
  { num: "04", href: "/#about", label: "Transparency" },
  { num: "05", href: "/#faq", label: "FAQ" },
  { num: "06", href: "/#modules", label: "Modules" },
];

export default function PublicNavbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { user, platformProfile, signOut } = useAuth();

  const dashboardHref =
    platformProfile?.account_role === "client"
      ? "/client/dashboard"
      : platformProfile?.account_role === "freelancer"
        ? "/freelancer/dashboard"
        : platformProfile?.account_role === "admin"
          ? "/admin"
          : "/dashboard";

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 90);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const handleSignOut = async () => {
    setMenuOpen(false);
    await signOut();
  };

  return (
    <>
      <header className={`ed-header ${scrolled ? "is-scrolled" : ""}`}>
        <div className="ed-container ed-header__inner">
          <div className="ed-header__left">
            {scrolled ? (
              <a
                href="#home"
                className="ed-header__top-arrow"
                aria-label="Back to top"
                title="Back to top"
              >
                ↑
              </a>
            ) : (
              <EditorialWordmark href="/#home" />
            )}
          </div>

          <div className="ed-header__right">
            <nav className="ed-header__links" aria-label="Primary navigation">
              <Link href="/#how-it-works" className="ed-header__link">
                <span className="ed-header__link-num">01</span>How
              </Link>
              <Link href="/#features" className="ed-header__link">
                <span className="ed-header__link-num">02</span>Features
              </Link>
              <Link href="/#about" className="ed-header__link">
                <span className="ed-header__link-num">03</span>About
              </Link>
              {user ? (
                <Link href={dashboardHref} className="ed-header__link">
                  <span className="ed-header__link-num">04</span>Dashboard
                </Link>
              ) : (
                <Link href="/login" className="ed-header__link">
                  <span className="ed-header__link-num">04</span>Sign In
                </Link>
              )}
            </nav>

            <button
              type="button"
              className="ed-menu-trigger"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
              aria-expanded={menuOpen}
              aria-controls="ed-fullscreen-menu"
            >
              <span>Menu</span>
              <span aria-hidden="true">↘</span>
            </button>
          </div>
        </div>
      </header>

      {menuOpen && (
        <div
          id="ed-fullscreen-menu"
          className="ed-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Site navigation"
        >
          <div className="ed-container ed-overlay__top">
            <EditorialWordmark href="/#home" inverted compact />
            <button
              type="button"
              className="ed-overlay__close"
              onClick={() => setMenuOpen(false)}
              aria-label="Close menu"
            >
              <span>Close</span>
              <span aria-hidden="true">×</span>
            </button>
          </div>

          <nav className="ed-container ed-overlay__nav" aria-label="Full navigation">
            {PUBLIC_MENU_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="ed-overlay__item"
                onClick={() => setMenuOpen(false)}
              >
                <span className="ed-overlay__item-left">
                  <span className="ed-overlay__num">{item.num}</span>
                  <span className="ed-overlay__label">{item.label}</span>
                </span>
                <span className="ed-overlay__arrow" aria-hidden="true">↗</span>
              </Link>
            ))}

            {user ? (
              <>
                <Link
                  href={dashboardHref}
                  className="ed-overlay__item"
                  onClick={() => setMenuOpen(false)}
                >
                  <span className="ed-overlay__item-left">
                    <span className="ed-overlay__num">07</span>
                    <span className="ed-overlay__label">Open Dashboard</span>
                  </span>
                  <span className="ed-overlay__arrow" aria-hidden="true">↗</span>
                </Link>
                <button type="button" className="ed-overlay__item" onClick={handleSignOut}>
                  <span className="ed-overlay__item-left">
                    <span className="ed-overlay__num">08</span>
                    <span className="ed-overlay__label">Sign Out</span>
                  </span>
                  <span className="ed-overlay__arrow" aria-hidden="true">→</span>
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="ed-overlay__item"
                  onClick={() => setMenuOpen(false)}
                >
                  <span className="ed-overlay__item-left">
                    <span className="ed-overlay__num">07</span>
                    <span className="ed-overlay__label">Sign In</span>
                  </span>
                  <span className="ed-overlay__arrow" aria-hidden="true">↗</span>
                </Link>
                <Link
                  href="/signup"
                  className="ed-overlay__item"
                  onClick={() => setMenuOpen(false)}
                >
                  <span className="ed-overlay__item-left">
                    <span className="ed-overlay__num">08</span>
                    <span className="ed-overlay__label">Get Started</span>
                  </span>
                  <span className="ed-overlay__arrow" aria-hidden="true">↗</span>
                </Link>
              </>
            )}
          </nav>

          <div className="ed-container ed-overlay__meta">
            <LiveIstClock />
            <span>CONFIRMED · UNCLEAR · MISSING — ZERO ASSUMPTIONS</span>
          </div>
        </div>
      )}
    </>
  );
}
