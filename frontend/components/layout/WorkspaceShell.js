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
  BellIcon,
  CalendarIcon,
  MessageSquareIcon,
  AwardIcon,
  TrendingUpIcon,
  HistoryIcon,
  ScaleIcon,
  StarIcon,
  UserIcon,
  DollarIcon,
  SparklesIcon,
  PanelLeftIcon,
  LogOutIcon,
  CheckSquareIcon,
  UsersIcon,
  FolderIcon,
} from "@/components/common/Icons";

const AI_SIDEBAR_LINKS = [
  { href: "/create", label: "New Request", icon: PlusCircleIcon },
  { href: "/analysis", label: "Analysis", icon: SearchCheckIcon },
  { href: "/brief", label: "Project Brief", icon: FileTextIcon },
];

const CLIENT_SIDEBAR_LINKS = [
  { href: "/client/dashboard", label: "Overview", icon: LayoutGridIcon },
  { href: "/client/projects", label: "My Projects", icon: LayersIcon },
  { href: "/client/execution", label: "Execution Plans", icon: CheckSquareIcon },
  { href: "/client/estimator", label: "Cost Estimator", icon: DollarIcon },
  { href: "/client/recommendations", label: "AI Matches & Compare", icon: SparklesIcon },
  { href: "/freelancers", label: "Find Freelancers", icon: UsersIcon },
  { href: "/client/milestones", label: "Milestones & Reviews", icon: CheckSquareIcon },
  { href: "/client/messages", label: "Messages & Files", icon: MessageSquareIcon },
  { href: "/client/meetings", label: "Meetings", icon: CalendarIcon },
  { href: "/client/notifications", label: "Notifications", icon: BellIcon },
  { href: "/client/reviews", label: "Reviews", icon: StarIcon },
  { href: "/client/disputes", label: "Disputes", icon: ScaleIcon },
  { href: "/client/history", label: "Project History", icon: HistoryIcon },
  { href: "/client/profile", label: "Profile", icon: UserIcon },
];

const FREELANCER_SIDEBAR_LINKS = [
  { href: "/freelancer/dashboard", label: "Overview", icon: LayoutGridIcon },
  { href: "/freelancer/matches", label: "Smart Matches", icon: SparklesIcon },
  { href: "/freelancer/projects", label: "Active Projects", icon: LayersIcon },
  { href: "/freelancer/execution", label: "Execution Tasks", icon: CheckSquareIcon },
  { href: "/freelancer/assistant", label: "Project Assistant", icon: SearchCheckIcon },
  { href: "/freelancer/planner", label: "Work Planner", icon: CalendarIcon },
  { href: "/freelancer/messages", label: "Messages & Files", icon: MessageSquareIcon },
  { href: "/freelancer/meetings", label: "Meetings", icon: CalendarIcon },
  { href: "/freelancer/notifications", label: "Notifications", icon: BellIcon },
  { href: "/freelancer/portfolio", label: "Portfolio Builder", icon: FolderIcon },
  { href: "/freelancer/certificates", label: "Certificates", icon: AwardIcon },
  { href: "/freelancer/performance", label: "Performance", icon: TrendingUpIcon },
  { href: "/freelancer/reviews", label: "Reviews", icon: StarIcon },
  { href: "/freelancer/disputes", label: "Disputes", icon: ScaleIcon },
  { href: "/freelancer/history", label: "Project History", icon: HistoryIcon },
  { href: "/freelancer/profile", label: "My Profile", icon: UserIcon },
];

function getInitials(nameOrEmail) {
  if (!nameOrEmail) return "BR";
  const clean = String(nameOrEmail).trim();
  const parts = clean.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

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
  const [collapsed, setCollapsed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [apiState, setApiState] = useState("connecting");

  useEffect(() => {
    try {
      if (window.localStorage.getItem("br_sidebar_collapsed") === "1") {
        setCollapsed(true);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("br_sidebar_collapsed", next ? "1" : "0");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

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

  const displayName =
    platformProfile?.display_name || user?.user_metadata?.full_name || user?.email || "Authenticated user";
  const notifHref =
    accountRole === "client"
      ? "/client/notifications"
      : accountRole === "freelancer"
        ? "/freelancer/notifications"
        : null;

  return (
    <div className={`workspace-layout ${collapsed ? "is-sidebar-collapsed" : ""}`}>
      <div className="workspace-ambient" aria-hidden="true">
        <div className="workspace-ambient__orb workspace-ambient__orb--1" />
        <div className="workspace-ambient__orb workspace-ambient__orb--2" />
      </div>

      {drawerOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`workspace-sidebar ${drawerOpen ? "is-open" : ""} ${collapsed ? "is-collapsed" : ""}`}
        aria-label="Workspace navigation"
      >
        <div className="workspace-sidebar__top">
          <BrandLogo href="/" compact={collapsed} size={28} />
          <div className="workspace-sidebar__top-btns">
            <button
              type="button"
              className="icon-btn sidebar-collapse-btn"
              onClick={toggleCollapsed}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              <PanelLeftIcon size={17} />
            </button>
            <button
              type="button"
              className="icon-btn sidebar-close-btn"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close sidebar"
            >
              <XIcon size={18} />
            </button>
          </div>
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
                    title={collapsed ? label : undefined}
                  >
                    <Icon size={17} />
                    <span className="sidebar-link__text">{label}</span>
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
                title={collapsed ? label : undefined}
              >
                <Icon size={17} />
                <span className="sidebar-link__text">{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="workspace-sidebar__footer">
          {!collapsed && (
            <div className="sidebar-phase-card">
              <span className="sidebar-phase-card__title">Backend Health</span>
              <StatusBadge label={badge.label} variant={badge.variant} className="status-badge--compact" />
              <p className="sidebar-phase-card__hint">
                Gemini AI, Supabase Auth, RLS database &amp; private Storage active.
              </p>
            </div>
          )}

          {user && (
            <div className="sidebar-user-card" title={displayName}>
              <span className="sidebar-user-avatar" aria-hidden="true">
                {getInitials(displayName)}
              </span>
              {!collapsed && (
                <div className="sidebar-user-card__meta">
                  <span className="sidebar-user-card__label">
                    {accountRole ? `Signed in · ${accountRole}` : "Signed in"}
                  </span>
                  <span className="sidebar-user-card__email">{displayName}</span>
                </div>
              )}
            </div>
          )}

          {user ? (
            <button
              type="button"
              className="sidebar-link sidebar-link--muted"
              onClick={handleSignOut}
              disabled={signingOut}
              title={collapsed ? "Sign Out" : undefined}
            >
              <LogOutIcon size={16} />
              <span className="sidebar-link__text">{signingOut ? "Signing out…" : "Sign Out"}</span>
            </button>
          ) : (
            <Link href="/login" className="sidebar-link sidebar-link--muted" title={collapsed ? "Sign In" : undefined}>
              <LockIcon size={16} />
              <span className="sidebar-link__text">Sign In</span>
            </Link>
          )}
          <Link href="/" className="sidebar-link sidebar-link--muted" title={collapsed ? "Back to Landing" : undefined}>
            <span className="sidebar-link__arrow" aria-hidden="true">←</span>
            <span className="sidebar-link__text">Back to Landing</span>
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
            <span className={`topbar-health-dot topbar-health-dot--${apiState}`} title={`API: ${badge.label}`} aria-label={`Backend status: ${badge.label}`} />
            {notifHref && (
              <Link href={notifHref} className="icon-btn topbar-notif-btn" aria-label="Notifications" title="Notifications">
                <BellIcon size={18} />
              </Link>
            )}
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
