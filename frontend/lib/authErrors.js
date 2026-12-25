/**
 * Safe, consistent authentication error classification for Client & Freelancer signup
 * and email confirmation resend flows.
 *
 * Security guarantee:
 * - Never returns raw Supabase/PostgreSQL error strings, stack traces, tokens, or secrets.
 * - Classifies errors strictly into safe, user-friendly guidance categories.
 */

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_OTP_ATTEMPTS = 5;
export const RESEND_COOLDOWN_SECONDS = 60;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_RE = /^\d{6,8}$/;
const COMMON_WEAK_PASSWORDS = new Set([
  "password",
  "password1",
  "password123",
  "passw0rd",
  "12345678",
  "123456789",
  "1234567890",
  "qwerty123",
  "qwertyui",
  "abc12345",
  "letmein1",
  "admin123",
  "welcome1",
  "iloveyou",
  "changeme",
  "briefready",
  "briefready1",
]);

export const AUTH_QUERY_ERRORS = {
  session_expired: "Your session has expired. Please sign in again to continue.",
  auth_link_expired: "That confirmation or reset link is invalid or has expired. Please try again.",
  auth_unconfigured: "Authentication is temporarily unavailable. Please try again later.",
  oauth_cancelled: "Google sign-in was cancelled. You can try again or sign in with email and password.",
  oauth_provider_disabled:
    "Google sign-in is not currently enabled on the authentication server. Please continue with email and password.",
  oauth_conflict:
    "An account conflict occurred during Google sign-in. If you already registered with email and password, sign in that way or verify your email first.",
  oauth_failed:
    "Google sign-in could not be completed. Please try again or continue with email and password.",
};

export function isValidEmailFormat(raw) {
  return typeof raw === "string" && EMAIL_RE.test(raw.trim());
}

export function normalizeOtpCode(raw) {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\s-]+/g, "").trim();
}

export function validateOtpCode(raw) {
  const code = normalizeOtpCode(raw);
  if (!code) {
    return { ok: false, code: "", message: "Please enter the verification code from your email." };
  }
  if (!OTP_RE.test(code)) {
    return {
      ok: false,
      code,
      message: "Please enter a valid 6-to-8-digit numeric verification code.",
    };
  }
  return { ok: true, code, message: null };
}

/**
 * Evaluate password strength for UX feedback and reset-password enforcement.
 * Accepts either a 12+ character passphrase or an 8+ character password containing
 * at least 3 of 4 character categories (uppercase, lowercase, digit, symbol).
 */
export function evaluatePasswordStrength(rawPassword) {
  const password = typeof rawPassword === "string" ? rawPassword : "";
  const checks = {
    length: password.length >= MIN_PASSWORD_LENGTH,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    number: /\d/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  };

  if (!password) {
    return {
      score: 0,
      label: "Enter password",
      checks,
      ok: false,
      message: "Please enter a new password.",
    };
  }

  if (!checks.length) {
    return {
      score: 1,
      label: "Too short",
      checks,
      ok: false,
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    };
  }

  const lower = password.toLowerCase();
  const allSameChar = /^(.)\1+$/.test(password);
  if (allSameChar || COMMON_WEAK_PASSWORDS.has(lower)) {
    return {
      score: 1,
      label: "Weak",
      checks,
      ok: false,
      message: "This password is too common or predictable. Choose a more unique password.",
    };
  }

  const categoryCount = [checks.upper, checks.lower, checks.number, checks.symbol].filter(Boolean).length;
  const isPassphrase = password.length >= 12;

  if (!isPassphrase && categoryCount < 3) {
    return {
      score: 2,
      label: "Weak",
      checks,
      ok: false,
      message:
        "Use at least 3 of: uppercase letters, lowercase letters, numbers, and symbols — or a passphrase of 12+ characters.",
    };
  }

  if (password.length >= 12 && categoryCount >= 3) {
    return { score: 4, label: "Strong", checks, ok: true, message: null };
  }
  if (password.length >= 10 && categoryCount >= 3) {
    return { score: 3, label: "Good", checks, ok: true, message: null };
  }
  return { score: 3, label: "Fair", checks, ok: true, message: null };
}

