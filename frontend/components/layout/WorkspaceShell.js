"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import BrandLogo from "@/components/common/BrandLogo";
import StatusBadge from "@/components/common/StatusBadge";
import { useAuth } from "@/components/providers/AuthProvider";
import { checkBackendHealth } from "@/lib/api";
import {
  LayoutGridIcon,
  PlusCircleIcon,
  SearchCheckIcon,
  FileTextIcon,
  MenuIcon,
  XIcon,
  ChevronRightIcon,
  LockIcon,
  ShieldCheckIcon,
  LayersIcon,
} from "@/components/common/Icons";

const AI_SIDEBAR_LINKS = [
  { href: "/create", label: "New Request", icon: PlusCircleIcon },
  { href: "/analysis", label: "Analysis", icon: SearchCheckIcon },
  { href: "/brief", label: "Project Brief", icon: FileTextIcon },
];

const CLIENT_SIDEBAR_LINKS = [
  { href: "/client/dashboard", label: "Overview", icon: LayoutGridIcon },
  { href: "/client/projects", label: "My Projects", icon: LayersIcon },
  { href: "/client/execution", label: "Execution Plans", icon: LayersIcon },
  { href: "/client/estimator", label: "Cost Estimator", icon: FileTextIcon },
  { href: "/client/recommendations", label: "AI Matches & Compare", icon: SearchCheckIcon },
  { href: "/freelancers", label: "Find Freelancers", icon: SearchCheckIcon },
  { href: "/client/milestones", label: "Milestones & Reviews", icon: LayersIcon },
  { href: "/client/messages", label: "Messages & Files", icon: FileTextIcon },
  { href: "/client/meetings", label: "Meetings", icon: LayersIcon },
  { href: "/client/notifications", label: "Notifications", icon: ShieldCheckIcon },
  { href: "/client/reviews", label: "Reviews", icon: ShieldCheckIcon },
  { href: "/client/disputes", label: "Disputes", icon: ShieldCheckIcon },
  { href: "/client/history", label: "Project History", icon: FileTextIcon },
  { href: "/client/profile", label: "Profile", icon: ShieldCheckIcon },
];

const FREELANCER_SIDEBAR_LINKS = [
  { href: "/freelancer/dashboard", label: "Overview", icon: LayoutGridIcon },
  { href: "/freelancer/matches", label: "Smart Matches", icon: SearchCheckIcon },
  { href: "/freelancer/projects", label: "Active Projects", icon: LayersIcon },
  { href: "/freelancer/execution", label: "Execution Tasks", icon: LayersIcon },
  { href: "/freelancer/assistant", label: "Project Assistant", icon: FileTextIcon },
  { href: "/freelancer/planner", label: "Work Planner", icon: LayersIcon },
  { href: "/freelancer/messages", label: "Messages & Files", icon: FileTextIcon },
  { href: "/freelancer/meetings", label: "Meetings", icon: LayersIcon },
  { href: "/freelancer/notifications", label: "Notifications", icon: ShieldCheckIcon },
  { href: "/freelancer/portfolio", label: "Portfolio Builder", icon: FileTextIcon },
  { href: "/freelancer/certificates", label: "Certificates", icon: ShieldCheckIcon },
  { href: "/freelancer/performance", label: "Performance", icon: LayoutGridIcon },
  { href: "/freelancer/reviews", label: "Reviews", icon: ShieldCheckIcon },
  { href: "/freelancer/disputes", label: "Disputes", icon: ShieldCheckIcon },
  { href: "/freelancer/history", label: "Project History", icon: FileTextIcon },
  { href: "/freelancer/profile", label: "My Profile", icon: ShieldCheckIcon },
];

