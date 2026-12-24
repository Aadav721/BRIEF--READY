# BriefReady — Client & Freelancer Role Responsibilities

**Project:** BriefReady (Local Development Only — Deployment Paused)
**Supabase Project:** `mtrryzpwamgavhxagxur` (`ap-south-1`, PostgreSQL `17.12`)
**Migration Applied:** `briefready_strict_role_workflow` ([20261223_strict_role_workflow.sql](file:///C:/Users/user/Downloads/BRIEF%20READY/docs/migrations/20261223_strict_role_workflow.sql)) + `briefready_fix_workflow_null_flag` ([20261223_fix_workflow_null_flag.sql](file:///C:/Users/user/Downloads/BRIEF%20READY/docs/migrations/20261223_fix_workflow_null_flag.sql))
**Local URLs:** Frontend `http://localhost:3000` · Backend `http://127.0.0.1:8000`

---

## 1. Strict Role Separation Matrix

BriefReady enforces role separation across **four independent layers** (never CSS-only hiding):

1. **Navigation UI** (`frontend/components/layout/WorkspaceShell.js`)
2. **Protected Page Guards** (`<RoleGuard requiredRole="..." />` + Next.js proxy auth redirects)
3. **Backend API Authorization** (FastAPI dependencies reading authoritative `public.profiles.account_role` from PostgreSQL — never `user_metadata`)
4. **Database RLS & Security-Definer Triggers** (PostgreSQL 17 column-scoped grants, RLS policies, and state-transition guard triggers)

| Capability | Client (Project Owner) | Freelancer (Project Executor) | Unset Role / Unauthenticated |
| --- | :---: | :---: | :---: |
| Create/analyze requests via BriefReady AI (`/create`, `POST /api/v1/analysis`) | Allowed | **Blocked** (Nav hidden, `RoleGuard`, `403`, DB RLS) | **Blocked** (`307` / `401` / `403`) |
| Inspect `CONFIRMED` / `UNCLEAR` / `MISSING` analysis (`/analysis`) | Allowed | **Blocked** (Nav hidden, `RoleGuard`) | **Blocked** (`307`) |
| Edit/export project briefs (`/brief`, `public.projects` & child tables) | Allowed | **Blocked** (Nav hidden, `RoleGuard`, DB RLS `INSERT`/`UPDATE`) | **Blocked** (`307` / DB RLS) |
| Create/manage client projects & private docs (`/client/projects`) | Allowed | **Blocked** (`403`, DB RLS) | **Blocked** (`401` / `403`) |
| Approve & publish project briefs (`POST .../approve-brief`) | Allowed | **Blocked** (`403`, DB RLS) | **Blocked** (`401` / `403`) |
| Browse freelancers & invite/shortlist (`/freelancers`) | Allowed | Read-only directory (no invite/project creation) | **Blocked** (`307` / `401`) |
| Manage freelancer profile & upload certificates (`/freelancer/profile`, `/freelancer/certificates`) | **Blocked** (`403`, `RoleGuard`) | Allowed | **Blocked** (`307` / `401`) |
| Browse sanitized open projects (`GET /api/v1/platform/opportunities`) | **Blocked** (`403`, DB RLS) | Allowed (private drafts, budgets & docs excluded) | **Blocked** (`401` / `403`) |
| View approved project briefs (`ApprovedBriefViewer`, read-only) | Own projects | Allowed **only when `brief_approved = true`** | **Blocked** (`401` / `403`) |
| Accept or decline invitations (`POST /selections/{id}/respond`) | **Blocked** (`403`, DB trigger) | Allowed (`ACCEPTED` / `DECLINED`) | **Blocked** (`401` / `403`) |
| Update active progress (`PATCH /selections/{id}/progress`) | **Blocked** (`403`, DB trigger) | Allowed (`WORK_IN_PROGRESS`, `0–99%` only) | **Blocked** (`401` / `403`) |
| Submit deliverables (`POST /selections/{id}/submissions`) | **Blocked** (`403`, DB RLS) | Allowed on `ACCEPTED` / `WORK_IN_PROGRESS` / `REVISION_REQUESTED` | **Blocked** (`401` / `403`) |
| Review submissions / request revision / approve completion (`PATCH /submissions/{id}/review`) | Allowed (feedback required for revisions) | **Blocked** (`403`, DB RLS, DB trigger) | **Blocked** (`401` / `403`) |
| Mark project `COMPLETED` | **Only after approving a submission** (DB trigger) | **NEVER** (blocked at schema `422`, API `403`, DB trigger `42501`) | **Blocked** |
| Project messages (`GET`/`POST /selections/{id}/messages`) | Assigned party only (`sender_role` locked to `'client'`) | Assigned party only (`sender_role` locked to `'freelancer'`) | **Blocked** (`401` / RLS hides all rows) |

---

## 2. Enforced Client–Freelancer Workflow State Machine

```text
Client creates project (DRAFT) & runs BriefReady AI
  → Client edits & approves brief (Approve & Publish Brief)
  → Project published to OPEN (approved_brief_snapshot exposed read-only)
  → Freelancer browses AVAILABLE PROJECTS & views APPROVED PROJECT BRIEF
  → Client shortlists/selects Freelancer (selection created: INVITED)
  → Freelancer responds:
       ├── DECLINED (terminal for freelancer)
       └── ACCEPTED (client project syncs to ASSIGNED)
             → WORK_IN_PROGRESS (freelancer updates progress 0–99%)
             → Freelancer submits deliverable (project_submissions INSERT)
             → SUBMITTED_FOR_REVIEW (DB trigger auto-transitions selection & project, 100%)
             → Client Review:
                  ├── REVISION_REQUESTED (feedback required → freelancer resubmits)
                  └── APPROVED → COMPLETED (DB trigger sets completed_at on selection & project)
```

---

## 3. Database Security & Additive Migration Summary

Migration: `docs/migrations/20261223_strict_role_workflow.sql` (applied as `briefready_strict_role_workflow`).

- **Tightened AI brief RLS:** Updated `INSERT` and `UPDATE` policies on `public.projects`, `public.project_briefs`, `public.requirements`, `public.deliverables`, and `public.clarification_questions` to require `public.profiles.account_role = 'client'`.
- **Extended `public.client_projects`:** Added `brief_approved`, `brief_approved_at`, `approved_brief_snapshot`, `progress_percent`, `completed_at`, and expanded `status` CHECK to include `WORK_IN_PROGRESS`, `SUBMITTED_FOR_REVIEW`, `REVISION_REQUESTED`, and `COMPLETED`. Added `private.guard_client_projects_workflow()` preventing completion without an `APPROVED` submission.
- **Extended `public.open_project_opportunities`:** Exposes `brief_approved` and `approved_brief_snapshot` **only** when `brief_approved = true` and `status IN ('OPEN', 'IN_SELECTION')`. Unapproved `brief_snapshot` drafts, `budget_note`, `reference_links`, and `project_documents` remain hidden.
- **Extended `public.project_freelancer_selections`:** Added `workflow_status`, `shared_approved_brief`, `freelancer_response_note`, `progress_percent`, `responded_at`, `completed_at`, column-scoped `INSERT`/`UPDATE` grants, `pfs_update_freelancer` policy, and `private.guard_selection_workflow()` + `private.sync_project_from_selection()` triggers.
- **Added `public.project_submissions`:** Immutable deliverable content once submitted, freelancer `INSERT`-only while active, client `UPDATE (status, client_feedback)` only, auto-syncing selection and project workflow states via `private.sync_selection_from_submission()`.
- **Added `public.project_messages`:** Immutable party-only messages verifying `sender_role = profiles.account_role` and party membership on the referenced `selection_id`.
- **Supabase Security Advisor:** `0` table, RLS, or function lints (1 pre-existing external Auth warning: `auth_leaked_password_protection` disabled).
- **Post-test DB state:** `auth_users: 2`, `client_projects: 0`, `selections: 0`, `submissions: 0`, `messages: 0`, `opportunities: 0` (zero leftover synthetic test rows).

---

## 4. Verification Summary (All 10 Required Scenarios)

| # | Scenario | Automated API / Schema Tests | Live PG 17 RLS Test (Rolled Back) | Frontend / Proxy Check |
| --- | --- | :---: | :---: | :---: |
| 1 | Client can create and generate a project brief | PASS (`test_analysis.py`, `test_gemini.py`, `test_strict_role_separation_...`) | N/A (API/AI layer) | PASS (`/create`, `/analysis`, `/brief` guarded for `client`) |
| 2 | Freelancer cannot create a project brief | PASS (`403` on `/api/v1/analysis` & `/client/projects`) | PASS (`INSERT public.projects` → `42501`) | PASS (Nav hidden + `<RoleGuard requiredRole="client">`) |
| 3 | Freelancer cannot access AI analysis routes | PASS (`403` for `freelancer` & `null` role) | PASS | PASS (`WorkspaceShell` & `api-and-brief.test.mjs`) |
| 4 | Freelancer can browse available projects | PASS (`200` Freelancer, `403` Client) | PASS (`open_project_opportunities` readable by freelancer) | PASS (`/freelancer/projects` + `/freelancer/dashboard`) |
| 5 | Freelancer can view approved briefs | PASS (private keys stripped on approval; `200` detail) | PASS (unapproved draft hidden; approved brief visible) | PASS (read-only `ApprovedBriefViewer`) |
| 6 | Freelancer can accept or decline invitations | PASS (`ACCEPTED` `200`, `COMPLETED` `422`, Client `403`) | PASS (`INVITED → ACCEPTED`, `INVITED → COMPLETED` blocked) | PASS (`/freelancer/projects` Accept/Decline UI) |
| 7 | Freelancer can submit deliverables | PASS (`201`, `http://` `422`, Client `403`) | PASS (`SUBMITTED` auto-sets `SUBMITTED_FOR_REVIEW`) | PASS (`/freelancer/projects` submission form) |
| 8 | Client can review submissions | PASS (blank revision feedback `400`, Freelancer `403`) | PASS (`REVISION_REQUESTED` syncs; freelancer self-approve blocked) | PASS (`/client/projects` review UI + feedback box) |
| 9 | Client can approve project completion | PASS (`APPROVED` `200`, freelancer progress `100` `422`) | PASS (`COMPLETED`, `progress=100`, `completed_at` set) | PASS (`Approve & Complete Project` button; no self-complete) |
| 10 | Unauthorized role access rejected by backend | PASS (16 endpoints `401` unauth; cross-role `403`; spoofed role impossible) | PASS (outsider reads `0` rows; role spoof blocked) | PASS (10/10 live API smoke checks `401`; 5/5 pages `307`) |

---

## 5. Build, Security & Runtime Checks

- **Backend `pytest`:** `58 passed, 1 upstream warning` (`opentelemetry._logs` deprecation), exit `0`.
- **Frontend `node --test tests/api-and-brief.test.mjs`:** `14/14 passed`, exit `0`.
- **Next.js Production Build (`npm.cmd run build`):** Compiled cleanly (`25` routes including `/freelancer/projects` + `ƒ Proxy (Middleware)`), exit `0`.
- **`git diff --check`:** Clean (exit `0`).
- **Secret Scanner (`scan_staged_secrets.py --target working`):** `PASS` (`88` blobs, `0` bad filenames, `0` unapproved hits, `2` SHA-256-pinned dummy fixtures, `0` live leaks).
- **Live Server Smoke Checks:** Backend `/health` `200`, all 10 tested protected endpoints `401`, Frontend `/` `200`, `/create`, `/analysis`, `/brief`, `/client/projects`, `/freelancer/projects` `307` redirect when unauthenticated.
- **Full Automated Live Verification Suite:**
  - **Live HTTP/JWT/CORS/JWKS/Proxy/Open-Redirect Check:** `28/28 PASSED` (including `48/48` bad-auth checks across 16 protected backend routes with missing, invalid, and forged `alg:none` JWTs; live Supabase JWKS `200` with `ES256`; 8/8 public pages `200` with zero secret leaks; 13/13 gated pages `307 → /login`; `/auth/callback?next=https://evil.example/phish` blocked).
  - **Live Gemini AI Test (`gemini-3.1-flash-lite`):** `PASS` (`CONFIRMED=4`, `UNCLEAR=2`, `MISSING=3`, `DELIVERABLES=2`, `QUESTIONS=3`, `EXCERPT_VALIDATION_PASSED=True`, `RETRY=False`, `STRICT_RECHECK=True`, `MISSING_ALL_NULL_EXCERPT=True`, `DEADLINE_LABEL=To Be Confirmed`).
  - **Expanded 12-Group PG 17 RLS & Workflow Matrix (rolled back):** `12/12 PASSED` — caught and immediately fixed a real PL/pgSQL `NULL` three-valued logic bug in `private.guard_client_projects_workflow()` (`coalesce(current_setting(...), '0') = '1'` applied via `briefready_fix_workflow_null_flag`, also hardened in `private.guard_selection_workflow()`).
  - **Automated Browser UI Check (`http://localhost:3000`):** `6/6 PASS`, `0` console errors, `0` failed network requests (`1280x800` desktop clean). Minor non-blocking stale footer copy spotted on `/` (`"Phase 2 frontend interface..."`).

### Honest Limitations / Remaining Manual Steps

- **Live two-account authenticated browser click-through** (signing in with real Client & Freelancer email accounts end-to-end in the browser) is ready for manual testing by the user — we never request passwords in chat or create fake accounts in production.
- **External Auth setting:** Supabase Security Advisor reports `auth_leaked_password_protection` is disabled (dashboard setting, unchanged per scope).
- **Deployment status:** Strictly **PAUSED / localhost only** (`SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_DB_URL` remain placeholders; no Git commits, pushes, or deploys performed).
