# BriefReady — Pre-Deployment Readiness Report

**Date:** 2026-12-24
**Target Stack:** Next.js (`Vercel`) · FastAPI (`Render`) · PostgreSQL/Auth/Storage/Realtime (`Supabase: mtrryzpwamgavhxagxur`) · AI (`Google Gemini: gemini-3.1-flash-lite`)

---

## 1. Pre-Deployment Audit Summary

| Check | Status | Details |
| --- | :---: | --- |
| Backend `pytest` | **PASS** | `63 passed, 1 warning` (upstream `opentelemetry._logs` deprecation), exit `0` |
| Frontend `node --test` | **PASS** | `14/14 passed` (incl. `<RoleGuard>` coverage on all new Client & Freelancer routes), exit `0` |
| Next.js Production Build (`npm.cmd run build`) | **PASS** | `45/45` routes compiled cleanly + `ƒ Proxy (Middleware)` (no code changes since last build) |
| `git diff --check` | **PASS** | Clean, exit `0` (LF→CRLF notices only) |
| Secret Scanner (`scan_staged_secrets.py --target working`) | **PASS** | `125` blobs scanned, `0` bad filenames, `0` unapproved hits, `2` SHA-256-pinned dummy fixtures, `0` live leaks |
| Supabase Migrations (`mtrryzpwamgavhxagxur`) | **PASS** | All `6` additive migrations applied cleanly (zero duplicates): `briefready_initial_schema_v3`, `briefready_client_freelancer_platform`, `briefready_dual_login_opportunities`, `briefready_strict_role_workflow`, `briefready_fix_workflow_null_flag`, `briefready_complete_collaboration_platform` |
| Supabase Security Advisor | **PASS (1 external WARN)** | `0` table, RLS, storage, or function lints; 1 external Auth setting (`auth_leaked_password_protection` disabled) |
| Python Compatibility | **PASS** | Local `Python 3.13.15`; pinned `backend/requirements.txt` |
| `.gitignore` Safety | **PASS** | Excludes `.env`, `.env.*`, `.venv/`, `node_modules/`, `.next/`, `.vercel/`, `__pycache__/` |

### Untracked Local Bundles to Exclude from GitHub Commit
- `PHASE_4_2_FINAL_REVIEW.zip`
- `PHASE_4_2_SECURITY_REVIEW.zip`
- `PHASE_4_2_SECURITY_REVIEW/`

*(Will NOT be staged when creating the deployment checkpoint commit.)*

---

## 2. Production Environment Variables Required

### Render (FastAPI Backend — Root Directory: `backend`)
- Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- Build command: `pip install -r requirements.txt`
- Environment variables:
  - `APP_ENV=production`
  - `CORS_ALLOWED_ORIGINS=https://<your-vercel-domain>`
  - `CORS_ALLOW_CREDENTIALS=false`
  - `AI_PROVIDER=gemini`
  - `GEMINI_API_KEY` *(secret — configure securely in Render, never print/commit)*
  - `GEMINI_MODEL=gemini-3.1-flash-lite`
  - `SUPABASE_URL=https://mtrryzpwamgavhxagxur.supabase.co`
  - `SUPABASE_PUBLISHABLE_KEY` *(public `sb_publishable_*` key)*
  - `SUPABASE_JWT_AUDIENCE=authenticated`
  - `SUPABASE_JWT_ALGORITHMS=ES256,RS256`
  - `SUPABASE_SERVICE_ROLE_KEY` *(optional — only needed if persisting server-side certificate verification records)*

### Vercel (Next.js Frontend — Root Directory: `frontend`)
- Build command: `next build`
- Environment variables:
  - `NEXT_PUBLIC_API_BASE_URL=https://<your-render-service>.onrender.com`
  - `NEXT_PUBLIC_API_TIMEOUT_MS=15000`
  - `NEXT_PUBLIC_SUPABASE_URL=https://mtrryzpwamgavhxagxur.supabase.co`
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` *(publishable key ONLY — never service-role or Gemini keys)*

### Supabase (`mtrryzpwamgavhxagxur`) Auth Production URLs
- Site URL: `https://<your-vercel-domain>`
- Redirect URLs (keep localhost entries only if still developing locally):
  - `https://<your-vercel-domain>/auth/callback`
  - `https://<your-vercel-domain>/auth/reset-password`

---

## 3. Minor Items Noted Before Commit

1. `frontend/components/layout/WorkspaceShell.js:182` still reads `"Localhost only..."` in the sidebar footer hint.
2. `frontend/lib/api.js:729` mentions `"http://127.0.0.1:8000"` in the XHR upload network error message.
3. Optional: add `backend/runtime.txt` or `PYTHON_VERSION=3.13` on Render so Render selects Python 3.13.
4. Known non-critical limitations (documented in `BRIEFREADY_COMPLETE_PLATFORM_IMPLEMENTATION_REPORT.md`): no platform admin reviewer role for unilateral dispute closure, no external calendar sync, `auth_leaked_password_protection` disabled in Supabase Auth dashboard.

---

## 4. External Sign-Ins & Confirmations Blocking Deployment

| Service | Status | Action Needed |
| --- | :---: | --- |
| **GitHub** | Signed in as `Aadav721` | **No BriefReady repo exists** (only unrelated private repo `Aadav721/ALPHA-SOS`). Confirm creating a new private repo (e.g. `Aadav721/briefready`) or provide your existing repo URL. |
| **Render** | **`unauthorized`** | Sign in / authorize the Render integration in the Plugins Manager. |
| **Vercel** | **Needs sign-in** | Sign in via the `<plugin-card catalog-id="vercel-plugin">` card in chat. |
| **Supabase** | Connected (`mtrryzpwamgavhxagxur`) | Ready — will update Site URL & Redirect URLs once the Vercel domain is live. |
