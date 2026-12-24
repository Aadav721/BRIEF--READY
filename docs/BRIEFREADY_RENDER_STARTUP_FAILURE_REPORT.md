# BriefReady — Render Startup Failure Investigation & Fix Report

**Date:** 2026-12-24 (IST / UTC+05:30)
**Service:** `briefready-api` (`srv-dcm6ndei0phs73akdqhg`) — `https://briefready-api-bi2w.onrender.com`
**Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
**Fix Commit:** `d5accaef6dca6cbae5cb749d87cd674ddbc31877` (`d5accae`) on `Aadav721/BRIEF--READY` (`main`)
**Live Verified Deploy:** `dep-dcm7fk3l550s73ebqalg` — **`Deploy succeeded | Live`** (`56.7s`)

---

## 1. Investigation Summary & Exact Evidence

### Render Deploy History Inspected
| Deploy ID | Commit | Trigger | Status | Duration | Startup Notes |
| --- | --- | --- | --- | --- | --- |
| `dep-dcm6ndmi0phs73akdsag` | `d0ad2b5` | First Deploy | Succeeded | `1m 10s` | `ai=not configured, database=unconfigured` |
| `dep-dcm6pjijnfac73clqa50` | `d0ad2b5` | CORS env update | Succeeded | `1m 10s` | **25s silent import** (`06:23:09` → `06:23:34`), bound `0.0.0.0:10000` |
| `dep-dcm71hg8v5cc739rs930` | `d0ad2b5` | Added `GEMINI_API_KEY` + `SUPABASE_PUBLISHABLE_KEY` | **Failed (`Timed Out`)** | `18m 26s` | `[zqg9v]` emitted **zero lines** after `Running 'uvicorn ...'` (`06:40:04` → `06:54:54`) until `Port scan timeout reached` |
| **`dep-dcm7fk3l550s73ebqalg`** | **`d5accae`** | **Auto-Deploy (this fix)** | **Live** | **`56.7s`** | **`11s` to `0.0.0.0:10000`**, flushed stage logs, `ai=gemini configured`, `database=configured_not_connected`, `supabase_auth=True` |

### Code & Import Profiling Findings (Phase 1)
1. **No blocking network calls or startup migrations exist:** Every `.py` file under `backend/app/` was audited. `httpx.Client` (JWKS), `httpx.AsyncClient` (Supabase PostgREST/Storage), `genai.Client`, and `AsyncOpenAI` are only invoked inside request handlers — never during module import or `lifespan()`.
2. **Confirmed startup bottleneck in source code:** Heavy optional SDKs were imported eagerly at module load time before Uvicorn could start or bind `$PORT`:
   - `app/services/ai/factory.py` imported **`openai`** (`2.71–3.38s` desktop, `51.0 MB` RSS — **44% of total import time**) unconditionally even though `AI_PROVIDER=gemini`.
   - `app/services/ai/factory.py` and `app/services/ai/platform_ai.py` imported **`google.genai`** (`1.13–1.82s` desktop, `54.3 MB` RSS) eagerly.
   - `app/services/certificates/verifier.py` imported **`pypdf`** and **`Pillow`** (`0.34–0.41s` desktop, `30.7 MB` RSS) eagerly.
   - `app/main.py` called `get_ai_provider()` inside `lifespan()` solely to print a startup log line, and emitted **zero** flushed startup stage diagnostics.
3. **Configuration check with real `backend/.env`:** Loading the real `GEMINI_API_KEY` and `SUPABASE_PUBLISHABLE_KEY` into `os.environ` with `APP_ENV=production` locally succeeded with no hang (`6.67s`, `96.5 MB` RSS), ruling out a deterministic crash or ReDoS in `Settings`.

---

## 2. Root Cause Assessment

