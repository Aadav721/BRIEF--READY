"use client";

import { evaluatePasswordStrength } from "@/lib/authErrors";

/**
 * Compact visual password strength indicator with concise guidance.
 * Uses pure CSS segments matching BriefReady's auth theme.
 */
export default function PasswordStrengthMeter({ password, id }) {
  const result = evaluatePasswordStrength(password);
  if (!password) return null;

  const tone =
    result.score >= 4
      ? "strong"
      : result.score === 3
        ? "good"
        : result.score === 2
          ? "fair"
          : "weak";

  return (
    <div id={id} className="password-strength" aria-live="polite">
      <div className="password-strength__header">
        <span className="password-strength__label">Strength</span>
        <span className={`password-strength__value password-strength__value--${tone}`}>
          {result.label}
        </span>
      </div>
      <div className="password-strength__bars" aria-hidden="true">
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className={`password-strength__bar ${result.score >= step ? `is-filled is-${tone}` : ""}`}
          />
        ))}
      </div>
      {result.message && <p className="password-strength__hint">{result.message}</p>}
    </div>
  );
}
