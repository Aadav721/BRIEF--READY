# BriefReady Client & Freelancer Sidebar Navigation Persistence Fix Report

- **Date:** 2026-12-28
- **Repository:** `https://github.com/Aadav721/BRIEF--READY` (`main`)
- **Upstream base commit preserved:** `f8d191fe2679a9c589902676ce277cea8b7d6151` (`feat(workspace): redesign authenticated pages with cinematic cosmic SaaS UI and 3D motion`)
- **Fix commit:** `f3da732a30eb9ccb9f67ca112a270f999422faf8` (`fix(navigation): persist sidebar scroll, stabilize auth refresh, add scoped loading/error boundaries`)
- **Production Frontend:** `https://briefready-lime.vercel.app`
- **Vercel Deployment:** `dpl_5d79R4gA8WgQUcW8hYa521kGQgYh` (`READY`, aliased to `briefready-lime.vercel.app` and `briefready-alpha-c693.vercel.app`)
- **Backend changes:** None required (Render backend untouched)
- **Database / Auth / RLS changes:** None

> **Note on attached screen recording:** The uploaded file `Screen_Recording_2026-12-28_093728.mp4` (`11,935,087` bytes) could not be decoded in this environment (the model omitted the unsupported video attachment and `cv2`, `imageio`, `av`, and `ffmpeg` are not installed). The navigation behavior was reproduced and verified directly against the live production Client session instead.

---

## 1. Root Causes Identified

1. **Per-page `WorkspaceShell` unmount reset sidebar scroll, collapse state, and health check**
   - `WorkspaceShell` is mounted per page (not in a shared layout). Clicking any lower Client or Freelancer sidebar link unmounted `<nav className="sidebar-nav">`, resetting `scrollTop` to `0` and visually snapping the left options bar back to the top default view (`New Request` / `Overview`).
   - Collapse state initialized to `false` before reading `localStorage`, causing a 1-frame reset on navigation.
   - `checkBackendHealth()` ran on every page mount, flashing `"Connecting"` in the sidebar status indicator during navigation.
2. **Auth refresh instability flashed permission/role-selection UI**
   - `AuthProvider.js` set `profileLoading = true` on background auth events (`TOKEN_REFRESHED`, `INITIAL_SESSION`, `USER_UPDATED`, same-user `SIGNED_IN`) and cleared `platformProfile` to `null` on transient errors.
   - That caused `WorkspaceShell` to briefly flash `Collaboration Portal -> Choose Role` (`/onboarding`) and `RoleGuard` to unmount active page content and flash `"Verifying account permissions…"`.
3. **Root `app/loading.js` replaced the entire viewport during segment loads**
   - Without segment-scoped `loading.js` / `error.js` boundaries, loading transitions temporarily replaced the sidebar along with main content.
4. **Breadcrumb redirect hops & missing guards**
   - `/freelancers` and `/client/profile` linked back to `/dashboard`, triggering an extra redirect hop.
   - `/client/profile` and `/freelancer/profile` lacked `<RoleGuard>`.
5. **Execution Plans `404` treated as an error banner**
   - On `/client/execution`, `GET /api/v1/execution/projects/<id>/plan` returns HTTP `404` when no execution plan has been generated yet, which previously displayed as an error instead of a clean empty state.
6. **Stuck loading states when access token was temporarily absent**
   - `client/dashboard`, `freelancer/dashboard`, `NotificationsCenter`, and `ProjectHistoryView` exited early on `!token` without clearing loading state.
7. **Encoding artifacts in remote `WorkspaceShell.js`**
   - While resolving the rebase conflict with `f8d191f`, four double-encoded UTF-8 sequences (`Telemetry Â· Live`, `Active Â· ${accountRole}`, `Signing outâ€¦`, `â† `) were cleaned back to `Telemetry · Live`, `Active · ${accountRole}`, `Signing out…`, and `←`.

---

## 2. Files Changed (`f3da732`, 23 files)

### Created (10)
- `frontend/lib/navigation.js` — `normalizeRoutePath`, `isRouteActive`, `getDashboardPathForRole`, `shouldShowProfileLoading`, `shouldClearProfileOnError`
- `frontend/components/providers/WorkspaceUIProvider.js` — root-mounted context persisting `collapsed` (reading `br_ws_collapsed` with fallback to legacy `br_sidebar_collapsed`, writing `br_ws_collapsed`), `sidebarScrollTop`, and single-run `apiState`; resets scroll only on sign-out or user switch
- `frontend/app/client/loading.js`, `frontend/app/client/error.js`
- `frontend/app/freelancer/loading.js`, `frontend/app/freelancer/error.js`
- `frontend/app/create/loading.js`, `frontend/app/analysis/loading.js`, `frontend/app/brief/loading.js`
- `frontend/tests/navigation-persistence.test.mjs` — 4 unit and contract tests covering path normalization, every Client & Freelancer route match, auth refresh stability helpers, and shell/guard/boundary wiring

