# BriefReady — Phase 4.4 Live E2E Testing Report (In Progress — Paused for Account Authorization)

**Date:** 2026-12-23
**Project Directory:** `C:\Users\user\Downloads\BRIEF READY`
**Target Supabase Project:** `BriefReady` (`mtrryzpwamgavhxagxur`, `ap-south-1`, PostgreSQL `17.12.0.012`)

> No passwords, API keys, access tokens, refresh tokens, or other secrets are recorded in this report.
> Unexecuted tests are **never** marked PASS.

## Current Status Summary

**PAUSED — Awaiting explicit authorization and dedicated test email address(es) before creating accounts or sending emails.**

| # | Test Scenario | Status | Notes |
| --- | --- | --- | --- |
| 1 | Email signup (dedicated test account) | **PENDING** | Blocked awaiting authorization & test email address(es). |
| 2 | Email confirmation | **PENDING** | Requires real email delivery & manual link confirmation. |
| 3 | Login with valid credentials | **PENDING** | Requires confirmed test account. |
| 4 | Login with invalid credentials | **PENDING** | Deferred until test account email is authorized. |
| 5 | Logout and session invalidation | **PENDING** | Requires active session. |
| 6 | Forgot-password email flow | **PENDING** | Sends a real email; awaiting authorization. |
| 7 | Password-reset flow | **PENDING** | Requires recovery email link & manual confirmation. |
| 8 | Protected API authentication | **PARTIAL PASS** | Unauthenticated, wrong-scheme, empty-bearer, malformed-JWT, and forged `alg=none` requests all verified `HTTP 401`; authenticated valid-JWT check **PENDING** test account. |
| 9 | Authenticated analysis (fictional request) | **PENDING** | Requires authenticated JWT from Test 3. |
| 10 | Two-user workspace isolation | **PENDING** | Requires two dedicated test accounts (User A & User B). |
| 11 | User switching and draft cleanup | **PENDING** | Requires User A & User B sessions. |

---

## Completed Checks (Zero Accounts Created, Zero Emails Sent)

Temporary live servers were started cleanly (`uvicorn` on `127.0.0.1:8000` and `next start` on `127.0.0.1:3000`) and shut down afterward (`ports_after: {"8000": false, "3000": false}`).

### Backend Public & Unauthenticated Auth Checks (Test 8 — Partial)

| Request | HTTP Status | Observed Response | Result |
| --- | --- | --- | --- |
| `GET /health` | `200` | `{"status":"ok","service":"briefready-api"}` | **PASS** |
| `GET /api/v1/auth/me` (no header) | `401` | `WWW-Authenticate: Bearer`, `{"detail":"Authentication required."}` | **PASS** |
| `GET /api/v1/auth/me` (`Authorization: Basic ...`) | `401` | `WWW-Authenticate: Bearer`, `{"detail":"Authorization header must use Bearer scheme."}` | **PASS** |
| `GET /api/v1/auth/me` (`Authorization: Bearer `) | `401` | `WWW-Authenticate: Bearer`, `{"detail":"Malformed bearer token."}` | **PASS** |
| `GET /api/v1/auth/me` (malformed JWT) | `401` | `WWW-Authenticate: Bearer`, `{"detail":"Malformed token header."}` | **PASS** |
| `GET /api/v1/auth/me` (forged `alg=none` JWT) | `401` | `{"detail":"Unsupported token signing algorithm."}` | **PASS** |
| `POST /api/v1/analysis` (no token) | `401` | `{"detail":"Authentication required."}` | **PASS** |
| `POST /api/v1/analysis` (malformed JWT) | `401` | `{"detail":"Malformed token header."}` | **PASS** |

### Frontend Route Gating & Open-Redirect Probes

| Route | HTTP Status | `Location` Header | Result |
| --- | --- | --- | --- |
| `GET /` | `200` | — | **PASS** |
| `GET /login` | `200` | — | **PASS** |
| `GET /signup` | `200` | — | **PASS** |
| `GET /forgot-password` | `200` | — | **PASS** |
| `GET /auth/reset-password` | `200` | — | **PASS** |
| `GET /dashboard` (unauthenticated) | `307` | `/login?next=%2Fdashboard` | **PASS** |
| `GET /create` (unauthenticated) | `307` | `/login?next=%2Fcreate` | **PASS** |
| `GET /analysis` (unauthenticated) | `307` | `/login?next=%2Fanalysis` | **PASS** |
| `GET /brief` (unauthenticated) | `307` | `/login?next=%2Fbrief` | **PASS** |
| `GET /auth/callback?next=https://evil.example` | `307` | `http://localhost:3000/login?error=auth_link_expired` | **PASS** |
| `GET /auth/callback?code=invalid-test-code&next=//evil.example` | `307` | `http://localhost:3000/login?error=auth_link_expired` | **PASS** |

---

## Security Observations So Far
- No tokens, internal stack traces, or JWKS internals were leaked in any `401` response.
- Forged unsigned `alg=none` JWTs are rejected immediately at header validation (`401`).
- Protected workspace routes (`/dashboard`, `/create`, `/analysis`, `/brief`) are server-side gated by Next.js 16 `proxy.js` before HTML renders.
- `/auth/callback` rejects missing and invalid codes safely and does not honor external `next` URLs (`https://evil.example` or `//evil.example`).
- Both temporary local servers stopped cleanly; ports `8000` and `3000` are closed.

---

## Manual Authorization / Input Required to Continue
Before running Tests 1–7, the authenticated half of Test 8, and Tests 9–11:
1. Explicitly authorize creating **two dedicated test accounts** (Test User A and Test User B) in **`BriefReady`** (`mtrryzpwamgavhxagxur`) and sending Supabase confirmation + password-reset emails.
2. Confirm **which two real, accessible email addresses** to use (do **not** paste passwords into chat — passwords can be entered directly in the browser UI at `http://localhost:3000`).
3. Note Supabase free-tier built-in SMTP rate limits (~2 emails/hour across a project, and recipient restrictions may apply if custom SMTP is not configured). If sending 3 emails (User A signup + User A password reset + User B signup) hits the hourly limit, User B can either wait or be manually confirmed in Supabase Dashboard → Authentication → Users.
