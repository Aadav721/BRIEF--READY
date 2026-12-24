# BriefReady — Phase 4.4 Targeted Fixes Report

> **Scope:** Strictly the three targeted review fixes, unused `AuthInfoModal.js` removal, SHA-256-pinned secret scanner update, and regression tests.
> **Untouched:** `.env`, `.env.local`, Supabase database/Auth settings, Phase 4.3 schema/migrations, Git history (nothing committed or pushed). Zero secrets printed.

---

## 1. Exact Changes Applied

### Fix 1 — Workspace User Isolation (Hydration Race & Blank Persistence)
- Created [workspaceIsolation.js](file:///c:/Users/user/Downloads/BRIEF%20READY/frontend/lib/workspaceIsolation.js) with pure testable helpers:
  - `isWorkspaceDraftEmpty(state)` — identifies empty default workspace state.
  - `reconcileHydratedDraft({ parsedDraft, activeOwner, ... })` — gives strict priority to any already-resolved auth owner (`activeOwner`): signed-out (`null`) discards stored drafts; concrete user ID (`string`) blocks any mismatched `draftOwnerUserId` (flagging `shouldClearStorage: true`) while preserving same-user or anonymous drafts; unresolved (`undefined`) holds provisionally until auth resolves.
  - `applyDraftOwner(prevState, userId, createInitialState)` — wipes foreign drafts on user switch and preserves matching owner drafts.
- Updated [WorkspaceProvider.js](file:///c:/Users/user/Downloads/BRIEF%20READY/frontend/components/providers/WorkspaceProvider.js):
  - Added `activeOwnerRef` (`undefined` → `null` or `userId`) updated immediately in `bindDraftOwner()` and `clearWorkspace()`, consulted during hydration via `reconcileHydratedDraft()`.
  - Updated persistence `useEffect` to remove `briefready_phase3_session_v1` instead of writing an empty blank blob when `isWorkspaceDraftEmpty(state)` is `true` (eliminates unnecessary empty persist right after `clearWorkspace()` / sign-out).
- Updated [AuthProvider.js](file:///c:/Users/user/Downloads/BRIEF%20READY/frontend/components/providers/AuthProvider.js):
  - Centralized state sync in `applyAuthenticatedUser(nextUser)` using `lastUserIdRef`, calling `clearWorkspace()` on sign-out, failed initial `getUser()`, and user-ID switches before binding the new user.

### Fix 2 — Session Expiry UX
- Updated [ProjectInputForm.js](file:///c:/Users/user/Downloads/BRIEF%20READY/frontend/components/project/ProjectInputForm.js):
  - Moved `const accessToken = await getAccessToken()` **before** `submitProjectRequest(...)` so unauthenticated/expired attempts never mutate workspace submission state or submit the analysis request.
  - Changed both missing-token and API `401` redirects to `/login?next=%2Fcreate&error=session_expired` (no longer reusing `auth_link_expired`).
- Updated [login/page.js](file:///c:/Users/user/Downloads/BRIEF%20READY/frontend/app/login/page.js):
  - Added `session_expired: "Your session has expired. Please sign in again to continue."` while preserving `auth_link_expired` and `auth_unconfigured` unchanged.

### Fix 3 — JWKS Availability (`503` vs `401`)
- Updated [auth.py](file:///c:/Users/user/Downloads/BRIEF%20READY/backend/app/core/auth.py):
  - Added `AuthUnavailableError` for failed/malformed/empty JWKS responses when no cached signing keys exist, mapped to **HTTP `503 Service Unavailable`** with generic safe detail `"Authentication service is temporarily unavailable."` (no internal error text, tokens, or secrets).
  - Enforced the 60s cooldown on empty-cache failures as well so upstream outages are not hammered.
  - Preserved safe cached-key verification whenever `_keys_by_kid` is populated and upstream refresh fails.
  - Preserved **HTTP `401 Unauthorized`** (`WWW-Authenticate: Bearer`) for invalid, expired, malformed, unknown-`kid`, or incorrectly signed JWTs.

### Additional Cleanup
- Confirmed zero references across `frontend/` and deleted unused `frontend/components/common/AuthInfoModal.js`.
- Updated `scan_staged_secrets.py` allowlist from fragile `(file, rule, line, sha256)` to SHA-256-pinned **`(file, rule, sha256)`** (keeps full regex strength, verifies exact dummy fixture hashes, fails on any single-character change or new match) and added `--target working`.

---

## 2. Regression Tests Added

- **Backend ([test_auth.py](file:///c:/Users/user/Downloads/BRIEF%20READY/backend/tests/test_auth.py)):**
  - `test_initial_jwks_outage_returns_503_and_recovers_after_cooldown` (checks `503`, no leaked exception text, 60s cooldown prevents hammering, `200` recovery after cooldown).
  - `test_cached_keys_keep_verifying_when_jwks_refresh_fails` (valid token stays `200` via cache during outage; invalid signature still returns `401`).
- **Frontend ([api-and-brief.test.mjs](file:///c:/Users/user/Downloads/BRIEF%20READY/frontend/tests/api-and-brief.test.mjs)):**
  - `reconcileHydratedDraft` blocks User A draft when User B resolved before hydration (`shouldClearStorage: true`).
  - `reconcileHydratedDraft` discards stored draft when signed out (`null`) and preserves same-user draft.
  - `applyDraftOwner` wipes draft on user switch and `isWorkspaceDraftEmpty` skips blank persist.
  - `ProjectInputForm` calls `getAccessToken()` before `submitProjectRequest()`, uses `session_expired` (never `auth_link_expired`), and `login/page.js` preserves both keys.

---

## 3. Verification Results

| Check | Result |
| --- | --- |
| Backend `pytest` | **PASS** — `37 passed, 1 upstream warning` in `3.43s` (`exit=0`) |
| Frontend `node --test tests/api-and-brief.test.mjs` | **PASS** — `13 / 13 passed` (`exit=0`) |
| `npm.cmd run build` (Next.js `16.5.3` Turbopack) | **PASS** — all `11` routes + `ƒ Proxy (Middleware)` compiled (`exit=0`) |
| `git diff --check` | **PASS** — `exit=0` (normal LF→CRLF notices only) |
| Secret scanner (`--target working`) | **PASS** — `exit=0` (`39` files, `0` bad filenames, `0` unapproved hits, `2` SHA-256-pinned dummy fixtures at `test_analysis.py:189` and `test_gemini.py:43`, `0` live `backend/.env` leaks) |

---

## 4. Remaining Limitations

1. **Live end-to-end Auth testing still pending:** Requires populating `frontend/.env.local` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`), `backend/.env` (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`), and Supabase Dashboard **Authentication** settings (Email confirmation, URL allowlist `http://localhost:3000/auth/callback` & `/auth/reset-password`, optional Google OAuth).
2. **React runtime mount testing:** Node's `node --test` tests the pure extracted `workspaceIsolation.js` helpers and static contract checks; browser-level hydration/logout/switch verification will be completed during live E2E testing.
3. **Unchanged minor notes:** `opentelemetry._logs` upstream pytest deprecation warning, `MODULE_TYPELESS_PACKAGE_JSON` warning in `node --test`, and `/auth/reset-password` expecting `/auth/callback` to exchange PKCE `?code=` first.
4. All Phase 4.4 changes remain **uncommitted** on top of checkpoint `38a60ec` pending review and live E2E verification.
