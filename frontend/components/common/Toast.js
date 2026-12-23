"use client";

import { CheckCircleIcon, AlertTriangleIcon, XIcon } from "@/components/common/Icons";

export default function Toast({ toast, onDismiss }) {
  if (!toast) return null;

  const isError = toast.type === "error";

  return (
    <div
      className={`toast ${isError ? "toast--error" : "toast--success"}`}
      role={isError ? "alert" : "status"}
      aria-live="polite"
    >
      {isError ? <AlertTriangleIcon size={16} /> : <CheckCircleIcon size={16} />}
      <span>{toast.message}</span>
      {onDismiss && (
        <button
          type="button"
          className="toast__close"
          onClick={onDismiss}
          aria-label="Dismiss notification"
        >
          <XIcon size={14} />
        </button>
      )}
    </div>
  );
}
