import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  AUTH_QUERY_ERRORS,
  evaluatePasswordStrength,
  mapOAuthCallbackError,
  mapPasswordUpdateError,
  mapRecoverySendError,
  mapVerifyOtpError,
  MAX_OTP_ATTEMPTS,
  normalizeOtpCode,
  validateOtpCode,
} from "../lib/authErrors.js";

test("evaluatePasswordStrength rejects empty/weak passwords and accepts strong ones & passphrases", () => {
  assert.equal(evaluatePasswordStrength("").ok, false);
  assert.equal(evaluatePasswordStrength("short1!").ok, false);
  assert.equal(evaluatePasswordStrength("password").ok, false);
  assert.equal(evaluatePasswordStrength("12345678").ok, false);
  assert.equal(evaluatePasswordStrength("aaaaaaaa").ok, false);
  assert.equal(evaluatePasswordStrength("abcdefgh").ok, false);

  const mixed = evaluatePasswordStrength("BriefReady2026!");
  assert.equal(mixed.ok, true);
  assert.equal(mixed.label, "Strong");

  const good = evaluatePasswordStrength("Secure123");
  assert.equal(good.ok, true);
  assert.equal(good.score >= 3, true);

  const passphrase = evaluatePasswordStrength("correct horse battery");
  assert.equal(passphrase.ok, true);
});

test("normalizeOtpCode and validateOtpCode accept 6-8 digit numeric codes and reject invalid input", () => {
  assert.equal(normalizeOtpCode("123 456"), "123456");
  assert.equal(normalizeOtpCode("12-34-56-78"), "12345678");
  assert.equal(validateOtpCode("").ok, false);
  assert.equal(validateOtpCode("12345").ok, false);
  assert.equal(validateOtpCode("123456789").ok, false);
  assert.equal(validateOtpCode("12ab56").ok, false);
  assert.deepEqual(validateOtpCode("482 910"), { ok: true, code: "482910", message: null });
  assert.deepEqual(validateOtpCode("48291012"), { ok: true, code: "48291012", message: null });
});

test("mapOAuthCallbackError maps cancellation, disabled provider, conflict, and hides raw errors", () => {
  assert.equal(mapOAuthCallbackError("access_denied", ""), "oauth_cancelled");
  assert.equal(mapOAuthCallbackError("server_error", "provider_disabled"), "oauth_provider_disabled");
  assert.equal(mapOAuthCallbackError("error", "identity_already_exists"), "oauth_conflict");
  assert.equal(mapOAuthCallbackError("raw_secret_token_xyz", "unknown"), "oauth_failed");
  assert.ok(AUTH_QUERY_ERRORS.oauth_cancelled);
  assert.ok(AUTH_QUERY_ERRORS.oauth_provider_disabled);
  assert.ok(AUTH_QUERY_ERRORS.oauth_conflict);
});

test("mapRecoverySendError stays non-enumerating for unknown accounts and surfaces service errors", () => {
  const missingUser = mapRecoverySendError({ code: "user_not_found", message: "User not found" });
  assert.equal(missingUser.shouldAdvanceToOtp, true);

  const generic = mapRecoverySendError({ status: 400, message: "No user with that email" });
  assert.equal(generic.shouldAdvanceToOtp, true);

  const rate = mapRecoverySendError({ code: "over_email_send_rate_limit", status: 429 });
  assert.equal(rate.shouldAdvanceToOtp, false);
  assert.equal(rate.code, "rate_limit");

  const unauth = mapRecoverySendError({ code: "email_address_not_authorized", message: "Email address not authorized" });
  assert.equal(unauth.shouldAdvanceToOtp, false);
  assert.equal(unauth.code, "email_not_authorized");

  const smtp = mapRecoverySendError({ status: 500, message: "Error sending recovery email" });
  assert.equal(smtp.shouldAdvanceToOtp, false);
  assert.equal(smtp.code, "smtp_delivery_failed");

  const net = mapRecoverySendError(new TypeError("Failed to fetch"));
  assert.equal(net.shouldAdvanceToOtp, false);
  assert.equal(net.code, "network_error");
});

test("mapVerifyOtpError classifies expired/invalid/rate-limit/network safely", () => {
  const expired = mapVerifyOtpError({ code: "otp_expired", message: "Token has expired or is invalid" });
  assert.equal(expired.code, "otp_expired");
  assert.equal(expired.countsAsAttempt, true);

  const invalid = mapVerifyOtpError({ message: "Invalid OTP raw_secret_99" });
  assert.equal(invalid.code, "invalid_otp");
  assert.equal(invalid.countsAsAttempt, true);
  assert.doesNotMatch(invalid.message, /raw_secret_99/);

  const rate = mapVerifyOtpError({ status: 429, message: "Too many requests" });
  assert.equal(rate.code, "rate_limit");
  assert.equal(rate.countsAsAttempt, false);

  const net = mapVerifyOtpError(new TypeError("Failed to fetch"));
  assert.equal(net.code, "network_error");
  assert.equal(net.countsAsAttempt, false);
  assert.equal(MAX_OTP_ATTEMPTS, 5);
});

test("mapPasswordUpdateError handles same_password, weak_password, expired session, and hides raw text", () => {
  assert.equal(mapPasswordUpdateError({ code: "same_password" }).code, "same_password");
  assert.equal(mapPasswordUpdateError({ code: "weak_password" }).code, "weak_password");

  const expired = mapPasswordUpdateError({ status: 401, message: "Auth session missing!" });
  assert.equal(expired.code, "session_expired");
  assert.equal(expired.sessionExpired, true);

  const unknown = mapPasswordUpdateError({ message: "internal_secret_xyz" });
  assert.doesNotMatch(unknown.message, /internal_secret_xyz/);
});

