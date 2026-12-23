"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import BrandLogo from "@/components/common/BrandLogo";
import StatusBadge from "@/components/common/StatusBadge";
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
} from "@/components/common/Icons";
import AuthInfoModal from "@/components/common/AuthInfoModal";

const SIDEBAR_LINKS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutGridIcon },
  { href: "/create", label: "New Request", icon: PlusCircleIcon },
  { href: "/analysis", label: "Analysis", icon: SearchCheckIcon },
  { href: "/brief", label: "Project Brief", icon: FileTextIcon },
];

export default function WorkspaceShell({ title, description, breadcrumbs = [], actions = null, children }) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [apiState, setApiState] = useState("connecting");

  useEffect(() => {
    const controller = new AbortController();
    checkBackendHealth({ signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      setApiState(result.connected ? "connected" : "unavailable");
    });
    return () => controller.abort();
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
          <span className="sidebar-nav__label">Workspace</span>
          {SIDEBAR_LINKS.map(({ href, label, icon: Icon }) => {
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
        </nav>

        <div className="workspace-sidebar__footer">
          <div className="sidebar-phase-card">
            <span className="sidebar-phase-card__title">Backend Health</span>
            <StatusBadge label={badge.label} variant={badge.variant} className="status-badge--compact" />
            <p className="sidebar-phase-card__hint">
              Phase 3 AI engine &amp; Phase 4 Supabase persistence are not connected yet.
            </p>
          </div>

          <button
            type="button"
            className="sidebar-link sidebar-link--muted"
            onClick={() => setAuthModalOpen(true)}
          >
            <LockIcon size={16} />
            <span>Sign In (Phase 4)</span>
          </button>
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
            <Link href="/create" className="btn btn--primary btn--sm">
              New Brief
            </Link>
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

      <AuthInfoModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} />
    </div>
  );
}