- **Verified codebase root cause:** Unnecessary eager top-level imports of heavy SDKs (`openai`, `google.genai`, `pypdf`, `Pillow`) caused `import app.main` to take **6.06–10.11s (`96.5 MB` RSS)** on desktop and **25s of complete silence** on Render Free (`0.1 CPU`, `512 MB RAM`) before Uvicorn printed `Started server process` or bound port `10000`. Absence of flushed startup stage logs also left zero diagnostic visibility when `[zqg9v]` stalled.
- **Honest note on `dep-dcm71hg8v5cc739rs930` (`[zqg9v]`):** Because instance `[zqg9v]` produced zero stdout/stderr bytes for `14m 50s` (not even a Python traceback or Uvicorn header), and we do not have shell access into that terminated container, the exact timeout was either an extreme/stalled module-import hang under `0.1 CPU` or a transient Render Free-tier container stall coinciding with that deploy. The code-side eager imports and missing flushed startup diagnostics have been eliminated; the new deploy with both production credentials (`GEMINI_API_KEY` + `SUPABASE_PUBLISHABLE_KEY`) now boots cleanly in `11s`.

---

## 3. Files Changed & Fix Implemented

| File | Change |
| --- | --- |
| `backend/app/services/ai/factory.py` | Removed eager top-level imports of `GeminiAnalysisProvider` and `OpenAIAnalysisProvider`; lazy-import only the active configured provider on demand. |
| `backend/app/services/ai/platform_ai.py` | Deferred `google.genai` and helper imports into `_run_structured_gemini()` so they load only on the first live AI call. |
| `backend/app/services/certificates/verifier.py` | Deferred `pypdf.PdfReader` into `_inspect_pdf()` and `PIL.Image` / `ExifTags` into `_inspect_image()`. |
| `backend/app/main.py` | Added `_emit_startup_stage()` emitting flushed (`flush=True` to `stderr`), secret-free stage diagnostics (`load_settings`, `configure_app`, `app_ready`, `lifespan_enter`, `lifespan_ready`, `config_error`). Stopped `lifespan()` from calling `get_ai_provider()` eagerly, reading config status directly from `Settings`. Preserved fail-fast config validation, CORS rules, JWT auth, RLS, and lightweight `GET /health`. |
| `backend/tests/test_health.py` | Added regression tests asserting `app.main` does not eagerly import `openai`, `google.genai`, `pypdf`, or `PIL`, and verifying startup diagnostics never leak credential values. |

*No database schema, RLS policy, Supabase setting, Vercel project, or unrelated file was modified.*

---

## 4. Before vs. After Benchmark & Test Results

### Local Benchmarks (Windows Python `3.13.15`, `APP_ENV=production` with real `backend/.env` in memory)
| Metric | Before Fix | After Fix | Delta |
| --- | :---: | :---: | :---: |
| `import app.main` time | `6.673s` *(up to `10.113s` cold)* | **`2.348s`** | **-65% (2.8x–4.3x faster)** |
| Process RSS after import | `96.5 MB` | **`57.9 MB`** | **-40% (-38.6 MB)** |
| Eager optional SDKs imported | `openai`, `google.genai`, `pypdf`, `PIL` | **`[]` (none)** | **100% deferred** |
| Local Uvicorn bind (`0.0.0.0:10000/health`) | ~10s+ silent | **`3.43s`** with stage logs | Verified |

### Phase 4 Verification Checks
1. **Backend `pytest`:** **PASS** — `65 passed, 1 warning` (upstream `opentelemetry._logs` deprecation), including both new regression tests.
2. **`app.main` import test:** **PASS** — `import_sec=2.348`, `rss_mb=57.9`, `eager_loaded=[]`.
3. **Local Uvicorn startup test (`--host 0.0.0.0 --port 10000`):** **PASS** — `ready_in=3.43s`.
4. **Health endpoint test:** **PASS** — `GET /health` → `200 {"status":"ok","service":"briefready-api"}`.
5. **Authentication endpoint test:** **PASS** — no token → `401`, invalid Bearer JWT → `401`, valid CORS preflight → `200`.
6. **Gemini configuration test (no secret values printed):** **PASS** — `ai_configured=True`, `ai_provider=gemini`, `ai_model=gemini-3.1-flash-lite`.
7. **Supabase configuration test (no secret values printed):** **PASS** — `sb_configured=True`, `sb_auth=True`, `database=configured_not_connected`.
8. **`git diff --check`:** **PASS** (exit `0`).
9. **Secret scanner (`--target working` & `--target staged`):** **PASS** (`5` blobs, `0` bad filenames, `0` unapproved hits, `0` live leaks).

