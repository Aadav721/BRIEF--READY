import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  getDashboardPathForRole,
  isRouteActive,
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
    "/analysis",
    "/brief",
    "/client/dashboard",
    "/client/projects",
    "/client/execution",
    "/client/estimator",
    "/client/recommendations",
    "/freelancers",
    "/client/milestones",
    "/client/messages",
    "/client/meetings",
    "/client/notifications",
    "/client/reviews",
    "/client/disputes",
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
    "/freelancer/matches",
    "/freelancer/projects",
    "/freelancer/execution",
    "/freelancer/assistant",
    "/freelancer/planner",
    "/freelancer/messages",
    "/freelancer/meetings",
    "/freelancer/notifications",
    "/freelancer/portfolio",
    "/freelancer/certificates",
    "/freelancer/performance",
    "/freelancer/reviews",
    "/freelancer/disputes",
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
  assert.match(shell, /isRouteActive\(pathname, href\)/);
  assert.match(shell, /isRoleResolving/);
  assert.match(shell, /Retry Workspace Load/);
  assert.doesNotMatch(shell, /router\.push\(/);

  assert.match(layout, /WorkspaceUIProvider/);
  assert.match(auth, /loadedProfileUserIdRef/);
  assert.match(auth, /shouldClearProfileOnError/);
  assert.match(auth, /shouldShowProfileLoading/);
  assert.match(guard, /profileLoading && !platformProfile/);
  assert.match(guard, /Retry/);

  // Scoped loading & error boundaries keep WorkspaceShell visible.
  for (const rel of [
    "../app/client/loading.js",
    "../app/client/error.js",
    "../app/freelancer/loading.js",
    "../app/freelancer/error.js",
    "../app/create/loading.js",
    "../app/analysis/loading.js",
    "../app/brief/loading.js",
  ]) {
    const src = readFileSync(new URL(rel, import.meta.url), "utf8");
    assert.match(src, /WorkspaceShell/);
  }
});
