# BriefReady — Phase 4.4 Authentication Architecture

> **Status:** Planning & architecture **only** — no source code modified, no packages installed, no `.env` files changed, no Auth settings altered, and no SQL executed.
> **Verified Git Baseline:** `38a60eccc32848eca65c623c6d160040253112d7` (`38a60ec`)
> **Supabase Project:** `BriefReady` (`mtrryzpwamgavhxagxur`, `ap-south-1`, PostgreSQL `17.12`, schema `briefready_initial_schema_v3` applied & live-verified)
> **Standards Referenced:** Official 2026 Supabase Docs — [SSR Client Creation (`@supabase/ssr` + Next.js `proxy`)](https://supabase.com/docs/guides/auth/server-side/creating-a-client), [JWTs](https://supabase.com/docs/guides/auth/jwts), [JWT Signing Keys](https://supabase.com/docs/guides/auth/signing-keys), [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls), [API Keys (`sb_publishable_*` / `sb_secret_*`)](https://supabase.com/docs/guides/getting-started/api-keys).

---

## 1. Existing Codebase Audit Summary

- **Frontend (`frontend/`):** Next.js `^16.0.0` + React `^19.0.0` using **JavaScript** (`.js`, `jsconfig.json`, `next.config.mjs`).
  - App Router routes: `/` (landing), `/dashboard`, `/create`, `/analysis`, `/brief` — all currently open without authentication.
  - `AuthInfoModal.js`, `PublicNavbar.js`, and `WorkspaceShell.js` hold placeholder `"Sign In (Phase 4)"` buttons.
  - `WorkspaceProvider.js` stores drafts strictly in `sessionStorage` (`briefready_phase3_session_v1`), **not** auth tokens.
  - `lib/api.js` reads `NEXT_PUBLIC_API_BASE_URL` and sends JSON requests to FastAPI (`GET /health`, `POST /api/v1/analysis`) — currently sends no `Authorization` header.
- **Backend (`backend/`):** Python `3.13` + FastAPI `0.142.2` + Pydantic `2.13.5`.
  - `GET /health` (public) and `POST /api/v1/analysis` (currently unauthenticated — must be protected in Phase 4.4 to guard Gemini quota).
  - `CORSMiddleware` already allows `Authorization` in `allow_headers=["Content-Type", "Authorization", "Accept"]` with `CORS_ALLOW_CREDENTIALS=False` (clean fit for Bearer JWTs).
  - `config.py` has `SUPABASE_*` vars and `is_supabase_configured`, which should be split (`F-21`) into auth / admin / db checks.
  - `db/supabase.py` is a Phase 1 stub (`PLANNED_ENTITIES` sync deferred to Phase 4.5).
- **Database (Phase 4.3 Live):** `7` RLS-enabled `public` tables, `23` `TO authenticated` policies using `(select auth.uid())`, `private.handle_new_user()` trigger on `auth.users` sanitizing `display_name` & `avatar_url`, strict `anon` denial, `F-32`/`F-33`/`F-34` provenance enforcement. **Zero schema or RLS changes are required for Phase 4.4.**

---

## 2. High-Level Architecture

```mermaid
sequenceDiagram
  actor User
  participant Browser as Next.js 16 (Client JS)
  participant Proxy as Next.js proxy.js + Server Routes
  participant SupaAuth as Supabase Auth (ap-south-1)
  participant API as FastAPI Backend
  participant DB as Supabase Postgres 17.12 (RLS)

  User->>Browser: Sign up / Login / Google OAuth
  Browser->>SupaAuth: @supabase/ssr (publishable key, PKCE)
  SupaAuth-->>Proxy: Auth code / token_hash via /auth/callback
  Proxy->>SupaAuth: exchangeCodeForSession() / verifyOtp()
  SupaAuth-->>Browser: Session cookies (sb-<ref>-auth-token*)
  User->>Proxy: Navigate to /dashboard, /create, /analysis, /brief
  Proxy->>SupaAuth: supabase.auth.getClaims() (signature validated)
  Proxy-->>Browser: Render page + Set-Cookie + Cache-Control headers
  Browser->>API: Authorization: Bearer <access_jwt>
  API->>API: Verify JWT via JWKS (ES256/RS256, iss, aud, exp, sub)
  API-->>Browser: Protected API response (e.g., Gemini analysis)
  API->>DB: (Phase 4.5) User-scoped JWT queries under RLS
```

### Responsibilities Split

| Layer | Owns | Must **Never** Do |
| --- | --- | --- |
| **Next.js Client Components** (`lib/supabase/client.js`) | Interactive forms (sign up, login, Google button, forgot/reset password, logout), clearing `sessionStorage` draft on sign-out / account switch, attaching `Authorization: Bearer <access_token>` in `lib/api.js` | Store JWTs in `localStorage`/`sessionStorage`; hold `service_role` / `sb_secret_*` keys; trust client state for authorization |
| **Next.js `proxy.js` & Server Helpers** (`lib/supabase/proxy.js`, `lib/supabase/server.js`) | Refresh expiring Auth cookies on every request via `supabase.auth.getClaims()`, forward `setAll(cookiesToSet, headers)` **including cache headers** (`Cache-Control`, `Expires`, `Pragma`), guard `/dashboard`, `/create`, `/analysis`, `/brief` | Trust `supabase.auth.getSession()` on the server; omit cache headers on refreshed responses (CDN session-leak risk) |
| **Next.js Auth Route Handlers** (`app/auth/callback/route.js`, `app/auth/confirm/route.js`) | Exchange PKCE `code` via `exchangeCodeForSession(code)` or email `token_hash` via `verifyOtp()`, sanitize `next` redirect (`F-20`) | Redirect to arbitrary external / protocol-relative URLs (`//evil.com`, `/\evil.com`) |
| **FastAPI Backend** (`backend/app/core/auth.py`) | Verify Bearer JWT locally via Supabase JWKS (`ES256`/`RS256`, `iss`, `aud="authenticated"`, `exp`, `sub`, reject `is_anonymous`), return `AuthenticatedUser(id: UUID, email: str | None)` | Decode unverified JWTs; mix `HS256` with JWKS; trust `user_metadata`; accept client-supplied `user_id` |
| **Supabase Auth & Postgres (existing Phase 4.3)** | Issue/rotate JWTs, send verification & recovery emails, broker Google OAuth, run `trg_auth_users_create_profile`, enforce RLS & provenance triggers | Weaken RLS, re-grant `anon`/`TRUNCATE`, or bypass `auth.uid()` |

---

## 3. Complete Design of All 10 Authentication Flows

1. **Email / Password Signup (`/signup`):**
   - Calls `supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${origin}/auth/callback?next=/dashboard`, data: { full_name } } })`.
   - Enforces client UX password rules (min `8` chars; server enforces Supabase Auth policy).
   - Triggers `private.handle_new_user()` in Postgres, creating a sanitized `public.profiles` row (malformed metadata never breaks signup).
   - With **Confirm email = ON**, shows `"Check your email to confirm your account"` (no session issued yet, no fake login). Avoid account-enumeration wording differences.

2. **Email / Password Login (`/login`):**
   - Calls `supabase.auth.signInWithPassword({ email, password })`.
   - Safe redirect to sanitized `next` query param (default `/dashboard`).
   - Shows generic user-safe errors (e.g., invalid credentials vs unconfirmed email guidance).
   - Preserves any *anonymous* `sessionStorage` draft only after checking ownership metadata (`draftOwnerUserId`).

3. **Continue with Google (OAuth 2.0 + PKCE):**
   - Calls `supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(safeNext)}` } })`.
   - Uses `@supabase/ssr` default PKCE flow (`code_verifier` stored in browser cookies).
   - Callback Route Handler `GET /auth/callback` calls `exchangeCodeForSession(code)` and redirects to sanitized `next`.
   - **Canonical origin rule:** Always use one consistent dev origin (`http://localhost:3000`, never mixing `127.0.0.1:3000` and `localhost:3000`), or the PKCE `code_verifier` cookie is dropped (`both auth code and code verifier should be non-empty`).

