/**
 * Shared redirect-path sanitizer preventing open-redirect vulnerabilities (F-20).
 * Accepts strictly relative single-slash application paths.
 */

export function sanitizeRedirectPath(rawNext, fallback = "/dashboard") {
  if (typeof rawNext !== "string") {
    return fallback;
  }
  const trimmed = rawNext.trim();
  if (!trimmed) {
    return fallback;
  }
  // Must start with a single '/', forbid protocol-relative '//', backslashes, and CRLF.
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\r\n\0]/.test(trimmed)
  ) {
    return fallback;
  }
  // Reject scheme-like smuggling inside path prefix (e.g. "/https://...")? No, check URL parsing.
  try {
    const parsed = new URL(trimmed, "http://briefready.local");
    if (parsed.origin !== "http://briefready.local") {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

export function isProtectedWorkspacePath(pathname) {
  if (typeof pathname !== "string") return false;
  return (
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/") ||
    pathname === "/create" ||
    pathname.startsWith("/create/") ||
    pathname === "/analysis" ||
    pathname.startsWith("/analysis/") ||
    pathname === "/brief" ||
    pathname.startsWith("/brief/") ||
    pathname === "/brief-studio" ||
    pathname.startsWith("/brief-studio/") ||
    pathname === "/onboarding" ||
    pathname.startsWith("/onboarding/") ||
    pathname === "/client" ||
    pathname.startsWith("/client/") ||
    pathname === "/freelancer" ||
    pathname.startsWith("/freelancer/") ||
    pathname === "/freelancers" ||
    pathname.startsWith("/freelancers/") ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/")
  );
}