export function validateSignupFields({
  fullName,
  email,
  password,
  confirmPassword,
  minPasswordLength = MIN_PASSWORD_LENGTH,
}) {
  const cleanName = typeof fullName === "string" ? fullName.trim() : "";
  const cleanEmail = typeof email === "string" ? email.trim() : "";
  if (cleanName.length < 2) {
    return { ok: false, code: "invalid_name", message: "Please enter your full name (at least 2 characters)." };
  }
  if (!cleanEmail || !isValidEmailFormat(cleanEmail)) {
    return { ok: false, code: "invalid_email", message: "Please enter a valid email address." };
  }
  if (!password || password.length < minPasswordLength) {
    return {
      ok: false,
      code: "weak_password",
      message: `Password must be at least ${minPasswordLength} characters long.`,
    };
  }
  if (password !== confirmPassword) {
    return {
      ok: false,
      code: "password_mismatch",
      message: "Password and confirm password do not match.",
    };
  }
  return { ok: true, fullName: cleanName, email: cleanEmail };
}

function extractErrorMeta(error) {
  const code = String(error?.code || "").toLowerCase();
  const message = String(error?.message || "").toLowerCase();
  const name = String(error?.name || "").toLowerCase();
  const status = typeof error?.status === "number" ? error.status : 0;
  return { code, message, name, status };
}

function isNetworkFailure({ message, name, status }) {
  return (
    status === 0 &&
    (name === "typeerror" ||
      message.includes("failed to fetch") ||
      message.includes("networkerror") ||
      message.includes("network request failed") ||
      message.includes("load failed") ||
      message.includes("fetch failed"))
  );
}

export function mapSignupError(error, role = "client") {
  const roleLabel = role === "freelancer" ? "Freelancer" : "Client";
  const meta = extractErrorMeta(error);
  const { code, message, status } = meta;

  if (
    code === "user_already_exists" ||
    code === "email_exists" ||
    message.includes("already registered") ||
    message.includes("already exists")
  ) {
    return {
      code: "duplicate_email",
      isDuplicate: true,
      message: `An account with this email already exists. Please use ${roleLabel} Sign In or Forgot Password.`,
    };
  }

  if (
    code === "email_address_not_authorized" ||
    message.includes("email address not authorized") ||
    message.includes("not authorized") && message.includes("email") ||
    message.includes("authorized addresses")
  ) {
    return {
      code: "email_not_authorized",
      isDuplicate: false,
      message:
        "Confirmation email could not be sent to this address because Supabase's default email service restricts delivery to authorized team members. Please try again after Custom SMTP is enabled by the site administrator.",
    };
  }

  if (
    code === "over_email_send_rate_limit" ||
    code === "over_request_rate_limit" ||
    status === 429 ||
    message.includes("rate limit") ||
    message.includes("too many requests") ||
    message.includes("for security purposes, you can only request")
  ) {
    return {
      code: "rate_limit",
      isDuplicate: false,
      message:
        "Too many signup or confirmation email requests right now (email rate limit reached). Please wait a few minutes and try again.",
    };
  }

  if (
    message.includes("error sending confirmation") ||
    message.includes("error sending email") ||
    message.includes("smtp") ||
    message.includes("mail server")
  ) {
    return {
      code: "smtp_delivery_failed",
      isDuplicate: false,
      message:
        "We could not deliver the confirmation email due to an email service (SMTP) configuration or delivery issue. Please try again later or contact the site administrator.",
    };
  }

  if (
    code === "email_address_invalid" ||
    code === "validation_failed" && message.includes("email") ||
    message.includes("invalid email") ||
    message.includes("unable to validate email")
  ) {
    return {
      code: "invalid_email",
      isDuplicate: false,
      message: "Please enter a valid, deliverable email address and try again.",
    };
  }

  if (
    code === "weak_password" ||
    message.includes("weak password") ||
    message.includes("password should") ||
    message.includes("password is known") ||
    message.includes("pwned")
  ) {
    return {
      code: "weak_password",
      isDuplicate: false,
      message:
        "This password does not meet security requirements. Choose a stronger, unique password with at least 8 characters.",
    };
  }

  if (isNetworkFailure(meta)) {
    return {
      code: "network_error",
      isDuplicate: false,
      message:
        "Unable to reach the authentication service. Please check your internet connection and try again.",
    };
  }

  if (
    status >= 500 ||
    message.includes("service unavailable") ||
    message.includes("temporarily unavailable") ||
    message.includes("timeout")
  ) {
    return {
      code: "service_unavailable",
      isDuplicate: false,
      message:
        "The authentication service is temporarily unavailable. Please wait a moment and try again.",
    };
  }

  return {
    code: "unknown_error",
    isDuplicate: false,
    message:
      "Unable to complete registration right now. Please wait a moment and try again, or contact support if this continues.",
  };
}

