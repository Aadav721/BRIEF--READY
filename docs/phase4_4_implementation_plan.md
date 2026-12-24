# BriefReady — Phase 4.4 Implementation & Test Plan

> **Status:** Plan **only** — no code written, no dependencies installed, no `.env` files edited, no Auth settings changed.
> **Companion Architecture Doc:** [phase4_4_authentication_architecture.md](phase4_4_authentication_architecture.md)
> **Starting Commit:** `38a60eccc32848eca65c623c6d160040253112d7` (`38a60ec`)

---

## 1. Planned File Changes (Minimal, Additive, Zero Rewrite)

### New Frontend Files (JavaScript, matching existing repo)
- `frontend/lib/supabase/client.js` — `createBrowserClient` singleton helper (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`).
- `frontend/lib/supabase/server.js` — request-scoped `createServerClient` using `await cookies()` from `next/headers` (safe `try/catch` in `setAll` for Server Components).
- `frontend/lib/supabase/proxy.js` — `updateSession(request)` calling `supabase.auth.getClaims()`, forwarding cookies **and** CDN cache-prevention `headers`, protecting `/dashboard`, `/create`, `/analysis`, `/brief`.
- `frontend/proxy.js` — Next.js 16 Proxy entrypoint exporting `proxy(request)` + static-asset `config.matcher`.
- `frontend/lib/authRedirect.js` — pure `sanitizeRedirectPath(rawNext, fallback = "/dashboard")` helper (`F-20`), unit-testable with `node --test`.
- `frontend/components/providers/AuthProvider.js` — client auth context exposing `{ user, loading, signOut }` via `onAuthStateChange`, syncing with `WorkspaceProvider` to clear `sessionStorage` draft on sign-out or user switch.
- `frontend/app/login/page.js` — Email/password login + `"Continue with Google"` + links to `/signup` & `/forgot-password`.
- `frontend/app/signup/page.js` — Email/password signup + optional full name + `"Continue with Google"` + email-confirmation state.
- `frontend/app/forgot-password/page.js` — Password-reset email request with non-enumerating confirmation message.
- `frontend/app/auth/callback/route.js` — PKCE `exchangeCodeForSession(code)` & `verifyOtp({ token_hash, type })` Route Handler with sanitized `next` redirect.
- `frontend/app/auth/reset-password/page.js` — Authenticated recovery form calling `supabase.auth.updateUser({ password })`.
- `frontend/components/auth/AuthCard.js` — reusable dark-navy SaaS auth card layout reusing existing `globals.css` design tokens.

### Modified Frontend Files
- `frontend/package.json` + `package-lock.json` — add pinned `@supabase/supabase-js` and `@supabase/ssr`.
- `frontend/.env.example` (and local `.env.local`, user-configured) — add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` placeholders.
- `frontend/app/layout.js` — wrap `<WorkspaceProvider>` with `<AuthProvider>`.
- `frontend/components/providers/WorkspaceProvider.js` — add `draftOwnerUserId` guard + `clearWorkspace()` helper invoked on logout / account switch.
- `frontend/components/layout/PublicNavbar.js` — replace `AuthInfoModal` trigger with real `<Link href="/login">` / `<Link href="/signup">` (or `"Open Dashboard"` + `"Sign Out"` when signed in).
- `frontend/components/layout/WorkspaceShell.js` — show signed-in user email/display name + working **Sign Out** button; remove stale `"Phase 3 AI engine & Phase 4 Supabase persistence are not connected yet"` sidebar copy.
- `frontend/lib/api.js` — accept optional `accessToken` (or read active browser session token automatically) to send `Authorization: Bearer <jwt>`, and handle `401` cleanly with clear auth error message (no raw tokens logged).

*(Note: keep `frontend/components/common/AuthInfoModal.js` removed or replaced cleanly once all imports are updated.)*

### New Backend Files
- `backend/app/core/auth.py` — `AuthenticatedUser` Pydantic model, JWKS verifier class (`PyJWKClient`, `["ES256","RS256"]`, `iss`, `aud="authenticated"`, `require=["exp","iss","aud","sub"]`, `is_anonymous` rejection, UUID `sub`, 60s unknown-`kid` refresh cooldown), and FastAPI `get_current_user` dependency.
- `backend/app/api/routes/auth.py` — `GET /api/v1/auth/me` returning verified `{ id, email, role }` (`Depends(get_current_user)`).
- `backend/tests/test_auth.py` — comprehensive offline cryptographic unit tests generating ephemeral **ES256** and **RS256** keypairs (zero network calls!) testing valid tokens, expired, wrong `aud`, wrong `iss`, `alg: "none"`, `HS256` confusion attack, missing `sub`, non-UUID `sub`, `is_anonymous: true`, unknown `kid` cooldown rate-limiting, missing header, and `GET /api/v1/auth/me` / `POST /api/v1/analysis` `401` enforcement.

### Modified Backend Files
- `backend/requirements.txt` — add pinned `PyJWT[crypto]` (exact compatible version checked at install time). *(Note: `supabase` / `psycopg` DB client deps are deferred to Phase 4.5 unless needed earlier for `GET /me` profile lookup.)*
- `backend/app/core/config.py` — split `is_supabase_configured` (`F-21`) into `is_supabase_auth_configured`, `is_supabase_admin_configured`, `is_supabase_db_configured`; add `supabase_jwt_audience`, `supabase_jwt_algorithms`, `supabase_jwks_cache_ttl_seconds`.
- `backend/app/api/routes/analysis.py` — add `current_user: AuthenticatedUser = Depends(get_current_user)` to `POST /api/v1/analysis` (logs `user_id` safely without tokens or raw prompt content).
- `backend/app/main.py` — register `auth.router`.
- `backend/tests/test_analysis.py` & `backend/tests/test_gemini.py` — override `get_current_user` dependency in test fixtures so all existing 28+ mocked AI tests remain green, plus add a `401` unauthenticated test case.
- `backend/.env.example` — add non-secret `SUPABASE_JWT_*` defaults (no real secrets).

---

## 2. Ordered Implementation Steps

1. **Pre-check & Dashboard Setup (Manual — User):**
   - Inspect `BriefReady` (`mtrryzpwamgavhxagxur`) **Settings → JWT Keys** (confirm `ES256` / `RS256` active; confirm `/.well-known/jwks.json` returns public key).
   - Enable Email/Password (**Confirm email = ON**), disable Anonymous sign-ins, configure exact **Site URL** & **Redirect URLs** (`http://localhost:3000/auth/callback`, `http://localhost:3000/auth/reset-password`).
   - *(Optional for initial email test, required for Google test)* Configure Google Cloud OAuth 2.0 Web Client ID & Secret inside Supabase **Authentication → Providers → Google**.
   - Populate local `backend/.env` (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, backend-only `SUPABASE_SERVICE_ROLE_KEY` / secret key if needed later) and `frontend/.env.local` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` **only**). Never paste keys into chat or commit them.

2. **Backend Auth Foundation:**
   - Install & pin `PyJWT[crypto]` in `backend/.venv` + `backend/requirements.txt`.
   - Split config properties (`F-21`) in `backend/app/core/config.py` + update `backend/.env.example`.
   - Implement `backend/app/core/auth.py` and `backend/app/api/routes/auth.py`.
   - Protect `POST /api/v1/analysis` (keep `GET /health` public!).
   - Write `backend/tests/test_auth.py` and update existing analysis test fixtures; run full `pytest`.

3. **Frontend Auth Foundation:**
   - Install & pin `@supabase/supabase-js` and `@supabase/ssr` via `npm.cmd install`.
   - Add `frontend/lib/supabase/{client,server,proxy}.js`, `frontend/proxy.js`, and `frontend/lib/authRedirect.js`.
   - Add unit tests for `sanitizeRedirectPath` in `frontend/tests/` and run `node --test`.

4. **Frontend Auth UI & Session Lifecycle:**
   - Build `AuthProvider.js`, `AuthCard.js`, `/login`, `/signup`, `/forgot-password`, `/auth/callback`, `/auth/reset-password`.
   - Wire `PublicNavbar.js`, `WorkspaceShell.js` (Sign Out), `WorkspaceProvider.js` (draft cleanup on logout/user switch), and `lib/api.js` (Bearer token attachment + `401` handling).
   - Run `npm.cmd run build` and verify zero build/SSR errors.

5. **End-to-End Live Verification & Git Checkpoint:**
   - Execute full Test Plan (Section 3 below) against live `BriefReady` (`mtrryzpwamgavhxagxur`).
   - Clean up disposable test accounts; run `get_advisors` (`security`, `performance`, `health`).
   - Run secret scanner (`scan_staged_secrets.py --target staged`) and create Phase 4.4 Git checkpoint commit.

---

## 3. Comprehensive Test Plan

### 3.1 Automated Backend Tests (`pytest`)
- `GET /health` remains `200 OK` without `Authorization` header.
- `POST /api/v1/analysis` and `GET /api/v1/auth/me` reject missing / malformed / non-`Bearer` headers with `401`.
- Valid ephemeral `ES256` and `RS256` JWTs succeed and resolve exact `AuthenticatedUser.id`.
- Expired token, wrong `iss`, wrong `aud`, missing `sub`, non-UUID `sub`, `role != "authenticated"`, `is_anonymous: true`, `alg: "none"`, and `HS256` key-confusion token all return `401`.
- Unknown `kid` triggers at most 1 JWKS refresh within the 60s cooldown window.
- All existing Phase 3 AI/validator/Gemini tests pass with `dependency_overrides`.

### 3.2 Automated Frontend Tests (`node --test`) + Production Build
- `sanitizeRedirectPath`: accepts `/dashboard`, `/brief?tab=edit`; rejects `https://evil.com`, `//evil.com`, `/\evil.com`, `javascript:alert(1)`, `/ok\r\nHeader:x`, empty/null.
- `lib/api.js` attaches `Authorization: Bearer <token>` when present and returns clean safe error on `401`.
- `npm.cmd run build` succeeds across all public, auth, and protected routes.

### 3.3 Live End-to-End Verification Against `BriefReady` (`mtrryzpwamgavhxagxur`)
*(Completes the two remaining items noted in Phase 4.3B: real `supabase_auth_admin` HTTP signup + real HTTP PostgREST round-trip!)*
1. **Email Signup + Confirmation:** Sign up User A → verify confirmation email arrives (or Auth dashboard shows unconfirmed) → click link → `/auth/callback` creates session → verify `public.profiles` row exists (created by `supabase_auth_admin` running `trg_auth_users_create_profile`!).
2. **Email Login & Protected Route Guard:** Unauthenticated visit to `/dashboard` redirects to `/login?next=%2Fdashboard`; login returns to `/dashboard`.
3. **Google OAuth PKCE:** Click `"Continue with Google"` on `http://localhost:3000/login` → completes consent → returns to `/auth/callback` → redirects to `/dashboard` with active session & sanitized `profiles.avatar_url`.
4. **Password Reset:** Submit `/forgot-password` → verify non-enumerating message → open reset link → set new password on `/auth/reset-password` → old password fails, new password succeeds.
5. **Session Refresh & CDN Headers:** Inspect response headers on refreshed `/dashboard` request (`Cache-Control` prevents caching; cookies refresh cleanly without logout).
6. **Live FastAPI Protected Request:** Confirm `POST /api/v1/analysis` returns `401` without JWT and `200 OK` with User A's live Supabase JWT (Gemini `gemini-3.1-flash-lite` works unchanged).
7. **Two-User HTTP PostgREST Isolation:** Using User A & User B real JWTs + publishable key over HTTP, verify User B cannot read/update/delete User A's rows, cannot forge `origin='ai'` (`F-32`), cannot forge `status='analyzed'` (`F-33b`), and `Prefer: return=representation` reflects auto-downgrade (`F-33a`).
8. **Logout Draft Isolation:** Enter a draft as User A → Sign Out → confirm `briefready_phase3_session_v1` is cleared from `sessionStorage` → Sign in as User B → confirm User A's draft is NOT visible.
9. **Cleanup:** Delete disposable smoke-test users from Supabase Auth (verifies cascade cleanup leaves `0` orphan rows).

---

## 4. Rollback & Scope Boundaries

- **Git rollback point:** `38a60eccc32848eca65c623c6d160040253112d7` (`38a60ec`).
- **Out of scope for Phase 4.4 (belongs to Phase 4.5 / 4.6 / 5):**
  - Full project CRUD endpoints (`/api/v1/projects`), atomic multi-table AI save transactions (`F-24`, `F-25`, `F-26`).
  - Replacing Dashboard empty state with persisted project list & auto-save (`F-27`, `F-28`).
  - Per-user API rate limiting, CSP headers, and production Vercel/Render deployment.
  - Database schema changes (`briefready_initial_schema_v3` remains unchanged).
