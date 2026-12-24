# BriefReady — Production Release Checklist & Hardening Plan

**Date:** 2026-12-24 (IST / UTC+05:30)
**Release Verdict:** **`CONDITIONALLY READY`** *(Core platform, security hardening probes, all 5 Gemini AI features, and 4-leg Client↔Freelancer collaboration E2E verified `PASS`; 3 interactive live-account tests + owner-approved `[E2E TEST]` cleanup remain before full `PRODUCTION READY` sign-off.)*

---

## 1. Deployment Information

| Layer | Platform / Project | Identifier / URL | Deployed Commit | Status |
| --- | --- | --- | --- | :---: |
| **GitHub** | `Aadav721/BRIEF--READY` (`main`, public) | `https://github.com/Aadav721/BRIEF--READY` | `d5f438e` *(app code)* | **PASS** |
| **Frontend** | Vercel (`ALPHA` team, Hobby plan) | Primary: `https://briefready-lime.vercel.app`<br>Alias: `https://briefready-alpha-c693.vercel.app`<br>Latest deploy: `dpl_9xw2J6bFfMXVqZPbU4LwHcWrBD4m` | `d5f438e883e913e2b9008584e33b3b3c2ffe91ed` | **READY** |
| **Backend** | Render (`BRIEF-READY`, Free `$0/mo`, Singapore) | `https://briefready-api-bi2w.onrender.com`<br>Service: `srv-dcm6ndei0phs73akdqhg` | `7788d25` *(no backend diff since)* | **LIVE** |
| **Database / Auth / Storage / Realtime** | Supabase (`ap-south-1`, PG `17.12.0.012`) | `mtrryzpwamgavhxagxur` (`https://mtrryzpwamgavhxagxur.supabase.co`) | `6` additive migrations | **ACTIVE_HEALTHY** |
| **AI Engine** | Google Gemini | `AI_PROVIDER=gemini`, `GEMINI_MODEL=gemini-3.1-flash-lite` (server-side only) | Live on Render | **ACTIVE** |

> **Commit History (latest → baseline):**
> `d5f438e` (poster outline stroke & frosted scrolled header) · `a3025a1` (editorial Swiss-brutalist `/` & auth redesign) · `730c282` (UI copy/a11y polish + audit reports) · `7788d25` (FIX HIGH: PostgREST `merge-duplicates` `403` upsert bug) · `2755a25` (remove leftover local-dev copy) · `d5accae` (FIX: lazy SDK imports + flushed Render startup logs) · `d0ad2b5` (production deployment baseline).

---

## 2. Verified Production Features Checklist

### Infrastructure, Auth & UI
- [x] `GET /health` → `200 {"status":"ok","service":"briefready-api"}`
- [x] `verify_prod.py` live probe: **`40/40 PASS, 0 FAIL`**
- [x] `security_hardening_probe.py` live probe: **`43/43 PASS, 0 FAIL`**
  - `11/11` ID-bearing routes return `401` without JWT (`GET/PATCH/DELETE` projects, opportunities, selections, messages, attachments, milestones, timeline, certificates, freelancers)
  - `4/4` `alg=none` forged JWTs return `401` on `PATCH`/`DELETE`/`GET` ID routes
  - `2/2` path-traversal route IDs (`..%2F..%2F...`) return `404`
  - `8/8` private Storage bucket public & anon/traversal probes return `400` (`certificates`, `profile-photos`, `project-documents`, `project-attachments`)
  - `10/10` PostgREST anonymous table reads (`apikey` publishable key, no user JWT) return `401`
  - `4/4` Vercel `/auth/callback?next=...` open-redirect variants (`//evil`, `https://evil`, `/\evil`, `javascript:`) blocked (`307`)
  - `4/4` `sanitize_filename()` traversal checks strip `..`, `/`, `\`, and null bytes
- [x] Editorial Swiss-brutalist `/` & auth pages visually verified at `1280×800` & `390×844` (`0` overflow, `0` console errors, `0` `4xx`/`5xx`)
- [x] Dashboard/workspace routes untouched and cleanly dark-themed
- [x] Supabase Auth URL Configuration saved & confirmed (`https://briefready-lime.vercel.app` + `4` Redirect URLs; localhost removed)
- [x] Local test suites: `pytest` **`66 passed, 1 warning`** · `node --test` **`14/14 passed`** · `next build` **`45/45` routes** · secret scan **`0` leaks**

