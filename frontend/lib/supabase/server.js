import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { isSupabaseClientConfigured } from "@/lib/supabase/client";

export async function createClient() {
  if (!isSupabaseClientConfigured()) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet, _headers) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Safe to ignore when called from a Server Component — proxy.js refreshes cookies.
          }
        },
      },
    }
  );
}
