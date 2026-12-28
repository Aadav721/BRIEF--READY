import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import {
  DEMO_SESSION_COOKIE_NAME,
  DEMO_SESSION_MAX_AGE_SECONDS,
  getDemoRedirectPath,
  getExpectedDemoUserId,
  isDemoLoginModeEnabled,
} from "@/lib/demoMode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX_ATTEMPTS = 20;
const ipBuckets = new Map();

function getClientIp(request) {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim() || "unknown";
  return request.headers.get("x-real-ip") || "unknown";
}

function checkRateLimit(ip) {
  const now = Date.now();
  const prev = ipBuckets.get(ip) || [];
  const fresh = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (fresh.length >= RATE_MAX_ATTEMPTS) {
    const retrySec = Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - fresh[0])) / 1000));
    ipBuckets.set(ip, fresh);
    return { allowed: false, retryAfterSeconds: retrySec };
  }
  fresh.push(now);
  ipBuckets.set(ip, fresh);
  // Bounded memory cleanup
  if (ipBuckets.size > 2000) {
    for (const [k, timestamps] of ipBuckets.entries()) {
      if (!timestamps.some((ts) => now - ts < RATE_WINDOW_MS)) {
        ipBuckets.delete(k);
      }
    }
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

function isSameOriginRequest(request) {
  const expectedHost = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    ""
  )
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (!expectedHost) return false;

  const origin = request.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }
  const referer = request.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }
  return true;
}

function noStoreJson(payload, status = 200, extraHeaders = {}) {
  return NextResponse.json(payload, {
    status,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      Pragma: "no-cache",
      ...extraHeaders,
    },
  });
}

function getDemoCredentials(role) {
  if (role === "client") {
    return {
      email: (process.env.DEMO_CLIENT_EMAIL || "").trim(),
      password: process.env.DEMO_CLIENT_PASSWORD || "",
    };
  }
  if (role === "freelancer") {
    return {
      email: (process.env.DEMO_FREELANCER_EMAIL || "").trim(),
      password: process.env.DEMO_FREELANCER_PASSWORD || "",
    };
  }
  return { email: "", password: "" };
}

export async function POST(request) {
  if (!isDemoLoginModeEnabled()) {
    return noStoreJson(
      { ok: false, error: "Public demo access is currently disabled." },
      403
    );
  }

  if (!isSameOriginRequest(request)) {
    return noStoreJson({ ok: false, error: "Cross-origin demo sign-in rejected." }, 403);
  }

  const rate = checkRateLimit(getClientIp(request));
  if (!rate.allowed) {
    return noStoreJson(
      { ok: false, error: "Too many demo sign-in requests. Please wait a moment and try again." },
      429,
      { "Retry-After": String(rate.retryAfterSeconds) }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return noStoreJson({ ok: false, error: "Invalid request payload." }, 400);
  }

  const role = body?.role;
  const expectedUid = getExpectedDemoUserId(role);
  if (!expectedUid) {
    return noStoreJson({ ok: false, error: "Choose either client or freelancer demo access." }, 400);
  }

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const supabaseKey = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "").trim();
  const { email, password } = getDemoCredentials(role);

  if (!supabaseUrl || !supabaseKey || !email || !password) {
    return noStoreJson(
      { ok: false, error: "Public demo authentication is temporarily unavailable." },
      503
    );
  }

  const pendingCookies = [];
  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          pendingCookies.push({ name, value, options });
        });
      },
    },
  });

  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data?.user || !data?.session) {
      return noStoreJson(
        { ok: false, error: "Unable to start a demo session right now. Please try again." },
        503
      );
    }

    // Strict identity guard: ensure the issued session matches the exact designated demo account.
    if (String(data.user.id).toLowerCase() !== expectedUid) {
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      return noStoreJson(
        { ok: false, error: "Demo account verification failed." },
        500
      );
    }

    const redirectPath = getDemoRedirectPath(role);
    const response = noStoreJson({
      ok: true,
      role,
      redirectPath,
      isDemo: true,
      expiresInSeconds: DEMO_SESSION_MAX_AGE_SECONDS,
    });

    const isSecure =
      request.headers.get("x-forwarded-proto") === "https" ||
      request.nextUrl.protocol === "https:";

    for (const { name, value, options } of pendingCookies) {
      response.cookies.set(name, value, {
        ...options,
        sameSite: options?.sameSite || "lax",
        secure: isSecure ? true : Boolean(options?.secure),
      });
    }

    response.cookies.set(DEMO_SESSION_COOKIE_NAME, role, {
      httpOnly: true,
      sameSite: "lax",
      secure: isSecure,
      path: "/",
      maxAge: DEMO_SESSION_MAX_AGE_SECONDS,
    });

    return response;
  } catch {
    return noStoreJson(
      { ok: false, error: "Unable to reach the authentication service. Please try again." },
      503
    );
  }
}

export async function DELETE(request) {
  const isSecure =
    request.headers.get("x-forwarded-proto") === "https" ||
    request.nextUrl.protocol === "https:";
  const response = noStoreJson({ ok: true });
  response.cookies.set(DEMO_SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecure,
    path: "/",
    maxAge: 0,
  });
  return response;
}
