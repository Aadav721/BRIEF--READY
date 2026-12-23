"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { copyTextToClipboard } from "@/lib/briefFormatter";
import { CheckIcon, CopyIcon } from "@/components/common/Icons";

export default function CopyButton({
  text,
  label = "Copy",
  copiedLabel = "Copied",
  variant = "secondary",
  size = "sm",
  onResult,
  className = "",
}) {
  const [state, setState] = useState("idle"); // "idle" | "copied" | "error"
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = useCallback(async () => {
    const result = await copyTextToClipboard(text);
    if (result.ok) {
      setState("copied");
      onResult?.({ ok: true, message: "Copied to clipboard." });
    } else {
      setState("error");
      onResult?.({ ok: false, message: result.error || "Could not copy text." });
    }

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setState("idle"), 2200);
  }, [text, onResult]);

  const variantClass = variant === "primary" ? "btn--primary" : "btn--secondary";
  const sizeClass = size === "sm" ? "btn--sm" : "";

  return (
    <button
      type="button"
      className={`btn ${variantClass} ${sizeClass} ${className}`.trim()}
      onClick={handleCopy}
      disabled={!text || !text.trim()}
    >
      {state === "copied" ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
      <span>{state === "copied" ? copiedLabel : state === "error" ? "Copy failed" : label}</span>
    </button>
  );
}
