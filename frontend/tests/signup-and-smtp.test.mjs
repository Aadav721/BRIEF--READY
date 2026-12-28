import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  isValidEmailFormat,
  mapResendError,
  mapSignupError,
  validateSignupFields,
} from "../lib/authErrors.js";

test("validateSignupFields validates client & freelancer signup inputs cleanly", () => {
  assert.equal(isValidEmailFormat("user@example.com"), true);
  assert.equal(isValidEmailFormat("not-an-email"), false);

  const ok = validateSignupFields({
    fullName: "  Ada Lovelace ",
    email: " ada@example.com ",
    password: "StrongPassword123!",
    confirmPassword: "StrongPassword123!",
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.fullName, "Ada Lovelace");
  assert.equal(ok.email, "ada@example.com");

  assert.equal(
    validateSignupFields({
      fullName: "Ada",
      email: "bad-email",
      password: "StrongPassword123!",
      confirmPassword: "StrongPassword123!",
    }).code,
    "invalid_email"
  );

  assert.equal(
    validateSignupFields({
      fullName: "Ada",
      email: "ada@example.com",
      password: "short",
      confirmPassword: "short",
    }).code,
    "weak_password"
  );

  assert.equal(
    validateSignupFields({
      fullName: "Ada",
      email: "ada@example.com",
      password: "StrongPassword123!",
      confirmPassword: "DifferentPassword!",
    }).code,
    "password_mismatch"
  );
});

test("mapSignupError classifies all Supabase signup errors without leaking raw text", () => {
  const dup = mapSignupError({ code: "user_already_exists", message: "User already registered" }, "client");
  assert.equal(dup.code, "duplicate_email");
  assert.equal(dup.isDuplicate, true);
  assert.match(dup.message, /Client Sign In/i);

  const dupFl = mapSignupError({ message: "Email already exists" }, "freelancer");
  assert.equal(dupFl.code, "duplicate_email");
  assert.match(dupFl.message, /Freelancer Sign In/i);

  const smtpAuth = mapSignupError(
    { code: "email_address_not_authorized", message: "Email address not authorized" },
    "client"
  );
  assert.equal(smtpAuth.code, "email_not_authorized");
  assert.match(smtpAuth.message, /Custom SMTP/i);

  const rate = mapSignupError({ code: "over_email_send_rate_limit", status: 429, message: "Email rate limit exceeded" });
  assert.equal(rate.code, "rate_limit");
  assert.match(rate.message, /rate limit/i);

  const smtpFail = mapSignupError({ status: 500, message: "Error sending confirmation email" });
  assert.equal(smtpFail.code, "smtp_delivery_failed");
  assert.match(smtpFail.message, /SMTP/i);

  const badEmail = mapSignupError({ code: "email_address_invalid", message: "Unable to validate email address" });
  assert.equal(badEmail.code, "invalid_email");

  const weak = mapSignupError({ code: "weak_password", message: "Password is known to be weak and easy to guess" });
  assert.equal(weak.code, "weak_password");

  const netErr = mapSignupError(new TypeError("Failed to fetch"));
  assert.equal(netErr.code, "network_error");
  assert.match(netErr.message, /internet connection/i);

  const outage = mapSignupError({ status: 503, message: "Upstream database connection pool exhausted" });
  assert.equal(outage.code, "service_unavailable");
  assert.doesNotMatch(outage.message, /pool exhausted/i);

  const rawLeak = mapSignupError({
    status: 400,
    message: "PG::SyntaxError secret_token=DO_NOT_LEAK stacktrace at auth.go:99",
  });
  assert.equal(rawLeak.code, "unknown_error");
  assert.doesNotMatch(rawLeak.message, /PG::SyntaxError|DO_NOT_LEAK|auth\.go/i);
});

test("mapResendError handles rate limits, SMTP errors, network failure, and prevents leakage", () => {
  assert.equal(mapResendError({ status: 429, message: "For security purposes, you can only request this after 40 seconds." }).code, "rate_limit");
  assert.equal(mapResendError({ code: "email_address_not_authorized", message: "Email address not authorized" }).code, "email_not_authorized");
  assert.equal(mapResendError({ message: "Error sending confirmation email via smtp" }).code, "smtp_delivery_failed");
  assert.equal(mapResendError(new TypeError("Failed to fetch")).code, "network_error");
  assert.equal(mapResendError({ status: 502, message: "Internal gateway error" }).code, "service_unavailable");

  const unknown = mapResendError({ message: "raw_internal_secret_xyz" });
  assert.equal(unknown.code, "unknown_error");
  assert.doesNotMatch(unknown.message, /raw_internal_secret_xyz/i);
});

test("Client signup, Freelancer signup, and ConfirmationPendingPanel enforce UX, security & role isolation", () => {
  const clientSrc = readFileSync(new URL("../app/signup/client/page.js", import.meta.url), "utf8");
  const freelancerSrc = readFileSync(new URL("../app/signup/freelancer/page.js", import.meta.url), "utf8");
  const panelSrc = readFileSync(new URL("../components/auth/ConfirmationPendingPanel.js", import.meta.url), "utf8");

  // Client signup preserves role intent, uses shared error mapper, confirmation panel & duplicate links
  assert.match(clientSrc, /validateSignupFields/);
  assert.match(clientSrc, /mapSignupError\(signUpError,\s*"client"\)/);
  assert.match(clientSrc, /<ConfirmationPendingPanel/);
  assert.match(clientSrc, /role="client"/);
  assert.match(clientSrc, /\/onboarding\?intent=client/);
  assert.match(clientSrc, /selectAccountRole\("client"/);
  assert.doesNotMatch(clientSrc, /selectAccountRole\("admin"/);
  assert.doesNotMatch(clientSrc, /dangerouslySetInnerHTML/);

  // Freelancer signup preserves Account & Profile steps, resume logic, error mapping & role isolation (no Certificate/Verification steps)
  assert.match(freelancerSrc, /validateSignupFields/);
  assert.match(freelancerSrc, /mapSignupError\(signUpError,\s*"freelancer"\)/);
  assert.match(freelancerSrc, /<ConfirmationPendingPanel/);
  assert.match(freelancerSrc, /role="freelancer"/);
  assert.match(freelancerSrc, /\/onboarding\?intent=freelancer/);
  assert.match(freelancerSrc, /selectAccountRole\("freelancer"/);
  assert.match(freelancerSrc, /getFreelancerOnboardingStatus/);
  assert.doesNotMatch(freelancerSrc, /uploadCertificateWithProgress|3\. Certificate|4\. Verification/);
  assert.match(freelancerSrc, /handleAssignFreelancerNow/);
  assert.doesNotMatch(freelancerSrc, /selectAccountRole\("admin"/);
  assert.doesNotMatch(freelancerSrc, /dangerouslySetInnerHTML/);

  // ConfirmationPendingPanel displays email, resend via Supabase, cooldown, return-to-login & honest errors
  assert.match(panelSrc, /<strong>\{email\}<\/strong>/);
  assert.match(panelSrc, /supabase\.auth\.resend\(/);
  assert.match(panelSrc, /type:\s*"signup"/);
  assert.match(panelSrc, /mapResendError/);
  assert.match(panelSrc, /if\s*\(error\)\s*\{[\s\S]*return;\s*\}/); // Never fakes resend success on failure
  assert.match(panelSrc, /RESEND_COOLDOWN_SECONDS/);
  assert.match(panelSrc, /Return to Client Sign In/);
  assert.match(panelSrc, /Return to Freelancer Sign In/);
  assert.match(panelSrc, /You must confirm your email/);
});
