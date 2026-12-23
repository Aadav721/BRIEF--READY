"use client";

import { useEffect } from "react";
import Link from "next/link";
import { LockIcon, XIcon, ArrowRightIcon } from "@/components/common/Icons";

export default function AuthInfoModal({ open, onClose }) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-icon">
            <LockIcon size={20} />
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <XIcon size={18} />
          </button>
        </div>

        <h2 id="auth-modal-title" className="modal-title">
          Sign In Is Scheduled for Phase 4
        </h2>
        <p className="modal-body">
          User accounts and Supabase Authentication are not implemented in Phase 2. No fake
          accounts or credentials are created. You can open the frontend workspace directly
          to explore the dashboard, request input, analysis preview, and brief editor.
        </p>

        <div className="modal-actions">
          <button type="button" className="btn btn--secondary" onClick={onClose}>
            Stay on Home
          </button>
          <Link href="/dashboard" className="btn btn--primary" onClick={onClose}>
            <span>Open Workspace</span>
            <ArrowRightIcon size={16} />
          </Link>
        </div>
      </div>
    </div>
  );
}