### Live End-to-End Business Workflows (`0` Console / WebSocket / `4xx`/`5xx` Errors)
- [x] Client role lock, persistence, logout & post-logout redirect (`307 -> /login?next=...`)
- [x] Freelancer session persistence, sidebar separation (`15` links, `0` brief-gen links), logout & redirect
- [x] Bidirectional RBAC: `5/5` Freelancer routes blocked for Client + `6/6` Client routes blocked for Freelancer (`0` form inputs)
- [x] **All `5/5` live Gemini AI workflows (`gemini-3.1-flash-lite`):** Requirement Analysis (`200`, verbatim excerpts), Cost Estimator (`201`, honest approximation notice), Project Assistant (`200`), Task Planner Suggestions (`200`, `5` tasks), Deliverable Checker (`201`, `Manual Approval Required`)
- [x] Full 4-leg collaboration lifecycle: profile publish (`200`, fixed in `7788d25`) → smart match `5%`→`80%` → bookmark (`201`) → recommendation `70%` → select/invite (`201`) → Realtime chat (`Realtime Live`) & read receipts (`200`/`201`) → private attachment upload (`201`) & 60s signed download from `mtrryzpwamgavhxagxur.supabase.co` (`200`) → notifications mark-read (`200`) → meeting propose/accept (`ACCEPTED`) → deliverable submit (`201`) → Client approve & complete (`COMPLETED`, `100%`) → review (`5/5`) → dispute (`SCOPE`, `OPEN`) → Project History (`1` completed, `1` review) → Health Monitor (`ON_TRACK 100/100`)

---

## 3. Security Findings & Hardening Status

| ID | Severity | Finding | Status |
| --- | :---: | --- | :---: |
| S-1 | **HIGH** | `PUT /api/v1/platform/freelancer/profile` (plus `selections` & `saved-projects`) failed `403` due to PostgREST `merge-duplicates` touching immutable columns | **FIXED (`7788d25`) & LIVE-VERIFIED** |
| S-2 | **PASS** | Storage keys are server-generated UUIDs (`{user_id}/{cert_id}.{ext}`, `{selection_id}/{att_id}.{ext}`); client filenames sanitized via `sanitize_filename()`; 60s signed URLs only | **VERIFIED (Code + Live)** |
| S-3 | **PASS** | Backend authorization reads `public.profiles.account_role` from PostgreSQL (never `user_metadata`), forwards caller JWT for RLS on every PostgREST/Storage call | **VERIFIED (Code + Tests)** |
| S-4 | **Medium** | Live **3rd-account** cross-user isolation tests (`Client A vs Client B`, `Freelancer A vs Freelancer B`, uninvited 3rd-party private file download, live cross-user ID tampering) | **NOT TESTED LIVE** *(previously `12/12` + `8/8` on PG 17 rollback locally; unit-tested)* |
| S-5 | **Low–Med** | Secondary git-branch alias `https://briefready-git-main-alpha-c693.vercel.app` rejected by Render CORS (`HTTP 400`) | **OPEN** (add only if sharing branch alias) |
| S-6 | **Low** | Supabase Auth `auth_leaked_password_protection` disabled (Security Advisor external WARN) | **OPEN** (enable in Supabase Auth Password Settings) |
| S-7 | **Info** | `36` unindexed FKs & `1` `multiple_permissive_policies` WARN on `project_freelancer_selections` | **OPEN** (non-blocking perf polish) |
| S-8 | **Tooling** | `supabase_mcp` `execute_sql` currently returns `MCP error -32600` permission denied (zero impact on app runtime) | **BLOCKED** (re-auth MCP or use SQL Editor) |

---

## 4. Remaining Untested Items (Phases 1–3)

These were **NOT fabricated as passed** and require owner participation (dedicated test email addresses / interactive browser login):

| Scenario | Status | Why Pending |
| --- | :---: | --- |
| Client A vs Client B project isolation (live prod) | **NOT TESTED** | Needs a 2nd dedicated Client test account |
| Freelancer A vs Freelancer B private profile/cert isolation (live prod) | **NOT TESTED** | Needs a 2nd dedicated Freelancer test account |
| Unauthorized project ID & private storage path manipulation by a 3rd authenticated account | **NOT TESTED** | Needs a 3rd dedicated account *(unauthenticated & `alg=none` JWT probes already `43/43 PASS`)* |
| Fresh Client signup + email confirmation callback | **NOT TESTED** | Avoided creating unsolicited accounts / sending SMTP emails |
| Fresh Freelancer signup + email confirmation callback | **NOT TESTED** | Avoided creating unsolicited accounts / sending SMTP emails |
| Forgot-password email flow + password reset completion | **NOT TESTED** | Explicitly skipped by owner earlier |
| Live fictional certificate PDF/PNG upload, status (`PENDING`/`UNVERIFIED`), expiry reminder, private download | **NOT TESTED** | Avoided uploading fake certificates to prod Storage *(all 22 unit/integrity/SSRF/expiry checks pass in `pytest`)* |
| Google OAuth login | **BLOCKED** | `google: false` in Supabase Auth; `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED` unset on Vercel |

---

## 5. Required Production Configuration Checklist