export default function WorkspaceShell({ title, description, breadcrumbs = [], actions = null, children }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, platformProfile, signOut } = useAuth();
  const accountRole = platformProfile?.account_role ?? null;
  const portalLinks =
    accountRole === "client"
      ? CLIENT_SIDEBAR_LINKS
      : accountRole === "freelancer"
        ? FREELANCER_SIDEBAR_LINKS
        : accountRole === "admin"
          ? [{ href: "/admin", label: "Admin Console", icon: ShieldCheckIcon }]
          : [{ href: "/onboarding", label: "Choose Role", icon: ShieldCheckIcon }];
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [apiState, setApiState] = useState("connecting");

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
      router.replace("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  useEffect(() => {
    let active = true;
    checkBackendHealth({
      onRetry: () => {
        if (active) setApiState("connecting");
      },
    }).then((result) => {
      if (!active) return;
      setApiState(result.connected ? "connected" : "unavailable");
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  const badge =
    apiState === "connected"
      ? { label: "API Connected", variant: "connected" }
      : apiState === "connecting"
        ? { label: "Connecting", variant: "connecting" }
        : { label: "Backend unavailable", variant: "unavailable" };

  return (
    <div className="workspace-layout">
      {drawerOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={`workspace-sidebar ${drawerOpen ? "is-open" : ""}`} aria-label="Workspace navigation">
        <div className="workspace-sidebar__top">
          <BrandLogo href="/" />
          <button
            type="button"
            className="icon-btn sidebar-close-btn"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close sidebar"
          >
            <XIcon size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {accountRole === "client" && (
            <>
              <span className="sidebar-nav__label">BriefReady AI</span>
              {AI_SIDEBAR_LINKS.map(({ href, label, icon: Icon }) => {
                const isActive = pathname === href;
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`sidebar-link ${isActive ? "is-active" : ""}`}
                    aria-current={isActive ? "page" : undefined}
                  >
                    <Icon size={17} />
                    <span>{label}</span>
                  </Link>
                );
              })}
            </>
          )}

          <span className={`sidebar-nav__label ${accountRole === "client" ? "sidebar-nav__label--spaced" : ""}`}>
            {accountRole === "client"
              ? "Client Portal"
              : accountRole === "freelancer"
                ? "Freelancer Portal"
                : accountRole === "admin"
                  ? "Admin Governance"
                  : "Collaboration Portal"}
          </span>
          {portalLinks.map(({ href, label, icon: Icon }) => {
            const isActive = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                className={`sidebar-link ${isActive ? "is-active" : ""}`}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon size={17} />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="workspace-sidebar__footer">
          <div className="sidebar-phase-card">
            <span className="sidebar-phase-card__title">Backend Health</span>
            <StatusBadge label={badge.label} variant={badge.variant} className="status-badge--compact" />
            <p className="sidebar-phase-card__hint">
              Gemini AI, Supabase Auth, RLS database &amp; private Storage active.
            </p>
          </div>

          {user && (
            <div className="sidebar-user-card">
              <span className="sidebar-user-card__label">
                {accountRole ? `Signed in · ${accountRole}` : "Signed in"}
              </span>
              <span className="sidebar-user-card__email" title={user.email || ""}>
                {platformProfile?.display_name || user.user_metadata?.full_name || user.email || "Authenticated user"}
              </span>
            </div>
          )}

          {user ? (
            <button
              type="button"
              className="sidebar-link sidebar-link--muted"
              onClick={handleSignOut}
              disabled={signingOut}
            >
              <LockIcon size={16} />
              <span>{signingOut ? "Signing out…" : "Sign Out"}</span>
            </button>
          ) : (
            <Link href="/login" className="sidebar-link sidebar-link--muted">
              <LockIcon size={16} />
              <span>Sign In</span>
            </Link>
          )}
          <Link href="/" className="sidebar-link sidebar-link--muted">
            <span>← Back to Landing</span>
          </Link>
        </div>
      </aside>

      <div className="workspace-main">
        <header className="workspace-topbar">
          <div className="workspace-topbar__left">
            <button
              type="button"
              className="icon-btn sidebar-open-btn"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
            >
              <MenuIcon size={20} />
            </button>

            <nav aria-label="Breadcrumb" className="breadcrumbs">
              {breadcrumbs.map((crumb, index) => {
                const isLast = index === breadcrumbs.length - 1;
                return (
                  <span key={`${crumb.label}-${index}`} className="breadcrumbs__item">
                    {index > 0 && <ChevronRightIcon size={14} className="breadcrumbs__sep" />}
                    {crumb.href && !isLast ? (
                      <Link href={crumb.href} className="breadcrumbs__link">
                        {crumb.label}
                      </Link>
                    ) : (
                      <span className="breadcrumbs__current" aria-current={isLast ? "page" : undefined}>
                        {crumb.label}
                      </span>
                    )}
                  </span>
                );
              })}
            </nav>
          </div>

          <div className="workspace-topbar__right">
            {accountRole === "client" ? (
              <Link href="/create" className="btn btn--primary btn--sm">
                New Brief
              </Link>
            ) : accountRole === "freelancer" ? (
              <Link href="/freelancer/projects" className="btn btn--secondary btn--sm">
                My Projects
              </Link>
            ) : null}
          </div>
        </header>

        <main className="workspace-content">
          <div className="page-header">
            <div>
              <h1 className="page-title">{title}</h1>
              {description && <p className="page-description">{description}</p>}
            </div>
            {actions && <div className="page-header__actions">{actions}</div>}
          </div>

          {children}
        </main>
      </div>
    </div>
  );
}