4. **Email Verification Callback (`/auth/callback` & optional `/auth/confirm`):**
   - Supports **both** PKCE `?code=...` (`exchangeCodeForSession`) and email template `?token_hash=...&type=email|signup|recovery` (`verifyOtp({ type, token_hash })`).
   - Validates `type` against an explicit allowlist (`["email", "signup", "recovery", "email_change"]`).
   - On invalid/expired link or missing verifier, redirects to `/login?error=auth_link_expired` with a clear retry message.

5. **Forgot Password (`/forgot-password`):**
   - Calls `supabase.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/callback?next=/auth/reset-password` })`.
   - Always displays a generic confirmation (`"If an account exists for that email, a reset link has been sent."`) to prevent email enumeration.

6. **Password Reset (`/auth/reset-password`):**
   - Arrives with a valid recovery session established by `/auth/callback` (`code` exchange or `verifyOtp` with `type=recovery`).
   - Server/client checks `getUser()` (authoritative check); if no valid session, renders `"Reset link expired or invalid"` with a button back to `/forgot-password`.
   - Calls `supabase.auth.updateUser({ password: newPassword })`, displays success feedback, optionally revokes other sessions via `signOut({ scope: "others" })`, and redirects to `/dashboard` (or `/login`).

7. **Logout (Action button in `WorkspaceShell`):**
   - Calls `supabase.auth.signOut()` (revokes refresh token & clears `@supabase/ssr` cookies).
   - Immediately clears `briefready_phase3_session_v1` in `sessionStorage` so another user sharing the same browser never sees the prior user's draft or analysis.
   - Resets React `WorkspaceProvider` state to empty and navigates to `/`.

8. **Session Refresh (`frontend/proxy.js` + `frontend/lib/supabase/proxy.js`):**
   - Uses **Next.js 16 `proxy.js`** convention (JavaScript matching the repo's `.js` setup — not legacy `middleware.js`).
   - Creates a fresh request-scoped `createServerClient` on every request (never a global singleton).
   - Calls `supabase.auth.getClaims()` immediately after client creation — **no code inserted between them** (official Supabase SSR guidance to prevent random logouts).
   - Applies **both** `cookiesToSet` **and** cache-prevention `headers` (`Cache-Control`, `Expires`, `Pragma`) onto the returned `NextResponse` so CDNs/Vercel never cache a user's refreshed cookie.
   - Matcher skips `_next/static`, `_next/image`, `favicon.ico`, and static image extensions.

9. **Protected Dashboard & Workspace Routes:**
   - **Public routes:** `/`, `/login`, `/signup`, `/forgot-password`, `/auth/callback`, `/auth/confirm`, `/auth/reset-password`.
   - **Protected routes:** `/dashboard`, `/create`, `/analysis`, `/brief`.
   - Unauthenticated access in `proxy.js` redirects to `/login?next=<encoded_pathname>`.
   - **Defense in depth:** Even though `proxy.js` redirects, Server Components / data loaders also verify via `getClaims()` / `getUser()`, and every backend API call verifies the Bearer JWT independently.

10. **Protected Backend API Requests (`FastAPI`):**
    - `GET /health` remains **public** (exact contract `{ "status": "ok", "service": "briefready-api" }` preserved).
    - `POST /api/v1/analysis` becomes **JWT-protected** (`Depends(get_current_user)`) to protect Gemini quota and prepare Phase 4.5 project persistence.
    - New `GET /api/v1/auth/me` (lightweight identity endpoint) returns `{ id, email, display_name }` derived strictly from the verified JWT — never from request body/query params.
    - `frontend/lib/api.js` reads the active session access token from the `@supabase/ssr` browser client (`supabase.auth.getSession()` **strictly on the client** only to extract `access_token` for the `Authorization` header — **never** for server authorization!), attaches `Authorization: Bearer <token>`, and handles `401` by triggering a single refresh retry or redirecting to `/login?next=...`.

---

## 4. JWT Verification Design (`backend/app/core/auth.py`)

### Key Rules (`F-19` Hardened)

| Check | Exact Design |
| --- | --- |
| Library | `PyJWT[crypto]` (`PyJWKClient`) pinned in `backend/requirements.txt` |
| JWKS Endpoint | `{SUPABASE_URL.rstrip('/')}/auth/v1/.well-known/jwks.json` (derived from env, never hardcoded; edge-cached 10m by Supabase + local TTL cache 600s) |
| Active Signing-Key Check | Verify **Supabase Dashboard → Project Settings → JWT Keys** before implementation. New late-2026 projects default to asymmetric **`ES256`**. Never hardcode legacy `HS256` secret or mix `HS256` into JWKS verification |
| Algorithm Allowlist | Strict `["ES256", "RS256"]` (header `alg` checked against allowlist before calling `jwt.decode`; `"none"` and `"HS256"` rejected) |
| Issuer (`iss`) | Exact match: `{SUPABASE_URL.rstrip('/')}/auth/v1` |
| Audience (`aud`) | Required exact match: `"authenticated"` (never `verify_aud: False`) |
| Required Claims | `require=["exp", "iss", "aud", "sub"]` (with small leeway, e.g. `10s`) |
| Subject (`sub`) | Validated as `uuid.UUID` (`ValueError` → `401`) |
| Anonymous Reject | Reject if `claims.get("is_anonymous") is True` (defense in depth because anonymous users carry `role = "authenticated"`) |
| Role Claim | Require `claims.get("role") == "authenticated"` |
| Unknown `kid` DoS Protection | Rate-limit forced JWKS refreshes (minimum 60-second cooldown between unknown-`kid` fetches) so forged headers cannot flood Supabase's JWKS endpoint |
| Safe Failure Mode | Missing/malformed/expired/invalid token → HTTP `401` with `WWW-Authenticate: Bearer` and generic message (`"Authentication required."` / `"Invalid or expired token."`); never log raw tokens |

---

## 5. Security Analysis & Honest Trade-Offs

- **No `localStorage` tokens:** `@supabase/ssr` uses cookies (`sb-mtrryzpwamgavhxagxur-auth-token*`), keeping SSR/Proxy and client synchronized.
  - *Honest cookie flag note:* Standard `@supabase/ssr` browser client cookies are `SameSite=Lax` and `Secure` (over HTTPS in prod), **not `HttpOnly`**, because `createBrowserClient` must read the token in JS to refresh and send `Authorization: Bearer` headers to FastAPI. That is **much safer than raw `localStorage`** for SSR workflows, but XSS defense (escaping, no `dangerouslySetInnerHTML`, strict CSP in Phase 5) remains essential. *(If `HttpOnly`-only cookies are ever required later, a Next.js same-origin BFF proxy route can hold cookies server-side.)*
- **Open-redirect protection (`F-20`):** Shared `sanitizeRedirectPath(rawNext, fallback = "/dashboard")` permits only single-slash relative paths (`startsWith("/") && !startsWith("//") && !includes("\\") && !/[\r\n]/.test(v)`).
- **Publishable vs secret keys:** Frontend uses **only** `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_*`). `SUPABASE_SERVICE_ROLE_KEY` / `sb_secret_*` and `SUPABASE_DB_URL` remain strictly backend-only.
- **No `user_metadata` authorization:** Neither FastAPI nor RLS reads `user_metadata` / `raw_user_meta_data` for permissions.
- **User deletion revocation lag:** Existing access JWTs remain valid until `exp` (default 1 hour) after user deletion — keep JWT expiry short (≤ 1h).
- **Cross-account `sessionStorage` leak:** Cleared unconditionally on logout and checked via `draftOwnerUserId` on login/hydration.
- **Cross-user isolation:** Enforced at **both** FastAPI (`Depends(get_current_user)`) and PostgreSQL RLS (`(select auth.uid()) = user_id` + composite ownership FKs verified in Phase 4.3B).
- **Existing Gemini quota & privacy:** Protecting `POST /api/v1/analysis` behind Auth stops unauthenticated quota drain; retain the Phase 3 note warning users about Free Tier data handling before analyzing sensitive client briefs.

---

## 6. Required Environment Variables (Placeholders Only)

### Frontend (`frontend/.env.example` & `frontend/.env.local`)

```env
# Existing
NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000
NEXT_PUBLIC_API_TIMEOUT_MS=5000
NEXT_PUBLIC_ANALYSIS_TIMEOUT_MS=55000

