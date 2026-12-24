import { createBrowserClient } from "@supabase/ssr";

const PLACEHOLDER_MARKERS = ["your-project-ref", "your-supabase-"];

export function isSupabaseClientConfigured() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const key = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "").trim();
  if (!url.startsWith("https://") && !url.startsWith("http://")) return false;
  if (!key) return false;
  const combined = `${url} ${key}`.toLowerCase();
  return !PLACEHOLDER_MARKERS.some((marker) => combined.includes(marker));
}

export function createClient() {
  if (!isSupabaseClientConfigured()) {
    return null;
  }
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  );
}