---

## 5. Production Deployment & Live Verification

- **GitHub Commit Pushed:** `d5accaef6dca6cbae5cb749d87cd674ddbc31877` (`d5accae`) → `https://github.com/Aadav721/BRIEF--READY` (`main`).
- **Render Auto-Deploy:** `dep-dcm7fk3l550s73ebqalg` — **`Deploy succeeded | Live`** (`56.7s` total, `11s` from `Running 'uvicorn ...'` to `Uvicorn running on http://0.0.0.0:10000`, down from `25s` silent on `dep-dcm6pjijnfac73clqa50`).
- **Observed Live Render Startup Logs (verbatim, secret-free):**
  ```text
  07:10:10 AM [sd2qk] ==> Running 'uvicorn app.main:app --host 0.0.0.0 --port $PORT'
  07:10:21 AM [sd2qk] [briefready-startup] stage=load_settings
  07:10:21 AM [sd2qk] [briefready-startup] stage=configure_app env=production port_env_set=True cors_origin_count=2
  07:10:21 AM [sd2qk] [briefready-startup] stage=app_ready routes=10 duration_ms=1 import_elapsed_ms=1
  07:10:21 AM [sd2qk] INFO:     Started server process [27]
  07:10:21 AM [sd2qk] INFO:     Waiting for application startup.
  07:10:21 AM [sd2qk] [briefready-startup] stage=lifespan_enter
  07:10:21 AM [sd2qk] 2026-12-24 01:40:21 | INFO     | briefready.api | Starting BriefReady API v0.1.0 (env=production, ai=gemini configured (model=gemini-3.1-flash-lite), database=configured_not_connected, supabase_auth=True)
  07:10:21 AM [sd2qk] [briefready-startup] stage=lifespan_ready ai_provider=gemini ai_configured=True supabase_auth=True database=configured_not_connected duration_ms=0
  07:10:21 AM [sd2qk] INFO:     Application startup complete.
  07:10:21 AM [sd2qk] INFO:     Uvicorn running on http://0.0.0.0:10000 (Press CTRL+C to quit)
  07:10:24 AM [sd2qk] INFO:     10.237.25.219:59356 - "GET /health HTTP/1.1" 200 OK
  07:10:25 AM ==> Your service is live 🎉
  ```
- **Live End-to-End Infrastructure Probe (`verify_prod.py`):** **`40/40 PASS, 0 FAIL`** (`GET /health 200`, all `8` protected API routes `401`, malformed & `alg: none` JWT `401`, Vercel CORS origins allowed & `evil.example.com` blocked `400`, Supabase JWKS `200`, all `8` public FE routes `200`, all `11` gated FE routes `307`, open-redirect blocked, `0` secret keys & `0` `localhost:8000` refs in compiled JS bundles).

---

## 6. Is Another Render Deployment Required?

**No.** Commit `d5accae` has already auto-deployed to Render (`dep-dcm7fk3l550s73ebqalg`), bound to `0.0.0.0:10000`, logged all production services (`gemini-3.1-flash-lite`, `supabase_auth=True`, `database=configured_not_connected`), and passed the live production probe (`40/40 PASS`).

*(Reminder: if not already completed, update Supabase Auth Site URL & Redirect URLs on `mtrryzpwamgavhxagxur` to `https://briefready-lime.vercel.app` before running authenticated signup/email-confirmation/password-reset tests.)*