# Phase 4.4 — Supabase (PUBLISHABLE KEY ONLY — NEVER secret/service-role)
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
```

### Backend (`backend/.env.example` & `backend/.env`)

```env
# Existing (SUPABASE_SERVICE_ROLE_KEY and SUPABASE_DB_URL are SERVER-SIDE ONLY)
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
SUPABASE_DB_URL=postgresql://postgres:your-password@db.your-project-ref.supabase.co:5432/postgres

# Phase 4.4 — FastAPI JWT Verification Tuning (non-secret)
SUPABASE_JWT_AUDIENCE=authenticated
SUPABASE_JWT_ALGORITHMS=ES256,RS256
SUPABASE_JWKS_CACHE_TTL_SECONDS=600
```

*(Note: Google OAuth Client ID and Client Secret are configured **inside the Supabase Dashboard** — they do **not** go in `frontend/.env.local` or `backend/.env`.)*

---

## 7. Required Supabase Auth Dashboard Configuration (Before Live Testing)

1. **API Keys (`Settings → API Keys`):** Confirm publishable key (`sb_publishable_*`) exists (do not expose secret/service-role key to frontend).
2. **JWT Keys (`Settings → JWT Keys`):** Confirm active asymmetric signing key (`ES256` or `RS256`); inspect `/.well-known/jwks.json` contains public key (`kid` present).
3. **Providers (`Authentication → Providers`):**
   - **Email:** Enabled, **Confirm email = ON**, secure password min length `>= 8`.
   - **Anonymous sign-ins:** **OFF**.
   - **Google:** Enable and supply Google Cloud OAuth 2.0 Web Client ID & Secret (Google authorized redirect URI = `https://mtrryzpwamgavhxagxur.supabase.co/auth/v1/callback`).
4. **URL Configuration (`Authentication → URL Configuration`):**
   - **Site URL:** `http://localhost:3000` (update to Vercel prod URL in Phase 6).
   - **Redirect URLs (exact allowlist, no wildcards):**
     - `http://localhost:3000/auth/callback`
     - `http://localhost:3000/auth/reset-password`
5. **Email Templates (`Authentication → Email Templates`):** Confirm Confirm Signup & Reset Password templates redirect via PKCE `{{ .ConfirmationURL }}` (or `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email` / `type=recovery` if custom link desired).
6. **Rate Limits (`Authentication → Rate Limits`):** Verify default signup/login/email rate limits remain active.
