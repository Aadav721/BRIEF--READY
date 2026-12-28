/**
 * Centralized feature flag and non-secret constants for temporary Public Demo Login Mode.
 *
 * When DEMO_LOGIN_MODE is enabled ("true"), /login presents ONLY one-click
 * "Continue as Client" and "Continue as Freelancer" demo access backed by
 * secure server-side authentication (/api/demo-auth).
 *
 * When DEMO_LOGIN_MODE is disabled ("false"), the complete original BriefReady
 * authentication experience is automatically restored.
 *
 * Restoration command: see docs/DEMO_LOGIN_MODE_RESTORATION.md (command `721`).
 */

export const DEFAULT_DEMO_LOGIN_MODE = true;

export const DEMO_SESSION_MAX_AGE_SECONDS = 7200; // 2 hours
export const DEMO_SESSION_COOKIE_NAME = "br_demo_session";

// Non-secret public identifiers of the designated shared demo accounts (never credentials).
export const DEMO_CLIENT_USER_ID = "d5dd6c27-b913-41f9-aa7f-9df65457118b";
export const DEMO_FREELANCER_USER_ID = "e606cc45-9ce1-4726-b2d1-802437eeeea5";

export const DEMO_USER_IDS = Object.freeze([
  DEMO_CLIENT_USER_ID,
  DEMO_FREELANCER_USER_ID,
]);

const DEMO_USER_ID_SET = new Set(DEMO_USER_IDS);

export function isDemoLoginModeEnabled(envOverride = undefined) {
  const raw =
    envOverride !== undefined
      ? envOverride
      : typeof process !== "undefined" && process?.env
        ? process.env.DEMO_LOGIN_MODE
        : undefined;
  if (typeof raw === "string" && raw.trim() !== "") {
    return raw.trim().toLowerCase() === "true";
  }
  return DEFAULT_DEMO_LOGIN_MODE;
}

export function isDemoUserId(userId) {
  if (!userId || typeof userId !== "string") return false;
  return DEMO_USER_ID_SET.has(userId.trim().toLowerCase());
}

export function getExpectedDemoUserId(role) {
  if (role === "client") return DEMO_CLIENT_USER_ID;
  if (role === "freelancer") return DEMO_FREELANCER_USER_ID;
  return null;
}

export function getDemoRedirectPath(role) {
  if (role === "client") return "/client/dashboard";
  if (role === "freelancer") return "/freelancer/dashboard";
  return "/login";
}
