"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import BrandLogo from "@/components/common/BrandLogo";
import LiveIstClock from "@/components/landing/LiveIstClock";
import { MagneticWrap, BR_EASE } from "@/components/motion/MotionPrimitives";
import { useAuth } from "@/components/providers/AuthProvider";
import { ArrowUpRightIcon, MenuIcon, XIcon } from "@/components/common/Icons";

const PRIMARY_LINKS = [
  { href: "/features", label: "Features" },
  { href: "/#how-it-works", label: "How It Works" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

const DRAWER_LINKS = [
  { num: "01", href: "/", label: "Overview" },
  { num: "02", href: "/features", label: "Features" },
  { num: "03", href: "/#how-it-works", label: "How It Works" },
  { num: "04", href: "/about", label: "About & Trust" },
  { num: "05", href: "/#faq", label: "FAQ" },
  { num: "06", href: "/contact", label: "Contact" },
];

export default function PublicNavbar() {
  const pathname = usePathname();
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
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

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
      <header className={`br-nav ${scrolled ? "is-scrolled" : ""}`}>
        <div className="br-container br-nav__inner">
          <div className="br-nav__brand">
            <BrandLogo href="/" size={30} />
          </div>

          <nav className="br-nav__links" aria-label="Primary navigation">
            {PRIMARY_LINKS.map((item) => {
              const isActive = item.href === pathname;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`br-nav__link ${isActive ? "is-active" : ""}`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="br-nav__actions">
            {user ? (
              <MagneticWrap>
                <Link href={dashboardHref} className="br-pill br-pill--primary br-pill--sm">
                  <span>Open Dashboard</span>
                  <ArrowUpRightIcon size={15} />
                </Link>
              </MagneticWrap>
            ) : (
              <>
                <Link href="/login" className="br-pill br-pill--ghost br-pill--sm br-nav__signin">
                  Sign In
                </Link>
                <MagneticWrap>
                  <Link href="/signup" className="br-pill br-pill--primary br-pill--sm br-nav__cta">
                    <span>Get Started</span>
                    <ArrowUpRightIcon size={15} />
                  </Link>
                </MagneticWrap>
              </>
            )}

            <button
              type="button"
              className="br-nav__menu-btn"
              onClick={() => setMenuOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={menuOpen}
              aria-controls="br-mobile-drawer"
            >
              <MenuIcon size={20} />
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            id="br-mobile-drawer"
            className="br-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Site navigation"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.28, ease: BR_EASE }}
          >
            <div className="br-container br-drawer__top">
              <BrandLogo href="/" size={28} />
              <button
                type="button"
                className="br-nav__menu-btn"
                onClick={() => setMenuOpen(false)}
                aria-label="Close navigation menu"
              >
                <XIcon size={20} />
              </button>
            </div>

            <nav className="br-container br-drawer__nav" aria-label="Full site navigation">
              {DRAWER_LINKS.map((item, idx) => (
                <motion.div
                  key={item.href}
                  initial={{ opacity: 0, x: -16 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: idx * 0.04, duration: 0.34, ease: BR_EASE }}
                >
                  <Link
                    href={item.href}
                    className="br-drawer__item"
                    onClick={() => setMenuOpen(false)}
                  >
                    <span className="br-drawer__item-left">
                      <span className="br-drawer__num">{item.num}</span>
                      <span className="br-drawer__label">{item.label}</span>
                    </span>
                    <ArrowUpRightIcon size={20} className="br-drawer__arrow" />
                  </Link>
                </motion.div>
              ))}
            </nav>

            <div className="br-container br-drawer__footer">
              <div className="br-drawer__ctas">
                {user ? (
                  <>
                    <Link
                      href={dashboardHref}
                      className="br-pill br-pill--primary"
                      onClick={() => setMenuOpen(false)}
                    >
                      <span>Open Dashboard</span>
                      <ArrowUpRightIcon size={16} />
                    </Link>
                    <button type="button" className="br-pill br-pill--secondary" onClick={handleSignOut}>
                      Sign Out
                    </button>
                  </>
                ) : (
                  <>
                    <Link
                      href="/signup"
                      className="br-pill br-pill--primary"
                      onClick={() => setMenuOpen(false)}
                    >
                      <span>Start Your Project</span>
                      <ArrowUpRightIcon size={16} />
                    </Link>
                    <Link
                      href="/login"
                      className="br-pill br-pill--secondary"
                      onClick={() => setMenuOpen(false)}
                    >
                      Sign In
                    </Link>
                  </>
                )}
              </div>
              <div className="br-drawer__meta">
                <LiveIstClock />
                <span>AI REQUIREMENT INTELLIGENCE</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
