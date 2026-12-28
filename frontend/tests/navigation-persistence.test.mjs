import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  formatUnreadBadge,
  getDashboardPathForRole,
  isRouteActive,
  matchesNavItem,
  normalizeRoutePath,
  shouldClearProfileOnError,
  shouldShowProfileLoading,
} from "../lib/navigation.js";

test("normalizeRoutePath strips queries, hashes, and trailing slashes safely", () => {
  assert.equal(normalizeRoutePath(""), "/");
  assert.equal(normalizeRoutePath(null), "/");
  assert.equal(normalizeRoutePath("/"), "/");
  assert.equal(normalizeRoutePath("/client/reviews/"), "/client/reviews");
  assert.equal(normalizeRoutePath("/client/projects?tab=all#top"), "/client/projects");
  assert.equal(normalizeRoutePath("analysis/"), "/analysis");
});

test("isRouteActive accurately matches every Client and Freelancer sidebar route", () => {
  const clientRoutes = [
    "/create",
    "/client/dashboard",
    "/client/projects",
    "/client/estimator",
    "/freelancers",
    "/client/deliverables",
    "/client/messages",
    "/client/meetings",
    "/client/reviews",
    "/client/history",
    "/client/profile",
  ];

  for (const active of clientRoutes) {
    for (const candidate of clientRoutes) {
      assert.equal(
        isRouteActive(active, candidate),
        active === candidate,
        `expected isRouteActive(${active}, ${candidate}) === ${active === candidate}`
      );
    }
    assert.equal(isRouteActive(`${active}/`, active), true);
  }

  // Nested detail page highlights its parent directory link.
  assert.equal(isRouteActive("/freelancers/abc-123", "/freelancers"), true);
  assert.equal(isRouteActive("/freelancers/abc-123", "/freelancer/dashboard"), false);

  const freelancerRoutes = [
    "/freelancer/dashboard",
    "/freelancer/projects",
    "/freelancer/assistant",
    "/freelancer/planner",
    "/freelancer/messages",
    "/freelancer/meetings",
    "/freelancer/notifications",
    "/freelancer/portfolio",
    "/freelancer/performance",
    "/freelancer/reviews",
    "/freelancer/history",
    "/freelancer/profile",
  ];

  for (const active of freelancerRoutes) {
    for (const candidate of freelancerRoutes) {
      assert.equal(
        isRouteActive(active, candidate),
        active === candidate,
        `expected isRouteActive(${active}, ${candidate}) === ${active === candidate}`
      );
    }
  }
});

test("Auth refresh stability helpers avoid permission flashes and transient role wipes", () => {
  assert.equal(
    shouldShowProfileLoading({ loadedUserId: "u1", nextUserId: "u1", hasLoadedProfile: true }),
    false
  );
  assert.equal(
    shouldShowProfileLoading({ loadedUserId: "u1", nextUserId: "u2", hasLoadedProfile: true }),
    true
  );
  assert.equal(
    shouldShowProfileLoading({ loadedUserId: null, nextUserId: "u1", hasLoadedProfile: false }),
    true
  );
  assert.equal(
    shouldShowProfileLoading({ loadedUserId: "u1", nextUserId: null, hasLoadedProfile: true }),
    false
  );

  // Definitive failures clear profile; transient errors preserve verified profile.
  assert.equal(shouldClearProfileOnError(401), true);
  assert.equal(shouldClearProfileOnError(403), true);
  assert.equal(shouldClearProfileOnError(404), true);
  assert.equal(shouldClearProfileOnError(500), false);
  assert.equal(shouldClearProfileOnError(503), false);
  assert.equal(shouldClearProfileOnError(null), false);

  assert.equal(getDashboardPathForRole("client"), "/client/dashboard");
  assert.equal(getDashboardPathForRole("freelancer"), "/freelancer/dashboard");
  assert.equal(getDashboardPathForRole("admin"), "/admin");
  assert.equal(getDashboardPathForRole(null), "/onboarding");
});

