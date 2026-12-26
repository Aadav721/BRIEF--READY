"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  Award,
  Bell,
  Calendar,
  CheckSquare,
  ChevronRight,
  DollarSign,
  FileText,
  FolderKanban,
  History,
  Layers,
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  PanelLeft,
  Plus,
  Scale,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Star,
  TrendingUp,
  User,
  Users,
  X,
} from "lucide-react";
import BrandLogo from "@/components/common/BrandLogo";
import StatusBadge from "@/components/common/StatusBadge";
import CosmicEnvironment from "@/components/workspace/CosmicEnvironment";
import {
  COSMIC_SPRING,
  CosmicPageTransition,
} from "@/components/workspace/MotionPrimitives";
import { useAuth } from "@/components/providers/AuthProvider";
import { checkBackendHealth } from "@/lib/api";

const AI_SIDEBAR_LINKS = [
  { href: "/create", label: "New Request", icon: Plus },
  { href: "/analysis", label: "Analysis", icon: ScanSearch },
  { href: "/brief", label: "Project Brief", icon: FileText },
];

const CLIENT_SIDEBAR_LINKS = [
  { href: "/client/dashboard", label: "Overview", icon: LayoutGrid },
  { href: "/client/projects", label: "My Projects", icon: Layers },
  { href: "/client/execution", label: "Execution Plans", icon: CheckSquare },
  { href: "/client/estimator", label: "Cost Estimator", icon: DollarSign },
  { href: "/client/recommendations", label: "AI Matches & Compare", icon: Sparkles },
  { href: "/freelancers", label: "Find Freelancers", icon: Users },
  { href: "/client/milestones", label: "Milestones & Reviews", icon: CheckSquare },
  { href: "/client/messages", label: "Messages & Files", icon: MessageSquare },
  { href: "/client/meetings", label: "Meetings", icon: Calendar },
  { href: "/client/notifications", label: "Notifications", icon: Bell },
  { href: "/client/reviews", label: "Reviews", icon: Star },
  { href: "/client/disputes", label: "Disputes", icon: Scale },
  { href: "/client/history", label: "Project History", icon: History },
  { href: "/client/profile", label: "Profile", icon: User },
];

const FREELANCER_SIDEBAR_LINKS = [
  { href: "/freelancer/dashboard", label: "Overview", icon: LayoutGrid },
  { href: "/freelancer/matches", label: "Smart Matches", icon: Sparkles },
  { href: "/freelancer/projects", label: "Active Projects", icon: Layers },
  { href: "/freelancer/execution", label: "Execution Tasks", icon: CheckSquare },
  { href: "/freelancer/assistant", label: "Project Assistant", icon: ScanSearch },
  { href: "/freelancer/planner", label: "Work Planner", icon: Calendar },
  { href: "/freelancer/messages", label: "Messages & Files", icon: MessageSquare },
  { href: "/freelancer/meetings", label: "Meetings", icon: Calendar },
  { href: "/freelancer/notifications", label: "Notifications", icon: Bell },
  { href: "/freelancer/portfolio", label: "Portfolio Builder", icon: FolderKanban },
  { href: "/freelancer/certificates", label: "Certificates", icon: Award },
  { href: "/freelancer/performance", label: "Performance", icon: TrendingUp },
  { href: "/freelancer/reviews", label: "Reviews", icon: Star },
  { href: "/freelancer/disputes", label: "Disputes", icon: Scale },
  { href: "/freelancer/history", label: "Project History", icon: History },
  { href: "/freelancer/profile", label: "My Profile", icon: User },
];

