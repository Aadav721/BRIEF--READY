"use client";

import { useState } from "react";
import { EyeIcon, EyeOffIcon } from "@/components/common/Icons";

/**
 * Reusable accessible password input with an inline eye / eye-off visibility toggle.
 * Defaults strictly to masked ("password") mode.
 */
export default function PasswordInput({
  className = "text-input",
  disabled = false,
  ...inputProps
}) {
  const [visible, setVisible] = useState(false);

  const toggleLabel = visible ? "Hide password" : "Show password";

  return (
    <div className="password-field">
      <input
        {...inputProps}
        type={visible ? "text" : "password"}
        className={`${className} password-field__input`.trim()}
        disabled={disabled}
      />
      <button
        type="button"
        className="password-field__toggle"
        onClick={() => setVisible((prev) => !prev)}
        disabled={disabled}
        aria-label={toggleLabel}
        aria-pressed={visible}
        title={toggleLabel}
      >
        {visible ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
      </button>
    </div>
  );
}