export function mapResendError(error) {
  const meta = extractErrorMeta(error);
  const { code, message, status } = meta;

  if (
    code === "over_email_send_rate_limit" ||
    code === "over_request_rate_limit" ||
    status === 429 ||
    message.includes("rate limit") ||
    message.includes("too many requests") ||
    message.includes("for security purposes, you can only request")
  ) {
    return {
      code: "rate_limit",
      message:
        "Email resend limit reached. Please wait a few minutes before requesting another confirmation link.",
    };
  }

  if (
    code === "email_address_not_authorized" ||
    message.includes("email address not authorized") ||
    message.includes("not authorized") && message.includes("email")
  ) {
    return {
      code: "email_not_authorized",
      message:
        "Cannot resend confirmation email to this address until Custom SMTP is configured by the site administrator.",
    };
  }

  if (
    message.includes("error sending confirmation") ||
    message.includes("error sending email") ||
    message.includes("smtp")
  ) {
    return {
      code: "smtp_delivery_failed",
      message:
        "Unable to send the confirmation email right now due to an email delivery (SMTP) error. Please try again later.",
    };
  }

  if (code === "email_address_invalid" || message.includes("invalid email")) {
    return {
      code: "invalid_email",
      message: "The email address could not be validated. Please try registering again with a valid email.",
    };
  }

  if (isNetworkFailure(meta)) {
    return {
      code: "network_error",
      message: "Network error while resending the email. Check your connection and try again.",
    };
  }

  if (status >= 500 || message.includes("service unavailable") || message.includes("timeout")) {
    return {
      code: "service_unavailable",
      message: "The email confirmation service is temporarily unavailable. Please try again shortly.",
    };
  }

  return {
    code: "unknown_error",
    message: "Unable to resend the confirmation email right now. Please try again in a few minutes.",
  };
}

/**
 * Classify OAuth callback query parameters safely without ever echoing raw
 * provider descriptions into URLs or UI alerts.
 */
export function mapOAuthCallbackError(rawError, rawErrorCode = "") {
  const err = String(rawError || "").toLowerCase();
  const code = String(rawErrorCode || "").toLowerCase();

  if (err === "access_denied" || code === "access_denied" || err.includes("cancel")) {
    return "oauth_cancelled";
  }
  if (
    code.includes("provider_disabled") ||
    err.includes("unsupported_provider") ||
    err.includes("provider_disabled")
  ) {
    return "oauth_provider_disabled";
  }
  if (
    code.includes("identity_already_exists") ||
    code.includes("email_exists") ||
    code.includes("user_already_exists") ||
    code.includes("manual_linking") ||
    err.includes("conflict")
  ) {
    return "oauth_conflict";
  }
  return "oauth_failed";
}

/**
 * Classify password-recovery email requests while strictly preventing account enumeration.
 * Unknown/user-not-found errors intentionally advance to the verification-code screen.
 */
export function mapRecoverySendError(error) {
  const meta = extractErrorMeta(error);
  const { code, message, status } = meta;

  if (
    code === "over_email_send_rate_limit" ||
    code === "over_request_rate_limit" ||
    status === 429 ||
    message.includes("rate limit") ||
    message.includes("too many requests") ||
    message.includes("for security purposes, you can only request")
  ) {
    return {
      shouldAdvanceToOtp: false,
      code: "rate_limit",
      message:
        "Too many recovery email requests right now. Please wait a few minutes before requesting another code.",
    };
  }

  if (
    code === "email_address_not_authorized" ||
    message.includes("email address not authorized") ||
    (message.includes("not authorized") && message.includes("email"))
  ) {
    return {
      shouldAdvanceToOtp: false,
      code: "email_not_authorized",
      message:
        "Recovery email could not be sent to this address because Supabase's default email service restricts delivery to authorized addresses. Please try again after Custom SMTP is enabled.",
    };
  }

  if (
    message.includes("error sending recovery") ||
    message.includes("error sending email") ||
    message.includes("smtp") ||
    message.includes("mail server")
  ) {
    return {
      shouldAdvanceToOtp: false,
      code: "smtp_delivery_failed",
      message:
        "We could not deliver the recovery email right now due to an email service (SMTP) issue. Please try again later.",
    };
  }

  if (isNetworkFailure(meta)) {
    return {
      shouldAdvanceToOtp: false,
      code: "network_error",
      message:
        "Unable to reach the authentication service. Please check your internet connection and try again.",
    };
  }

  if (status >= 500 || message.includes("service unavailable") || message.includes("timeout")) {
    return {
      shouldAdvanceToOtp: false,
      code: "service_unavailable",
      message: "The recovery service is temporarily unavailable. Please wait a moment and try again.",
    };
  }

  // Non-enumerating fallback: never indicate whether an email address is registered.
  return {
    shouldAdvanceToOtp: true,
    code: "ok_non_enumerating",
    message: null,
  };
}

