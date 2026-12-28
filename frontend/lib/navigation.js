/**
 * Pure navigation helpers shared across WorkspaceShell, breadcrumbs, and tests.
 * Keeps route matching strictly derived from Next.js `usePathname()`.
 */

export function normalizeRoutePath(rawPathname) {
  if (typeof rawPathname !== "string" || !rawPathname.trim()) {
    return "/";
  }
  const withoutQuery = rawPathname.split("?")[0].split("#")[0];
  const withLeadingSlash = withoutQuery.startsWith("/") ? withoutQuery : `/${withoutQuery}`;
  const cleaned = withLeadingSlash.replace(/\/+$/, "");
  return cleaned || "/";
}

export function isRouteActive(pathname, href) {
  const cleanPath = normalizeRoutePath(pathname);
  const cleanHref = normalizeRoutePath(href);
  if (cleanHref === "/") {
    return cleanPath === "/";
  }
  return cleanPath === cleanHref || cleanPath.startsWith(`${cleanHref}/`);
}

export function matchesNavItem(pathname, item) {
  if (!item || !item.href) return false;
  if (isRouteActive(pathname, item.href)) return true;
  if (Array.isArray(item.matchPaths)) {
    return item.matchPaths.some((alias) => isRouteActive(pathname, alias));
  }
  return false;
}

export function formatUnreadBadge(count) {
  const num = Number(count);
  if (!Number.isFinite(num) || num <= 0) return "";
  return num > 99 ? "99+" : String(Math.floor(num));
}

export function getDashboardPathForRole(accountRole) {
  if (accountRole === "client") return "/client/dashboard";
  if (accountRole === "freelancer") return "/freelancer/dashboard";
  if (accountRole === "admin") return "/admin";
  return "/onboarding";
}

/**
 * Determines whether an auth event should flip `profileLoading` to true.
 * Silent background refreshes (TOKEN_REFRESHED / focus / same-user SIGNED_IN)
 * must NOT unmount the active page or flash permission screens.
 */
export function shouldShowProfileLoading({ loadedUserId, nextUserId, hasLoadedProfile }) {
  if (!nextUserId) return false;
  if (hasLoadedProfile && loadedUserId === nextUserId) {
    return false;
  }
  return true;
}

/**
 * Only clear an already-loaded profile on definitive auth/identity failures
 * (401 unauthorized, 403 forbidden, 404 missing profile) — never on transient
 * network errors, timeouts, or 5xx cold-start responses.
 */
export function shouldClearProfileOnError(status) {
  return status === 401 || status === 403 || status === 404;
}