test("Auth pages wire Google Sign-In, PasswordInput, Forgot Password link, OTP recovery, and secure callbacks", () => {
  const passwordInputSrc = readFileSync(new URL("../components/auth/PasswordInput.js", import.meta.url), "utf8");
  const googleBtnSrc = readFileSync(new URL("../components/auth/GoogleSignInButton.js", import.meta.url), "utf8");
  const loginSelSrc = readFileSync(new URL("../components/auth/StandardLoginView.js", import.meta.url), "utf8");
  const signupSelSrc = readFileSync(new URL("../app/signup/page.js", import.meta.url), "utf8");
  const roleLoginSrc = readFileSync(new URL("../components/auth/RoleLoginForm.js", import.meta.url), "utf8");
  const clientSignupSrc = readFileSync(new URL("../app/signup/client/page.js", import.meta.url), "utf8");
  const freelancerSignupSrc = readFileSync(new URL("../app/signup/freelancer/page.js", import.meta.url), "utf8");
  const forgotSrc = readFileSync(new URL("../app/forgot-password/page.js", import.meta.url), "utf8");
  const resetSrc = readFileSync(new URL("../app/auth/reset-password/page.js", import.meta.url), "utf8");
  const callbackSrc = readFileSync(new URL("../app/auth/callback/route.js", import.meta.url), "utf8");
  const dashboardSrc = readFileSync(new URL("../app/dashboard/page.js", import.meta.url), "utf8");
  const iconsSrc = readFileSync(new URL("../components/common/Icons.js", import.meta.url), "utf8");

  // Icons & PasswordInput
  assert.match(iconsSrc, /export const EyeIcon/);
  assert.match(iconsSrc, /export const EyeOffIcon/);
  assert.match(passwordInputSrc, /useState\(false\)/);
  assert.match(passwordInputSrc, /visible \? "text" : "password"/);
  assert.match(passwordInputSrc, /aria-label=\{toggleLabel\}/);
  assert.match(passwordInputSrc, /aria-pressed=\{visible\}/);

  // Google Sign-In on all login & signup pages
  assert.match(googleBtnSrc, /label = "Continue with Google"/);
  assert.match(googleBtnSrc, /prompt:\s*"select_account"/);
  for (const src of [loginSelSrc, signupSelSrc, roleLoginSrc, clientSignupSrc, freelancerSignupSrc]) {
    assert.match(src, /<GoogleSignInButton/);
    assert.match(src, /Continue with Google/);
    assert.doesNotMatch(src, /dangerouslySetInnerHTML/);
    assert.doesNotMatch(src, /SERVICE_ROLE|service_role/);
  }

  // PasswordInput used everywhere (no raw type="password" left in auth screens)
  for (const src of [roleLoginSrc, clientSignupSrc, freelancerSignupSrc, resetSrc]) {
    assert.match(src, /<PasswordInput/);
    assert.doesNotMatch(src, /type="password"/);
  }

  // Forgot Password link placed below PasswordInput on RoleLoginForm
  const pwdIdx = roleLoginSrc.indexOf("<PasswordInput");
  const forgotIdx = roleLoginSrc.indexOf('href="/forgot-password"');
  assert.ok(pwdIdx > 0 && forgotIdx > pwdIdx, "Forgot Password link must appear below the password input");

  // Forgot Password uses Supabase OTP recovery + attempt limit + cooldown + non-enumerating copy
  assert.match(forgotSrc, /Send Verification Code/);
  assert.match(forgotSrc, /resetPasswordForEmail/);
  assert.match(forgotSrc, /verifyOtp\(\{/);
  assert.match(forgotSrc, /type:\s*"recovery"/);
  assert.match(forgotSrc, /MAX_OTP_ATTEMPTS/);
  assert.match(forgotSrc, /RESEND_COOLDOWN_SECONDS/);
  assert.match(forgotSrc, /If an account exists/);
  assert.doesNotMatch(forgotSrc, /localStorage|sessionStorage/);

  // Reset Password validates strength, checks session, signs out others, handles expired session
  assert.match(resetSrc, /evaluatePasswordStrength/);
  assert.match(resetSrc, /mapPasswordUpdateError/);
  assert.match(resetSrc, /updateUser\(\{\s*password\s*\}\)/);
  assert.match(resetSrc, /scope:\s*"others"/);
  assert.match(resetSrc, /if \(mapped\.sessionExpired\)/);
  assert.doesNotMatch(resetSrc, /localStorage|sessionStorage/);

  // Callback route handles OAuth errors cleanly without raw error_description leakage
  assert.match(callbackSrc, /mapOAuthCallbackError/);
  assert.match(callbackSrc, /OAUTH_NEXT_COOKIE/);
  assert.match(callbackSrc, /maxAge:\s*0/);
  assert.doesNotMatch(callbackSrc, /error_description/);
  // GoogleSignInButton keeps redirectTo free of nested ?next= query strings (avoids Supabase double-encoding)
  assert.match(googleBtnSrc, /redirectTo = `\$\{window\.location\.origin\}\/auth\/callback`/);
  assert.match(googleBtnSrc, /briefready_oauth_next=/);

  // Dashboard redirects admins correctly
  assert.match(dashboardSrc, /role === "admin"/);
  assert.match(dashboardSrc, /\/admin/);
});