function getInitials(label) {
  if (!label) return "BR";
  const clean = String(label).trim();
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
          ? [{ href: "/admin", label: "Admin Console", icon: ShieldCheck }]
          : [{ href: "/onboarding", label: "Choose Role", icon: ShieldCheck }];

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [apiState, setApiState] = useState("connecting");

  useEffect(() => {
    try {
      if (window.localStorage.getItem("br_ws_collapsed") === "1") {
        setCollapsed(true);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("br_ws_collapsed", next ? "1" : "0");
      } catch {
        // Ignore storage access errors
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

  const renderNavLink = ({ href, label, icon: Icon }, exactOnly = false) => {
    const isActive = exactOnly
      ? pathname === href
      : pathname === href || pathname.startsWith(`${href}/`);
    return (
      <Link
        key={href}
        href={href}
        className={`sidebar-link ${isActive ? "is-active" : ""}`}
        aria-current={isActive ? "page" : undefined}
        title={collapsed ? label : undefined}
      >
        {isActive && (
          <motion.span
            layoutId="ws-active-nav"
            className="wsc-nav-active-bg"
            transition={COSMIC_SPRING}
            aria-hidden="true"
          />
        )}
        <span className="sidebar-link__icon">
          <Icon size={16} strokeWidth={1.9} />
        </span>
        <span className="ws-link-label">{label}</span>
      </Link>
    );
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className={`workspace-layout ws-scope ${collapsed ? "is-sidebar-collapsed" : ""}`}>
        <CosmicEnvironment />

        <AnimatePresence>
          {drawerOpen && (
            <motion.div
              key="ws-drawer-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="sidebar-backdrop"
              onClick={() => setDrawerOpen(false)}
              aria-hidden="true"
            />
          )}
        </AnimatePresence>

        <aside
          className={`workspace-sidebar ${drawerOpen ? "is-open" : ""} ${collapsed ? "is-collapsed" : ""}`}
          aria-label="Workspace navigation"
        >
          <div className="workspace-sidebar__top">
            <BrandLogo href="/" compact={collapsed} size={28} />
            <div className="ws-sidebar-top-btns">
              <button
                type="button"
                className="icon-btn ws-collapse-btn"
                onClick={toggleCollapsed}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              >
                <PanelLeft size={16} />
              </button>
              <button
                type="button"
                className="icon-btn sidebar-close-btn"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close sidebar"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <nav className="sidebar-nav">
            {accountRole === "client" && (
              <>
                <span className="sidebar-nav__label">BriefReady AI</span>
                {AI_SIDEBAR_LINKS.map((item) => renderNavLink(item, true))}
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
            {portalLinks.map((item) => renderNavLink(item, false))}
          </nav>

          <div className="workspace-sidebar__footer">
            {!collapsed && (
              <div className="sidebar-phase-card">
                <span className="sidebar-phase-card__title">Telemetry Â· Live</span>
                <StatusBadge label={badge.label} variant={badge.variant} className="status-badge--compact" />
                <p className="sidebar-phase-card__hint">
                  Gemini AI, Supabase Auth, RLS database &amp; private Storage active.
                </p>
              </div>
            )}

            {user && (
              <div className="sidebar-user-card" title={displayName}>
                <span className="ws-avatar" aria-hidden="true">
                  {getInitials(displayName)}
                </span>
                {!collapsed && (
                  <div className="ws-user-meta">
                    <span className="sidebar-user-card__label">
                      {accountRole ? `Active Â· ${accountRole}` : "Signed in"}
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
                <span className="sidebar-link__icon">
                  <LogOut size={15} />
                </span>
                <span className="ws-link-label">{signingOut ? "Signing outâ€¦" : "Sign Out"}</span>
              </button>
            ) : (
              <Link href="/login" className="sidebar-link sidebar-link--muted" title={collapsed ? "Sign In" : undefined}>
                <span className="sidebar-link__icon">
                  <Lock size={15} />
                </span>
                <span className="ws-link-label">Sign In</span>
              </Link>
            )}
            <Link href="/" className="sidebar-link sidebar-link--muted" title={collapsed ? "Back to Landing" : undefined}>
              <span className="sidebar-link__icon" aria-hidden="true">â†</span>
              <span className="ws-link-label">Back to Landing</span>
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
                <Menu size={20} />
              </button>

              <nav aria-label="Breadcrumb" className="breadcrumbs">
                {breadcrumbs.map((crumb, index) => {
                  const isLast = index === breadcrumbs.length - 1;
                  return (
                    <span key={`${crumb.label}-${index}`} className="breadcrumbs__item">
                      {index > 0 && <ChevronRight size={13} className="breadcrumbs__sep" />}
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
              <span
                className={`ws-status-pill ws-status-pill--${apiState}`}
                title={`Backend API: ${badge.label}`}
              >
                <span className="ws-status-pill__dot" aria-hidden="true" />
                <span className="ws-status-pill__text">{badge.label}</span>
              </span>

              {notifHref && (
                <Link
                  href={notifHref}
                  className="icon-btn ws-notif-link"
                  aria-label="Notifications"
                  title="Notifications"
                >
                  <Bell size={16} />
                </Link>
              )}

              {accountRole === "client" ? (
                <Link href="/create" className="btn btn--primary btn--sm">
                  <Plus size={14} />
                  <span>New Brief</span>
                </Link>
              ) : accountRole === "freelancer" ? (
                <Link href="/freelancer/projects" className="btn btn--secondary btn--sm">
                  <Layers size={14} />
                  <span>My Projects</span>
                </Link>
              ) : null}
            </div>
          </header>

          <main className="workspace-content">
            <CosmicPageTransition routeKey={pathname}>
              <div className="page-header">
                <div>
                  <h1 className="page-title">{title}</h1>
                  {description && <p className="page-description">{description}</p>}
                </div>
                {actions && <div className="page-header__actions">{actions}</div>}
              </div>

              {children}
            </CosmicPageTransition>
          </main>
        </div>
      </div>
    </MotionConfig>
  );
}
