"use client";

import BrandLogo from "@/components/common/BrandLogo";

/**
 * Unified futuristic BriefReady wordmark wrapper.
 * Retained under EditorialWordmark for backwards compatibility across auth pages.
 */
export default function EditorialWordmark({ href = "/", compact = false }) {
  return <BrandLogo href={href} compact={false} size={compact ? 26 : 32} />;
}
