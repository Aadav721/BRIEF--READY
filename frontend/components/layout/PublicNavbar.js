"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import LiveIstClock from "@/components/landing/LiveIstClock";
import { useAuth } from "@/components/providers/AuthProvider";

const PUBLIC_MENU_LINKS = [
  { num: "01", href: "/#home", label: "Home" },
  { num: "02", href: "/#how-it-works", label: "Pipeline" },
  { num: "03", href: "/#features", label: "Modules" },
  { num: "04", href: "/#about", label: "Transparency" },
  { num: "05", href: "/#faq", label: "FAQ" },
  { num: "06", href: "/#modules", label: "Portals" },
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
    const onScroll = () => setScrolled(window.scrollY > 48);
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
      <header className={`cx-header ${scrolled ? "is-scrolled" : ""}`}>
        <div className="cx-container cx-header__inner">
          <Link href="/#home" className="cx-brand" aria-label="BriefReady Home">
            <span className="cx-brand-dot" aria-hidden="true" />
            <span>BriefReady</span>
          </Link>

          <nav className="cx-header__nav" aria-label="Primary navigation">
            <Link href="/#how-it-works" className="cx-header__link">Pipeline</Link>
            <Link href="/#features" className="cx-header__link">Modules</Link>
            <Link href="/#about" className="cx-header__link">Trust</Link>
          </nav>

          <span className="cx-header__rule" aria-hidden="true" />

          <div className="cx-header__right">
            {user ? (
              <Link href={dashboardHref} className="cx-header__signin">
                Dashboard
              </Link>
            ) : (
              <Link href="/login" className="cx-header__signin">
                Sign In
              </Link>
            )}

            <button
              type="button"
              className="cx-menu-btn"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
              aria-expanded={menuOpen}
              aria-controls="cx-fullscreen-menu"
            >
              <span>Menu</span>
              <span aria-hidden="true">↘</span>
            </button>
          </div>
        </div>
      </header>

      {menuOpen && (
        <div
          id="cx-fullscreen-menu"
          className="cx-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Site navigation"
        >
          <div className="cx-container cx-drawer__top">
            <Link href="/#home" className="cx-brand" onClick={() => setMenuOpen(false)}>
              <span className="cx-brand-dot" aria-hidden="true" />
              <span>BriefReady</span>
            </Link>
            <button
              type="button"
              className="cx-drawer__close"
              onClick={() => setMenuOpen(false)}
              aria-label="Close menu"
            >
              <span>Close</span>
              <span aria-hidden="true">×</span>
            </button>
          </div>

          <nav className="cx-container cx-drawer__nav" aria-label="Full navigation">
            {PUBLIC_MENU_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="cx-drawer__item"
                onClick={() => setMenuOpen(false)}
              >
                <span className="cx-drawer__item-left">
                  <span className="cx-drawer__num">{item.num}</span>
                  <span className="cx-drawer__label">{item.label}</span>
                </span>
                <span aria-hidden="true">↗</span>
              </Link>
            ))}

            {user ? (
              <>
                <Link
                  href={dashboardHref}
                  className="cx-drawer__item"
                  onClick={() => setMenuOpen(false)}
                >
                  <span className="cx-drawer__item-left">
                    <span className="cx-drawer__num">07</span>
                    <span className="cx-drawer__label">Open Dashboard</span>
                  </span>
                  <span aria-hidden="true">↗</span>
                </Link>
                <button type="button" className="cx-drawer__item" onClick={handleSignOut}>
                  <span className="cx-drawer__item-left">
                    <span className="cx-drawer__num">08</span>
                    <span className="cx-drawer__label">Sign Out</span>
                  </span>
                  <span aria-hidden="true">→</span>
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="cx-drawer__item"
                  onClick={() => setMenuOpen(false)}
                >
                  <span className="cx-drawer__item-left">
                    <span className="cx-drawer__num">07</span>
                    <span className="cx-drawer__label">Sign In</span>
                  </span>
                  <span aria-hidden="true">↗</span>
                </Link>
                <Link
                  href="/signup"
                  className="cx-drawer__item"
                  onClick={() => setMenuOpen(false)}
                >
                  <span className="cx-drawer__item-left">
                    <span className="cx-drawer__num">08</span>
                    <span className="cx-drawer__label">Create Account</span>
                  </span>
                  <span aria-hidden="true">↗</span>
                </Link>
              </>
            )}
          </nav>

          <div className="cx-container cx-drawer__meta">
            <LiveIstClock />
            <span>CONFIRMED · UNCLEAR · MISSING — ZERO ASSUMPTIONS</span>
          </div>
        </div>
      )}
    </>
  );
}