/**
 * Classify OTP recovery verification errors without leaking raw Supabase errors
 * or confirming whether an email address exists.
 */
export function mapVerifyOtpError(error) {
  const meta = extractErrorMeta(error);
  const { code, message, status } = meta;

  if (
    code === "over_request_rate_limit" ||
    code === "over_email_send_rate_limit" ||
    status === 429 ||
    message.includes("rate limit") ||
    message.includes("too many requests")
  ) {
    return {
      code: "rate_limit",
      countsAsAttempt: false,
      message: "Too many verification attempts. Please wait a few minutes and try again.",
    };
  }

  if (isNetworkFailure(meta)) {
    return {
      code: "network_error",
      countsAsAttempt: false,
      message: "Network error while verifying the code. Check your connection and try again.",
    };
  }

  if (status >= 500 || message.includes("service unavailable") || message.includes("timeout")) {
    return {
      code: "service_unavailable",
      countsAsAttempt: false,
      message: "Verification service is temporarily unavailable. Please try again shortly.",
    };
  }

  if (code === "otp_expired" || message.includes("expired")) {
    return {
      code: "otp_expired",
      countsAsAttempt: true,
      message: "That verification code has expired. Please request a new code and try again.",
    };
  }

  return {
    code: "invalid_otp",
    countsAsAttempt: true,
    message: "Invalid or expired verification code. Please check the code from your email and try again.",
  };
}

/**
 * Classify Supabase updateUser({ password }) errors safely during password reset.
 */
export function mapPasswordUpdateError(error) {
  const meta = extractErrorMeta(error);
  const { code, message, status } = meta;

  if (
    code === "same_password" ||
    message.includes("same password") ||
    message.includes("should be different from the old password")
  ) {
    return {
      code: "same_password",
      sessionExpired: false,
      message: "Please choose a new password that is different from your current password.",
    };
  }

  if (
    code === "weak_password" ||
    message.includes("weak password") ||
    message.includes("password should") ||
    message.includes("pwned")
  ) {
    return {
      code: "weak_password",
      sessionExpired: false,
      message:
        "This password does not meet security requirements. Choose a stronger, unique password.",
    };
  }

  if (
    code === "reauthentication_needed" ||
    code === "session_not_found" ||
    code === "bad_jwt" ||
    status === 401 ||
    status === 403 ||
    message.includes("session missing") ||
    message.includes("invalid jwt") ||
    message.includes("not authenticated") ||
    message.includes("expired")
  ) {
    return {
      code: "session_expired",
      sessionExpired: true,
      message: "Your recovery session has expired. Please request a new verification code.",
    };
  }

  if (
    code === "over_request_rate_limit" ||
    status === 429 ||
    message.includes("rate limit") ||
    message.includes("too many requests")
  ) {
    return {
      code: "rate_limit",
      sessionExpired: false,
      message: "Too many password update requests. Please wait a moment and try again.",
    };
  }

  if (isNetworkFailure(meta)) {
    return {
      code: "network_error",
      sessionExpired: false,
      message: "Network error while updating your password. Check your connection and try again.",
    };
  }

  if (status >= 500 || message.includes("service unavailable") || message.includes("timeout")) {
    return {
      code: "service_unavailable",
      sessionExpired: false,
      message: "Authentication service is temporarily unavailable. Please try again shortly.",
    };
  }

  return {
    code: "unknown_error",
    sessionExpired: false,
    message: "Unable to update your password right now. Please request a new verification code and try again.",
  };
}
