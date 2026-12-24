# BriefReady — Production Deployment Report

**Date:** 2026-12-24 (IST / UTC+05:30)
**Deployment Status:** **DEPLOYED & INFRASTRUCTURE VERIFIED** *(2 manual credential/URL steps pending before authenticated end-to-end tests)*

---

## 1. Deployed Infrastructure Summary

| Component | Platform | Exact Identifier / URL | Status |
| --- | --- | --- | :---: |
| **Source Repository** | GitHub | `https://github.com/Aadav721/BRIEF--READY` (`main`, commit `d0ad2b584622f48b3710ca8bd08cb556a64fc3c0`, public) | **LIVE** |
| **Frontend** | Vercel (`ALPHA` team, Hobby plan) | Primary: `https://briefready-lime.vercel.app`<br>Alias: `https://briefready-alpha-c693.vercel.app`<br>Project: `briefready` (`prj_MKXIq2PB26Os5bKPplwPuyn2rAMB`)<br>Deployment: `dpl_EbtTBuNvp3n3RTuz8jaEAkjmExpy` | **READY** |
| **Backend API** | Render (`BRIEF-READY` project, `Free` `$0/mo`, Singapore) | URL: `https://briefready-api-bi2w.onrender.com`<br>Service: `briefready-api` (`srv-dcm6ndei0phs73akdqhg`)<br>Project: `BRIEF-READY` (`prj-dcm6jpoae00c738uide0`)<br>CORS redeploy: `dep-dcm6pjijnfac73clqa50` | **LIVE** |
| **Database / Auth / Storage / Realtime** | Supabase (`ap-south-1`, PostgreSQL `17.12`) | Existing project `BriefReady` (`mtrryzpwamgavhxagxur`) — `https://mtrryzpwamgavhxagxur.supabase.co` | **HEALTHY** *(Auth prod URLs pending)* |
| **AI Engine** | Google Gemini (`gemini-3.1-flash-lite`) | Configured via `AI_PROVIDER=gemini`, `GEMINI_MODEL=gemini-3.1-flash-lite` *(server-side only)* | **PENDING `GEMINI_API_KEY` on Render** |

> [!NOTE]
> No unrelated GitHub repositories (`Aadav721/ALPHA-SOS`), Vercel projects (`alpha-sos`, `versace-print`), or Supabase projects (`Aadav721's Project`, `alpha-sos`) were touched. No database resets, user deletions, or duplicate migrations occurred.

---

## 2. Deployment Timestamps & Git Checkpoint

- **Checkpoint commit:** `2bc51c4` (`127 files changed, 23989 insertions(+), 375 deletions(-)`)
- **Merged `origin/main` commit pushed:** `d0ad2b584622f48b3710ca8bd08cb556a64fc3c0` (clean `--allow-unrelated-histories -X ours`, preserving GitHub initial commit `7542090` and local 8,408-byte `README.md`, zero force-push).
- **Render First Deploy (`dep-dcm6ndmi0phs73akdsag`):** Started ~`2026-12-24T00:48Z`, Python `3.13.4`, `pip install -r requirements.txt`, `GET /health` verified `200 OK`.
- **Vercel Production Build (`dpl_EbtTBuNvp3n3RTuz8jaEAkjmExpy`):** Created `1798073375404`, `READY` at `1798073400659` (~24s build), `aliasError: null`.
- **Render CORS Redeploy (`dep-dcm6pjijnfac73clqa50`):** Triggered ~`2026-12-24T00:52Z`, verified live via `OPTIONS` preflight checks (`40/40 PASS`).

### Excluded Local Files (NOT Committed to GitHub)
- `backend/.env`, `frontend/.env.local`, `.venv/`, `node_modules/`, `.next/`, `.vercel/`
- `PHASE_4_2_FINAL_REVIEW.zip`, `PHASE_4_2_SECURITY_REVIEW.zip`, `PHASE_4_2_SECURITY_REVIEW/`

---

## 3. Environment Configuration Status (Names Only — Zero Values Printed)

