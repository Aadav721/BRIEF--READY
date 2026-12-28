import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

import {
  DEMO_CLIENT_USER_ID,
  DEMO_FREELANCER_USER_ID,
  getDemoRedirectPath,
  getExpectedDemoUserId,
  isDemoLoginModeEnabled,
  isDemoUserId,
} from "../lib/demoMode.js";

test("centralized DEMO_LOGIN_MODE flag switches cleanly between demo and standard auth", () => {
  assert.equal(isDemoLoginModeEnabled("true"), true);
  assert.equal(isDemoLoginModeEnabled("TRUE"), true);
  assert.equal(isDemoLoginModeEnabled("false"), false);
  assert.equal(isDemoLoginModeEnabled("FALSE"), false);
  assert.equal(isDemoLoginModeEnabled("0"), false);

  assert.equal(isDemoUserId(DEMO_CLIENT_USER_ID), true);
  assert.equal(isDemoUserId(DEMO_FREELANCER_USER_ID), true);
  assert.equal(isDemoUserId("11111111-1111-4111-8111-111111111111"), false);
  assert.equal(isDemoUserId(null), false);

  assert.equal(getExpectedDemoUserId("client"), DEMO_CLIENT_USER_ID);
  assert.equal(getExpectedDemoUserId("freelancer"), DEMO_FREELANCER_USER_ID);
  assert.equal(getExpectedDemoUserId("admin"), null);

  assert.equal(getDemoRedirectPath("client"), "/client/dashboard");
  assert.equal(getDemoRedirectPath("freelancer"), "/freelancer/dashboard");
  assert.equal(getDemoRedirectPath("admin"), "/login");
});

test("PublicDemoLoginView shows ONLY two one-click buttons with zero credentials or OAuth", () => {
  const demoView = readFileSync(new URL("../components/auth/PublicDemoLoginView.js", import.meta.url), "utf8");
  assert.match(demoView, /PUBLIC DEMO ACCESS/);
  assert.match(demoView, /Continue as Client/);
  assert.match(demoView, /Continue as Freelancer/);
  assert.match(demoView, /\/api\/demo-auth/);

  assert.doesNotMatch(demoView, /type="email"|type="password"|GoogleSignInButton|Forgot password|Create Client Account|Create Freelancer Account/i);
  assert.doesNotMatch(demoView, /CLIENT001|FREELANCER001|example\.clientt\.001@gmail\.com|example\.freelancer\.001@gmail\.com|721/);
});

test("StandardLoginView, proxy, API handler, banner, local signOut, and restoration doc preserve original auth", () => {
  const stdView = readFileSync(new URL("../components/auth/StandardLoginView.js", import.meta.url), "utf8");
  const loginPage = readFileSync(new URL("../app/login/page.js", import.meta.url), "utf8");
  const routeSrc = readFileSync(new URL("../app/api/demo-auth/route.js", import.meta.url), "utf8");
  const proxySrc = readFileSync(new URL("../lib/supabase/proxy.js", import.meta.url), "utf8");
  const shellSrc = readFileSync(new URL("../components/layout/WorkspaceShell.js", import.meta.url), "utf8");
  const authSrc = readFileSync(new URL("../components/providers/AuthProvider.js", import.meta.url), "utf8");
  const restoreDocUrl = new URL("../../docs/DEMO_LOGIN_MODE_RESTORATION.md", import.meta.url);

  // /login toggles strictly via centralized flag and preserves StandardLoginView.
  assert.match(loginPage, /isDemoLoginModeEnabled/);
  assert.match(loginPage, /PublicDemoLoginView/);
  assert.match(loginPage, /StandardLoginView/);
  assert.match(stdView, /GoogleSignInButton/);
  assert.match(stdView, /\/login\/client/);
  assert.match(stdView, /\/login\/freelancer/);
  assert.match(stdView, /\/signup\/client/);
  assert.match(stdView, /\/signup\/freelancer/);

  // Server-side route handler enforces flag, CSRF same-origin, rate limit, role & UUID verification, no hardcoded secrets.
  assert.match(routeSrc, /isDemoLoginModeEnabled\(\)/);
  assert.match(routeSrc, /isSameOriginRequest/);
  assert.match(routeSrc, /checkRateLimit/);
  assert.match(routeSrc, /getExpectedDemoUserId/);
  assert.match(routeSrc, /signInWithPassword/);
  assert.match(routeSrc, /DEMO_CLIENT_PASSWORD/);
  assert.match(routeSrc, /DEMO_FREELANCER_PASSWORD/);
  assert.match(routeSrc, /no-store/);
  assert.doesNotMatch(routeSrc, /CLIENT001|FREELANCER001|SERVICE_ROLE|721/);

  // Proxy redirects hidden auth forms only during demo mode.
  assert.match(proxySrc, /isDemoLoginModeEnabled\(\)/);
  assert.match(proxySrc, /\/login\/client/);
  assert.match(proxySrc, /\/signup/);
  assert.match(proxySrc, /\/forgot-password/);

  // Persistent dashboard demo banner & concurrent-safe local sign-out.
  assert.match(shellSrc, /isDemoUserId\(user\?\.id\)/);
  assert.match(shellSrc, /public BriefReady demo workspace/i);
  assert.match(authSrc, /signOut\(\{ scope: "local" \}\)/);

  // Permanent restoration doc exists and documents command 721.
  assert.equal(existsSync(restoreDocUrl), true);
  const docText = readFileSync(restoreDocUrl, "utf8");
  assert.match(docText, /721/);
  assert.match(docText, /DEFAULT_DEMO_LOGIN_MODE = false/);
  assert.match(docText, /DEMO_LOGIN_MODE=false/);
});
