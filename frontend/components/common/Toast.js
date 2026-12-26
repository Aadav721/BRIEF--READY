"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CheckCircleIcon, AlertTriangleIcon, XIcon } from "@/components/common/Icons";

export default function Toast({ toast, onDismiss }) {
  const isError = toast?.type === "error";

  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          key={`${toast.type}-${toast.message}`}
          initial={{ opacity: 0, y: 20, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.95 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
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
        </motion.div>
      )}
    </AnimatePresence>
  );
}