### Render (`briefready-api` — `srv-dcm6ndei0phs73akdqhg`)
- **Configured:** `APP_ENV=production`, `PYTHON_VERSION=3.13.4`, `CORS_ALLOWED_ORIGINS=https://briefready-lime.vercel.app,https://briefready-alpha-c693.vercel.app`, `CORS_ALLOW_CREDENTIALS=false`, `AI_PROVIDER=gemini`, `GEMINI_MODEL=gemini-3.1-flash-lite`, `SUPABASE_URL`, `SUPABASE_JWT_AUDIENCE=authenticated`, `SUPABASE_JWT_ALGORITHMS=ES256,RS256`.
- **Build / Start / Health:** `rootDir=backend`, `pip install -r requirements.txt`, `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, health check `/health`.
- **Manual Action Required (not set yet):**
  - `GEMINI_API_KEY` *(secret — enter directly from local `backend/.env` in Render Dashboard)*
  - `SUPABASE_PUBLISHABLE_KEY` *(public `sb_publishable_*` key — required by `SupabaseRestClient` for `/api/v1/platform/*`, `/api/v1/collab/*`, and `/api/v1/certificates/*`)*
- **Intentionally left unset:** `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL` *(local values are placeholders; all user/collab APIs enforce RLS via JWT forwarding).*

### Vercel (`briefready` — `prj_MKXIq2PB26Os5bKPplwPuyn2rAMB`)
- **Configured (`production` & `preview`):**
  - `NEXT_PUBLIC_API_BASE_URL` = `https://briefready-api-bi2w.onrender.com` (`plain`)
  - `NEXT_PUBLIC_API_TIMEOUT_MS` = `60000` (`plain` — handles Render Free-tier cold starts)
  - `NEXT_PUBLIC_ANALYSIS_TIMEOUT_MS` = `75000` (`plain` — handles Gemini analysis + cold start)
  - `NEXT_PUBLIC_SUPABASE_URL` = `https://mtrryzpwamgavhxagxur.supabase.co` (`plain`)
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`encrypted` — public RLS-enforced publishable key ONLY; zero Gemini or service-role keys in Vercel)
- **Protection:** `ssoProtection.deploymentType = "preview"` so production `*.vercel.app` URLs are publicly reachable while preview builds stay protected.

---

## 4. Automated Verification Results

### A. Pre-Deployment Checks (from `docs/BRIEFREADY_DEPLOYMENT_READINESS_REPORT.md` + final scans)
- Backend `pytest`: **PASS** (`63 passed, 1 warning`)
- Frontend `node --test`: **PASS** (`14/14 passed`)
- Next.js local `npm.cmd run build`: **PASS** (`45/45` routes)
- `git diff --check`: **PASS** (exit `0`)
- Secret scan (`--target staged`): **PASS** (`126` blobs, `0` bad filenames, `0` unapproved hits, `2` pinned dummy test fixtures, `0` live leaks)
- Secret scan (`--target head`): **PASS** (`185` blobs, `0` bad filenames, `0` unapproved hits, `2` pinned dummy test fixtures, `0` live leaks)

### B. Live Production Probe (`verify_prod.py` — **40/40 PASS, 0 FAIL**)
- **Backend health:** `GET /health` → `200 {"status":"ok","service":"briefready-api"}`
- **Backend auth enforcement (`401` without token):** `GET /api/v1/auth/me`, `POST /api/v1/analysis`, `GET /api/v1/collab/notifications`, `GET /api/v1/collab/ai/cost-estimates`, `GET /api/v1/collab/freelancer/portfolio`, `GET /api/v1/platform/me`, `GET /api/v1/platform/freelancers`, `GET /api/v1/certificates` → all **`401`**
- **Backend invalid JWT rejection:** malformed token & `alg: none` forged JWT → both **`401`**
- **CORS enforcement:**
  - `https://briefready-lime.vercel.app` → `200`, `ACAO='https://briefready-lime.vercel.app'`
  - `https://briefready-alpha-c693.vercel.app` → `200`, `ACAO='https://briefready-alpha-c693.vercel.app'`
  - `https://evil.example.com` → `400`, `ACAO=''` (blocked)
- **Supabase JWKS:** `GET /auth/v1/.well-known/jwks.json` → `200`, `has_keys=True`
- **Frontend public routes:** `/`, `/login`, `/login/client`, `/login/freelancer`, `/signup`, `/signup/client`, `/signup/freelancer`, `/forgot-password` → all **`200`**
- **Security headers:** `X-Powered-By` stripped (`None`), `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
- **Compiled JS bundle inspection (12 Next.js 16 immutable chunks):**
  - Render URL (`briefready-api-bi2w.onrender.com`) present: **PASS**
  - No `localhost:8000` / `127.0.0.1:8000`: **PASS**
  - No secret keys (`sb_secret_*` key value, `AIza*`, `sk-*`): **PASS** *(note: `2jyr4wqygs2-w.js` contains `@supabase/supabase-js`'s built-in warning check literal `startsWith("sb_secret_")`, verified zero live secret matches)*
- **Protected route gating (11 routes):** `/dashboard`, `/client/dashboard`, `/client/projects`, `/client/estimator`, `/freelancer/dashboard`, `/freelancer/projects`, `/freelancer/profile`, `/analysis`, `/brief`, `/create`, `/freelancers` → all **`307 Location=/login?next=...`**
- **Open-redirect protection:** `/auth/callback?next=//evil.example.com` → **`307 Location=https://briefready-lime.vercel.app/login?error=auth_link_expired`**

### C. Live Browser Visual & Console Check (`https://briefready-lime.vercel.app`)
- Visited `/`, `/login`, `/login/client`, `/login/freelancer`, `/signup/freelancer`, and `/dashboard` (redirected to `/login?next=%2Fdashboard`).
- **PASS:** HTTPS clean, dark navy theme rendered properly, **0** console errors, **0** uncaught exceptions, **0** CORS errors, **0** 404 assets, **0** `localhost`/`127.0.0.1` URLs in text or network requests.

---

## 5. Production Test Scenario Matrix (Honest Status)

| Area | Status | Notes |
| --- | :---: | --- |
| Public routes, HTTPS, HSTS, bundle hygiene, route gating | **PASS** | Verified live (`40/40` probe + browser check) |
| CORS allowlist & hostile-origin blocking | **PASS** | Verified live on Render |
| Unauthenticated `401`, forged/malformed JWT rejection, JWKS | **PASS** | Verified live on Render & Supabase |
| Open-redirect protection on `/auth/callback` | **PASS** | Verified live on Vercel |
| Signup / Email confirmation / Password reset (production URLs) | **PENDING** | Requires updating Supabase Auth Site URL & Redirect URLs (Action 2 below) |
| Authenticated Gemini AI (Briefs, Cost Estimator, Deliverable Checker, Assistant, Planner) | **PENDING** | Requires adding `GEMINI_API_KEY` on Render (Action 1 below) |
| Authenticated Client & Freelancer CRUD, Matching, Messages, Meetings, Reviews, Disputes, Storage uploads | **PENDING** | Requires adding `SUPABASE_PUBLISHABLE_KEY` on Render (Action 1 below) + test-account browser login |
| Two-user production RLS isolation test | **PENDING** | Previously verified `8/8` & `12/12` on PG 17 local rollback; repeat live after Actions 1 & 2 |

---

## 6. Required Manual Actions (Only 2 Quick Steps)

1. **Add 2 environment variables in Render** (`https://dashboard.render.com/web/srv-dcm6ndei0phs73akdqhg/env`) directly from your local `backend/.env`, then click **Save, rebuild, and deploy** *(never paste keys in chat)*:
   - `GEMINI_API_KEY`
   - `SUPABASE_PUBLISHABLE_KEY` *(public `sb_publishable_*` key)*
2. **Update Supabase Auth production URLs** on `mtrryzpwamgavhxagxur` (`https://supabase.com/dashboard/project/mtrryzpwamgavhxagxur/auth/url-configuration` — browser session expired and requires signing in again):
   - **Site URL:** `https://briefready-lime.vercel.app`
   - **Redirect URLs** *(keep existing `http://localhost:3000/...` entries if continuing local dev; no wildcards)*:
     - `https://briefready-lime.vercel.app/auth/callback`
     - `https://briefready-lime.vercel.app/auth/reset-password`
     - `https://briefready-alpha-c693.vercel.app/auth/callback`
     - `https://briefready-alpha-c693.vercel.app/auth/reset-password`

*(Optional: you can also sign into `supabase.com` in the side-panel browser and let me apply Action 2 automatically.)*

---

## 7. Security Findings & Known Non-Blocking Limitations

1. **GitHub repo visibility:** `Aadav721/BRIEF--READY` is currently **public** (`0` secrets committed). Switch to **Private** in GitHub Settings if you prefer private source code.
2. **Render Free-tier spin-down:** Free web services sleep after inactivity (~50s+ cold start). Mitigated by `NEXT_PUBLIC_API_TIMEOUT_MS=60000` and `NEXT_PUBLIC_ANALYSIS_TIMEOUT_MS=75000` on Vercel.
3. **Minor UI copy cleanup:** The landing page About section and Footer still display `"Local development build"` / `"Local development mode"` copy (cosmetic only; zero localhost URLs).
4. **Supabase Security Advisor:** `0` table, RLS, storage, or function lints; 1 external Auth dashboard toggle (`auth_leaked_password_protection` disabled).
5. **Pre-existing feature limitations:** No platform admin reviewer role for unilateral dispute closure, no external calendar sync, certificate issuer APIs pending (manual review active), `SUPABASE_SERVICE_ROLE_KEY` unset on Render (optional, only for server-side certificate verification persistence).
6. **Vercel `nodeVersion`:** Vercel defaulted to Node `26.x`; Next.js 16 built cleanly in 24s.
