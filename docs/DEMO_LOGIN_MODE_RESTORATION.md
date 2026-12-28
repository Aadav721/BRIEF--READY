# BriefReady — Public Demo Login Mode Restoration Guide (Command `721`)

> **PERMANENT DEVELOPER DOCUMENT — DO NOT DELETE.**
> This document records the exact procedure to disable temporary Public Demo Login Mode and restore the full original BriefReady authentication system.

---

## Developer Restoration Command: `721`

When the project owner sends Antigravity the exact command:

**`721`**

Antigravity must interpret it as:

> **Disable temporary Public Demo Login Mode and restore the complete original BriefReady authentication system.**

### Important Security Note

- `721` is strictly an **Antigravity developer restoration command**.
- `721` is **NOT** a public website password, API key, secret token, or authentication bypass.
- **Never** create a public API endpoint or UI input accepting `721`.
- **Never** delete this document or the preserved original authentication components.

---

## Exact Restoration Procedure

When `721` is issued, execute every step below in order:

1. **Locate the centralized feature flag** in [demoMode.js](file:///c:/Users/user/Downloads/BRIEF%20READY/frontend/lib/demoMode.js):
   - Set `export const DEFAULT_DEMO_LOGIN_MODE = false;`.
2. **Disable the Vercel server environment flag**:
   - Set `DEMO_LOGIN_MODE=false` across `production` and `preview` in Vercel project `briefready` (`prj_MKXIq2PB26Os5bKPplwPuyn2rAMB`).
   - Optionally rotate or remove `DEMO_CLIENT_PASSWORD` and `DEMO_FREELANCER_PASSWORD` from Vercel if public demo access is permanently retired.
3. **Disable the backend demo flag** (if configured on Render):
   - Set `DEMO_LOGIN_MODE=false` in Render backend environment variables.
4. **Verify original login & auth routes are automatically restored**:
   - `/login` renders `StandardLoginView` (Client & Freelancer portal cards + links to `/login/client`, `/login/freelancer`, `/signup/client`, `/signup/freelancer`, Google Sign-In button, and separator).
   - `/login/client` renders `RoleLoginForm expectedRole="client"` (email/password login, forgot password, signup link, Google OAuth).
   - `/login/freelancer` renders `RoleLoginForm expectedRole="freelancer"` (email/password login, forgot password, signup link, Google OAuth).
   - `/signup`, `/signup/client`, `/signup/freelancer` restore full Client & Freelancer registration + email confirmation flows.
   - `/forgot-password` and `/auth/reset-password` restore full OTP password recovery.
   - `/auth/callback` restores Google OAuth PKCE & email confirmation callbacks.
   - `POST /api/demo-auth` fails closed with HTTP **`403`** (`DEMO_LOGIN_MODE` is `false`).
   - Protected routes, JWT verification, role-based authorization, and Supabase RLS remain active and unchanged.
5. **Update feature-flag tests** (if any test asserts the active flag default):
   - Confirm `frontend/tests/demo-mode.test.mjs` verifies both `DEMO_LOGIN_MODE=true` and `DEMO_LOGIN_MODE=false` behavior cleanly.
6. **Run verification checks**:
   - Backend: `backend\.venv\Scripts\python.exe -m pytest`
   - Frontend: `cd frontend; node --test tests/*.test.mjs`
   - Production build: `cd frontend; npm.cmd run build`
   - Whitespace check: `git diff --cached --check`
   - Secret scan: run secret scanner on staged changes before committing.
7. **Commit, push, and deploy** via the existing BriefReady infrastructure:
   - GitHub: `Aadav721/BRIEF--READY` (`main`)
   - Vercel: existing project `briefready` (`https://briefready-lime.vercel.app`)
   - Render: existing service (`https://briefready-api-bi2w.onrender.com`)
8. **Verify live restored authentication**:
   - Open `https://briefready-lime.vercel.app/login`, `/login/client`, `/login/freelancer`, `/signup`, `/forgot-password` and confirm the original login/signup/OAuth/reset forms appear.
   - Confirm `POST https://briefready-lime.vercel.app/api/demo-auth` returns HTTP `403`.
   - Confirm normal Client and Freelancer login works without regression.

---

## Preserved Architecture Inventory

None of the original authentication files are deleted during Demo Login Mode:

- `frontend/components/auth/StandardLoginView.js` — preserved original `/login` portal selection page with Google OAuth & registration links.
- `frontend/components/auth/RoleLoginForm.js` — preserved email/password login for Client & Freelancer.
- `frontend/components/auth/GoogleSignInButton.js` — preserved Google OAuth PKCE flow.
- `frontend/app/login/client/page.js` & `frontend/app/login/freelancer/page.js` — gated only by `isDemoLoginModeEnabled()`.
- `frontend/app/signup/page.js`, `frontend/app/signup/client/page.js`, `frontend/app/signup/freelancer/page.js` — preserved registration & email confirmation flows.
- `frontend/app/forgot-password/page.js`, `frontend/app/auth/reset-password/page.js`, `frontend/app/auth/callback/page.js` — preserved password recovery & PKCE callback flows.
- `frontend/components/providers/AuthProvider.js` — preserves full Supabase Auth session verification (`getUser()` + JWKS + `local` sign-out).
- `frontend/lib/supabase/proxy.js` — preserves full SSR cookie refresh and fail-closed route protection.