- [x] **Vercel:** `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_API_TIMEOUT_MS=60000`, `NEXT_PUBLIC_ANALYSIS_TIMEOUT_MS=75000`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` *(zero Gemini or service-role keys)*
- [x] **Render:** `APP_ENV=production`, `PYTHON_VERSION=3.13.4`, `CORS_ALLOWED_ORIGINS=https://briefready-lime.vercel.app,https://briefready-alpha-c693.vercel.app`, `CORS_ALLOW_CREDENTIALS=false`, `AI_PROVIDER=gemini`, `GEMINI_MODEL=gemini-3.1-flash-lite`, `GEMINI_API_KEY` *(secret)*, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_JWT_AUDIENCE=authenticated`, `SUPABASE_JWT_ALGORITHMS=ES256,RS256`
- [x] **Supabase Auth:** Site URL `https://briefready-lime.vercel.app` + 4 production Redirect URLs; `email: true`, `mailer_autoconfirm: false`, `anonymous_users: false`
- [ ] *(Recommended)* Enable **Leaked Password Protection** in Supabase Auth settings
- [ ] *(Optional)* Switch `Aadav721/BRIEF--READY` visibility from **public** to **private** on GitHub
- [ ] *(Optional)* Configure `SUPABASE_SERVICE_ROLE_KEY` on Render **only** if server-side certificate verification persistence is needed
- [ ] *(Optional)* Add `https://briefready-git-main-alpha-c693.vercel.app` to Render `CORS_ALLOWED_ORIGINS` if sharing branch alias
- [ ] *(Optional)* Configure Google Cloud OAuth credentials in Supabase + `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED=true` on Vercel if Google Sign-In is wanted

---

## 6. Known Product Limitations

- Automated OCR binary and live official issuer verification APIs are not connected — certificates stay `PENDING`/`UNVERIFIED` for manual review and are **never** auto-marked `VERIFIED`.
- No platform admin reviewer role exists yet for unilateral dispute resolution.
- No external calendar sync (Google Calendar/ICS) for meetings.
- Per-milestone freelancer status UI is API-ready but `/freelancer/projects` uses overall progress (`0–99%`) + deliverable submission.
- AI Deliverable Checker lives on `/client/milestones` rather than inline on `/client/projects` review cards.
- Render Free tier sleeps after inactivity (~50s+ cold start; mitigated by `60s`/`75s` timeouts on Vercel).

---

## 7. `[E2E TEST]` Production Data Cleanup Plan (DO NOT EXECUTE YET)

> [!CAUTION]
> **ZERO rows or files have been deleted.** Because `supabase_mcp` `execute_sql` returned `-32600` during hardening, live row UUIDs could not be queried automatically. Run **Step A (read-only)** in the Supabase SQL Editor (`mtrryzpwamgavhxagxur`) to inspect exact IDs, ownership, and dependencies, then confirm before executing any deletion.

### Known Test Entities Created During Audit
| Table / Bucket | Identifying Label | Approx. Count | Parent Dependency |
| --- | --- | :---: | --- |
| `storage.objects` (`project-attachments`) | `e2e-test-note.txt` (`179` B) | `1` file | `<selection_id>/<att_id>.txt` |
| `public.project_disputes` | `[E2E TEST] Sample scope clarification dispute...` (`SCOPE`, `OPEN`) | `1` | `selection_id`, `project_id` |
| `public.project_reviews` | `[E2E TEST] Clear communication...` (`5/5`) | `1` | `selection_id`, `project_id` |
| `public.deliverable_ai_reviews` | AI review for `[E2E TEST] Auth & Textbook Listings v1` | `1` | `project_id`, `submission_id` |
| `public.project_submissions` | `[E2E TEST] Auth & Textbook Listings v1` (`APPROVED`) | `1` | `selection_id`, `project_id` |
| `public.project_meetings` | `[E2E TEST] Kickoff Call` (`ACCEPTED`) | `1` | `selection_id`, `project_id` |
| `public.project_attachments` | `e2e-test-note.txt` | `1` | `selection_id`, `project_id` |
| `public.project_messages` | 2 `[E2E TEST]` messages (Client + Freelancer) | `2` | `selection_id`, `project_id` |
| `public.project_milestones` | `Milestone 1: Auth & Listings` | `1` | `project_id` |
| `public.project_cost_estimates` | Estimate for `[E2E TEST] Campus Book Swap App` | `1` | `project_id` |
| `public.freelancer_tasks` | `[E2E TEST] Review course-code schema` | `1` | `freelancer_user_id` |
| `public.freelancer_saved_projects` | Bookmark of `[E2E TEST] Campus Book Swap App` | `1` | `project_id`, `freelancer_user_id` |
| `public.project_activity_logs` | Events linked to `[E2E TEST]` project | `3+` | `project_id`, `selection_id` |
| `public.notifications` | Alerts linked to `[E2E TEST]` project | `6+` | `related_project_id` |
| `public.project_freelancer_selections` | Link for `[E2E TEST] Campus Book Swap App` | `1` | `project_id`, `client_user_id`, `freelancer_user_id` |
| `public.client_projects` | `[E2E TEST] Campus Book Swap App` (`COMPLETED`) | `1` | `client_user_id` |
| `public.freelancer_profiles` | `[E2E TEST] Full-Stack Web Developer` (`is_public=true`) | `1` | `user_id` (keep `auth.users`/`profiles` unless owner requests deletion!) |