test("WorkspaceShell, RoleGuard, AuthProvider, and scoped boundaries enforce navigation persistence", () => {
  const shell = readFileSync(new URL("../components/layout/WorkspaceShell.js", import.meta.url), "utf8");
  const auth = readFileSync(new URL("../components/providers/AuthProvider.js", import.meta.url), "utf8");
  const guard = readFileSync(new URL("../components/auth/RoleGuard.js", import.meta.url), "utf8");
  const layout = readFileSync(new URL("../app/layout.js", import.meta.url), "utf8");

  assert.match(shell, /useWorkspaceUI/);
  assert.match(shell, /useLayoutEffect/);
  assert.match(shell, /saveSidebarScrollTop/);
  assert.match(shell, /getSidebarScrollTop/);
  assert.match(shell, /matchesNavItem\(pathname, item\)/);
  assert.match(shell, /isRoleResolving/);
  assert.match(shell, /Retry Workspace Load/);
  assert.doesNotMatch(shell, /router\.push\(/);

  // Client sidebar excludes AI Matches & Compare, Messages & Files, and Notifications while preserving routes and bell dropdown.
  const clientLinksMatch = shell.match(/const CLIENT_SIDEBAR_LINKS = \[([\s\S]*?)\];/);
  assert.ok(clientLinksMatch, "CLIENT_SIDEBAR_LINKS should exist");
  assert.doesNotMatch(clientLinksMatch[1], /href:\s*"\/client\/recommendations"|AI Matches & Compare/);
  assert.doesNotMatch(clientLinksMatch[1], /href:\s*"\/client\/notifications"|label:\s*"Notifications"/);
  assert.doesNotMatch(clientLinksMatch[1], /href:\s*"\/client\/messages"|label:\s*"Messages & Files"/);
  assert.doesNotMatch(clientLinksMatch[1], /milestone|dispute/i);
  assert.match(clientLinksMatch[1], /href:\s*"\/client\/deliverables"/);
  assert.match(clientLinksMatch[1], /\/freelancers/);
  assert.match(clientLinksMatch[1], /matchPaths:\s*\["\/client\/recommendations"\]/);

  // Freelancer sidebar excludes Messages & Files, Notifications, and milestones/disputes (notifications live in top-right bell).
  const freelancerLinksMatch = shell.match(/const FREELANCER_SIDEBAR_LINKS = \[([\s\S]*?)\];/);
  assert.ok(freelancerLinksMatch, "FREELANCER_SIDEBAR_LINKS should exist");
  assert.doesNotMatch(freelancerLinksMatch[1], /href:\s*"\/freelancer\/notifications"|label:\s*"Notifications"/);
  assert.doesNotMatch(freelancerLinksMatch[1], /href:\s*"\/freelancer\/messages"|label:\s*"Messages & Files"/);
  assert.doesNotMatch(freelancerLinksMatch[1], /milestone|dispute/i);

  // Top-right notification bell dropdown renders unread badge and stays as the single primary notification entry point.
  assert.match(shell, /<NotificationBellDropdown accountRole=\{accountRole\} \/>/);
  const bell = readFileSync(new URL("../components/collaboration/NotificationBellDropdown.js", import.meta.url), "utf8");
  assert.match(bell, /ws-notif-badge/);
  assert.match(bell, /unreadCount/);
  assert.match(bell, /formatUnreadBadge/);
  assert.match(bell, /markNotificationRead/);
  assert.match(bell, /markAllNotificationsRead/);

  // Find Freelancers exposes AI Matches & Compare exclusively to clients.
  const freelancersPage = readFileSync(new URL("../app/freelancers/page.js", import.meta.url), "utf8");
  assert.match(freelancersPage, /accountRole === "client"/);
  assert.match(freelancersPage, /href="\/client\/recommendations"/);

  // NotificationsCenter syncs unread count back into WorkspaceUIProvider.
  const notifCenter = readFileSync(new URL("../components/collaboration/NotificationsCenter.js", import.meta.url), "utf8");
  assert.match(notifCenter, /setUnreadCount/);

  // Pure helpers for alias matching and badge formatting.
  assert.equal(
    matchesNavItem("/client/recommendations", {
      href: "/freelancers",
      matchPaths: ["/client/recommendations"],
    }),
    true
  );
  assert.equal(formatUnreadBadge(0), "");
  assert.equal(formatUnreadBadge(-2), "");
  assert.equal(formatUnreadBadge(5), "5");
  assert.equal(formatUnreadBadge(142), "99+");

  assert.match(layout, /WorkspaceUIProvider/);
  assert.match(auth, /loadedProfileUserIdRef/);
  assert.match(auth, /shouldClearProfileOnError/);
  assert.match(auth, /shouldShowProfileLoading/);
  assert.match(guard, /profileLoading && !platformProfile/);
  assert.match(guard, /Retry/);

  // AI sidebar links consolidate into one single New Project entry point.
  const aiLinksMatch = shell.match(/const AI_SIDEBAR_LINKS = \[([\s\S]*?)\];/);
  assert.ok(aiLinksMatch, "AI_SIDEBAR_LINKS should exist");
  assert.match(aiLinksMatch[1], /href:\s*"\/create"/);
  assert.match(aiLinksMatch[1], /label:\s*"New Project"/);
  assert.doesNotMatch(aiLinksMatch[1], /href:\s*"\/brief-studio"|href:\s*"\/analysis"|href:\s*"\/brief"|label:\s*"Brief Studio"|label:\s*"New Request"|label:\s*"Analysis"|label:\s*"Project Brief"/);
  assert.equal(
    matchesNavItem("/brief-studio", { href: "/create", matchPaths: ["/brief-studio", "/analysis", "/brief"] }),
    true
  );
  assert.equal(
    matchesNavItem("/analysis", { href: "/create", matchPaths: ["/brief-studio", "/analysis", "/brief"] }),
    true
  );
  assert.equal(
    matchesNavItem("/brief", { href: "/create", matchPaths: ["/brief-studio", "/analysis", "/brief"] }),
    true
  );

  // Top-right header no longer renders the "New Brief" button.
  assert.doesNotMatch(shell, /New Brief/);

  // Scoped loading & error boundaries keep WorkspaceShell visible.
  for (const rel of [
    "../app/client/loading.js",
    "../app/client/error.js",
    "../app/freelancer/loading.js",
    "../app/freelancer/error.js",
    "../app/create/loading.js",
    "../app/brief-studio/loading.js",
    "../app/analysis/loading.js",
    "../app/brief/loading.js",
  ]) {
    const src = readFileSync(new URL(rel, import.meta.url), "utf8");
    assert.match(src, /WorkspaceShell/);
  }
});
