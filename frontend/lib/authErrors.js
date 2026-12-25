/**
 * Safe, consistent authentication error classification for Client & Freelancer signup
 * and email confirmation resend flows.
 *
 * Security guarantee:
 * - Never returns raw Supabase/PostgreSQL error strings, stack traces, tokens, or secrets.
 * - Classifies errors strictly into safe, user-friendly guidance categories.
 */

export const MIN_PASSWORD_LENGTH = 8;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmailFormat(raw) {
  return typeof raw === "string" && EMAIL_RE.test(raw.trim());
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