### Modified (13)
- `frontend/app/layout.js` — wraps children with `<WorkspaceUIProvider>` inside `<AuthProvider>`
- `frontend/components/providers/AuthProvider.js` — tracks `loadedProfileUserIdRef` and `profileError`; avoids setting `profileLoading = true` on same-user background events; only clears `platformProfile` on `401`/`403`/`404`, `SIGNED_OUT`, or user switch
- `frontend/components/auth/RoleGuard.js` — renders skeleton only when `profileLoading && !platformProfile`; shows Retry card on `profileError` instead of `"Complete Role Setup First"`
- `frontend/components/layout/WorkspaceShell.js` — preserves full `f8d191f` cosmic SaaS UI (`CosmicEnvironment`, `CosmicPageTransition`, `lucide-react`, `ws-active-nav` indicator, topbar pill & notifications button) while consuming `useWorkspaceUI`, using `isRouteActive(pathname, href)`, restoring `.sidebar-nav` scroll synchronously via `useLayoutEffect` (and scrolling offscreen active links into view with `block: "nearest"`), rendering neutral sidebar skeletons while `isRoleResolving`, offering a Retry button on `profileError`, removing mojibake, and containing zero `router.push()` calls
- `frontend/app/globals.css` — `.sidebar-skeleton-group`, `.sidebar-skeleton-row`, shimmer animation with `prefers-reduced-motion` support
- `frontend/app/client/profile/page.js` — added `<RoleGuard requiredRole="client">` and direct `/client/dashboard` breadcrumb
- `frontend/app/freelancer/profile/page.js` — added `<RoleGuard requiredRole="freelancer">` and direct `/freelancer/dashboard` breadcrumb
- `frontend/app/freelancers/page.js` — role-aware dashboard breadcrumb via `getDashboardPathForRole`
- `frontend/app/client/execution/page.js` — treats `res.status === 404` cleanly as no-plan-yet empty state
- `frontend/app/client/dashboard/page.js`, `frontend/app/freelancer/dashboard/page.js`, `frontend/components/collaboration/NotificationsCenter.js`, `frontend/components/collaboration/ProjectHistoryView.js` — clear loading state when `getAccessToken()` returns `null`

### Rebase Integration Note
- Initial push of `af32445` was rejected because `origin/main` had advanced to `f8d191f`.
- Rebased cleanly onto `f8d191f` without force-pushing; 4 overlapping files auto-merged (`client/dashboard`, `client/execution`, `freelancer/dashboard`, `freelancers`), and the single conflict in `WorkspaceShell.js` was resolved keeping both `f8d191f`'s cosmic workspace redesign and all navigation persistence fixes.

---

## 3. Automated Verification Results

| Check | Result |
|---|---|
| Frontend unit & contract tests (`node --test tests/api-and-brief.test.mjs tests/signup-and-smtp.test.mjs tests/auth-enhancements.test.mjs tests/navigation-persistence.test.mjs`) | **32/32 PASS, 0 FAIL** |
| Next.js production build (`npm.cmd run build`, Next.js 16.5.3 Turbopack) | **55/55 routes compiled, exit 0** |
| Backend `pytest` (verified on pre-rebase commit `af32445`; zero `backend/` files changed in `e852ded..f3da732`) | **77/77 PASS, 0 FAIL** (`76` + `test_app_main_skips_heavy_optional_sdk_imports_at_startup` run from `backend/`) |
| `git diff --cached --check` | **Exit 0** |
| Secret scan (`scan_staged_secrets.py --target head` across 276 blobs) | **PASS** (`0` bad filenames, `0` unapproved hits, `2` pinned dummy test fixtures, `0` live leaks) |
| Production HTTP/API/CORS/Security smoke (`verify_prod.py`) | **40/40 PASS, 0 FAIL** |

---

## 4. Live Production Browser Verification (`https://briefready-lime.vercel.app`)

Verified read-only on deployment `dpl_5d79R4gA8WgQUcW8hYa521kGQgYh` (`f3da732`) using the active signed-in Client session (no data modified, no sign-out, no credentials or personal details printed).

### All 17 Client Sidebar Routes (Desktop `1280×800`)