### Step A — Read-Only Discovery Query (Run in Supabase SQL Editor)
```sql
SELECT 'client_projects' AS tbl, id, client_user_id AS owner_id, title AS label, status, created_at
  FROM public.client_projects WHERE title LIKE '[E2E TEST]%'
UNION ALL
SELECT 'freelancer_profiles', user_id, user_id, headline, is_public::text, created_at
  FROM public.freelancer_profiles WHERE headline LIKE '[E2E TEST]%'
UNION ALL
SELECT 'project_freelancer_selections', id, client_user_id, shared_project_title, workflow_status, created_at
  FROM public.project_freelancer_selections WHERE shared_project_title LIKE '[E2E TEST]%'
UNION ALL
SELECT 'project_submissions', id, freelancer_user_id, title, status, created_at
  FROM public.project_submissions WHERE title LIKE '[E2E TEST]%'
UNION ALL
SELECT 'project_meetings', id, proposed_by_user_id, title, status, created_at
  FROM public.project_meetings WHERE title LIKE '[E2E TEST]%'
UNION ALL
SELECT 'project_messages', id, sender_user_id, left(body, 60), sender_role, created_at
  FROM public.project_messages WHERE body LIKE '[E2E TEST]%'
UNION ALL
SELECT 'project_attachments', id, uploader_user_id, original_filename, storage_path, created_at
  FROM public.project_attachments WHERE original_filename = 'e2e-test-note.txt'
UNION ALL
SELECT 'project_reviews', id, reviewer_user_id, left(comment, 60), rating::text, created_at
  FROM public.project_reviews WHERE comment LIKE '[E2E TEST]%'
UNION ALL
SELECT 'project_disputes', id, opened_by_user_id, left(description, 60), status, created_at
  FROM public.project_disputes WHERE description LIKE '[E2E TEST]%'
UNION ALL
SELECT 'freelancer_tasks', id, freelancer_user_id, title, status, created_at
  FROM public.freelancer_tasks WHERE title LIKE '[E2E TEST]%'
UNION ALL
SELECT 'project_milestones', id, client_user_id, title, status, created_at
  FROM public.project_milestones WHERE title = 'Milestone 1: Auth & Listings'
ORDER BY tbl, created_at;
```

### Step B — Safe Deletion Order (Only AFTER Owner Approves Exact UUIDs)
1. **Storage file first:** Remove `project-attachments/<selection_id>/<att_id>.txt` via Supabase Storage Dashboard/API.
2. **Leaf tables (child → parent):** `dispute_messages` → `project_disputes` → `project_reviews` → `deliverable_ai_reviews` → `project_submissions` → `project_meetings` → `project_attachments` → `project_messages` → `notifications` (`related_project_id`) → `project_activity_logs` → `project_milestones` → `project_cost_estimates` → `freelancer_saved_projects` → `freelancer_tasks`.
3. **Selection & Project:** `project_freelancer_selections` → `client_projects`.
4. **Optional test profile reset:** Set `freelancer_profiles.is_public = false` (or delete the `[E2E TEST]` row). Do **NOT** delete `auth.users` or `public.profiles` rows unless separately requested.

---

## 8. Final Release Readiness Verdict

### Verdict: **`CONDITIONALLY READY`**

- **Why it is ready for controlled beta / owner-led launch:** Core platform, security hardening (`43/43 PASS`), live infrastructure (`40/40 PASS`), database RLS (`33/33` tables, `95` policies, `64` triggers), private Storage (`4/4` buckets), all `5/5` Gemini AI workflows, full 4-leg Client↔Freelancer collaboration round-trip, and responsive editorial `/` + auth UI (`d5f438e`) are verified **`PASS`** with zero known `CRITICAL` or `HIGH` defects.
- **Why it is NOT yet stamped `PRODUCTION READY`:** Complete the 3 unexecuted live tests (3rd-account cross-user isolation, fresh signup/email-confirmation/password-reset email flow, and live fictional certificate upload/expiry check), restore `supabase_mcp` SQL access or run Step A in SQL Editor to review exact `[E2E TEST]` IDs, and execute owner-approved cleanup.