| # | Sidebar Label | Route | `h1.page-title` | `[aria-current="page"]` | Scroll Offset Before → After | Result |
|---|---|---|---|---|---|---|
| 1 | New Request | `/create` | `Let's Understand Your Project.` | `1` (`New Request`) | — | PASS |
| 2 | Analysis | `/analysis` | `Requirement Analysis Workspace` | `1` (`Analysis`) | — | PASS |
| 3 | Project Brief | `/brief` | `Project Brief Editor` | `1` (`Project Brief`) | — | PASS |
| 4 | Overview | `/client/dashboard` | `Client Dashboard` | `1` (`Overview`) | — | PASS |
| 5 | My Projects | `/client/projects` | `Client Projects` | `1` (`My Projects`) | — | PASS |
| 6 | Execution Plans | `/client/execution` | `Execution Plans & Intelligence` | `1` (`Execution Plans`) | — | PASS |
| 7 | Cost Estimator | `/client/estimator` | `AI Cost Estimator` | `1` (`Cost Estimator`) | — | PASS |
| 8 | AI Matches & Compare | `/client/recommendations` | `AI Freelancer Recommendations` | `1` (`AI Matches & Compare`) | — | PASS |
| 9 | Find Freelancers | `/freelancers` | `Discover Freelancers` | `1` (`Find Freelancers`) | — | PASS |
| 10 | Milestones & Reviews | `/client/milestones` | `Milestones, Reviews & Timeline` | `1` (`Milestones & Reviews`) | — | PASS |
| 11 | Messages & Files | `/client/messages` | `Messages & Shared Files` | `1` (`Messages & Files`) | — | PASS |
| 12 | Meetings | `/client/meetings` | `Meeting Scheduler` | `1` (`Meetings`) | — | PASS |
| 13 | Notifications | `/client/notifications` | `Notifications` | `1` (`Notifications`) | `369.5px → 369.5px` | PASS |
| 14 | Reviews | `/client/reviews` | `Reviews & Feedback` | `1` (`Reviews`) | `369.5px → 369.5px` | PASS |
| 15 | Disputes | `/client/disputes` | `Disputes & Resolution` | `1` (`Disputes`) | `369.5px → 369.5px` | PASS |
| 16 | Project History | `/client/history` | `Project History` | `1` (`Project History`) | `369.5px → 369.5px` | PASS |
| 17 | Profile | `/client/profile` | `Client Profile` | `1` (`Profile`) | `369.5px → 369.5px` | PASS |

### Behavioral Checks

- **Initial hard reload (`/client/dashboard`):** PASS — showed neutral sidebar skeletons at `0ms` hydration with zero `"Choose Role"` or `"Verifying account permissions…"` flash; settled to `Client Dashboard`.
- **Sidebar scroll persistence:** PASS — `.sidebar-nav` remained locked at `369.5px` across all five lower links (`Notifications`, `Reviews`, `Disputes`, `Project History`, `Profile`) with each active item visible inside the nav viewport.
- **Reload persistence (`/client/reviews` & `/client/notifications`):** PASS — HTTP `200`, route and `aria-current="page"` preserved, neutral skeletons shown during hydration, active lower link auto-scrolled into view.
- **Collapse persistence:** PASS — collapsed sidebar (`76px` vs `268px`) persisted across navigation (`/client/estimator`, `/client/notifications`) and full reload; expanding restored `268px`.
- **Browser Back / Forward:** PASS — `/client/dashboard → Notifications → Reviews → Back → Back → Forward` kept URL, `h1.page-title`, and single `[aria-current="page"]` synchronized at all 6 steps.
- **Breadcrumbs:** PASS — `/freelancers` and `/client/profile` link directly to `/client/dashboard`.
- **Execution Plans empty state:** PASS — displays clean empty state (`Orchestrate 0 execution tasks` / `No execution tasks generated or created yet.`) with no error banner and no HTTP `404` or `>=400` responses logged.
- **Mobile viewport (`360×800`):** PASS — drawer opened, clicking `Notifications` navigated to `/client/notifications`, drawer auto-closed, `body`/`main` widths stayed `344.8px <= 360px` (no horizontal overflow).
- **Encoding check:** PASS — sidebar footer renders `Telemetry · Live`, `Active · client`, and `← Back to Landing`.
- **Console & network errors:** PASS — zero console errors and zero HTTP `>=400` responses observed across all tested flows.

---

## 5. Freelancer Verification Status & Remaining Items

- **Freelancer portal (code & automated tests):** PASS — shares the exact same `WorkspaceShell`, `WorkspaceUIProvider`, `AuthProvider`, `RoleGuard`, `freelancer/loading.js`, `freelancer/error.js`, `freelancer/profile/page.js` guard/breadcrumb fix, and `freelancer/dashboard/page.js` loading fix; all 16 Freelancer sidebar routes pass `isRouteActive` contract tests.
- **Freelancer portal (live authenticated browser session):** Not executed in this run to avoid signing out the active Client browser session. Run a quick read-only click-through when signed in as a Freelancer if desired.
- **Optional non-blocking visual observation (from `f8d191f`, outside this fix):** On initial dashboard load before stats resolve, the 4 KPI stat cards show shimmering skeleton rectangles inline alongside their subtext labels (`Saved under your RLS account`, etc.).
- **Pre-existing external owner items (unchanged):** Brevo SMTP password key configuration & live email test, Round 3 SQL migration in Supabase SQL Editor, and optional `SUPABASE_SERVICE_ROLE_KEY` / Leaked Password Protection.
