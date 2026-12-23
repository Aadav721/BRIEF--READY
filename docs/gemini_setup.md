# BriefReady — Google Gemini API Setup Guide

This guide explains how to configure Google Gemini as the primary AI provider for BriefReady using a free-tier eligible model from Google AI Studio.

Official documentation: https://ai.google.dev/gemini-api/docs

---

## 1. Create a Gemini API Key

1. Open [Google AI Studio API Keys](https://aistudio.google.com/apikey) and sign in with your Google account.
2. Click **Create API key** and create or select a Google AI Studio project.
3. Copy the generated key immediately and store it privately.
4. **Never** paste your API key into source code, frontend `.env.local` files, chat messages, or Git commits.

---

## 2. Configure `backend/.env`

Create `backend/.env` from the template (if it does not exist yet):

```powershell
Copy-Item "C:\Users\user\Downloads\BRIEF READY\backend\.env.example" "C:\Users\user\Downloads\BRIEF READY\backend\.env"
```

Open `backend/.env` and configure:

```env
AI_PROVIDER=gemini
GEMINI_API_KEY=your-real-key-here
GEMINI_MODEL=gemini-3.1-flash-lite
```

*(Replace `your-real-key-here` locally inside `backend/.env`. Do **not** commit `backend/.env` — `.gitignore` already excludes `.env` and `.env.*` while keeping `.env.example` tracked.)*

### Switching Back to OpenAI Later

The existing OpenAI adapter (`OpenAIAnalysisProvider`) is preserved. To switch back at any time, set:

```env
AI_PROVIDER=openai
OPENAI_API_KEY=your-funded-openai-key
OPENAI_MODEL=gpt-4o-mini
```

---

## 3. Select a Free-Tier Eligible Model

Check the current catalog and pricing before choosing a model, because Google updates model lifecycles and quotas over time:

- Models: https://ai.google.dev/gemini-api/docs/models
- Pricing & Free Tier: https://ai.google.dev/gemini-api/docs/pricing

As of December 2026:
- **`gemini-3.1-flash-lite`** — Fast, lightweight, free-tier eligible workhorse suited for structured JSON requirement extraction.
- **`gemini-3.8-flash`** — Higher-reasoning Flash model, also free-tier eligible with stricter rate limits.
- Older `gemini-2.5-flash` variants are deprecated/phased out and should **not** be selected for new setups.

---

## 4. Start the Backend (Windows PowerShell)

```powershell
cd "C:\Users\user\Downloads\BRIEF READY\backend"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Startup logs confirm provider status **without** printing your key:

```text
Starting BriefReady API v0.1.0 (env=development, ai=gemini configured (model=gemini-3.1-flash-lite), database=unconfigured)
```

Verify the health endpoint:

```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:8000/health"
```

Expected response:

```json
{
  "status": "ok",
  "service": "briefready-api"
}
```

---

## 5. Test a Real Analysis Request

### Via PowerShell

```powershell
$body = @{
  original_request = "Build a modern website quickly with login and payment features."
} | ConvertTo-Json

Invoke-RestMethod `
  -Uri "http://127.0.0.1:8000/api/v1/analysis" `
  -Method Post `
  -ContentType "application/json" `
  -Body $body | ConvertTo-Json -Depth 10
```

Check that:
- `metadata.provider` is `"gemini"` and `metadata.excerpt_validation_passed` is `true`.
- Every `confirmed_requirements[].source_excerpt` and `unclear_requirements[].source_excerpt` appears verbatim inside `original_request`.
- Every `missing_requirements[].source_excerpt` is `null`.

### Via the BriefReady Frontend

Start the frontend in a second terminal:

```powershell
cd "C:\Users\user\Downloads\BRIEF READY\frontend"
npm.cmd run dev
```

Open `http://localhost:3000/create`, click **Example request**, and click **Analyse Request**.

---

## 6. Troubleshooting API Errors

| HTTP Status | Safe Error Message | Likely Cause & Fix |
| --- | --- | --- |
| `503` | `GEMINI_API_KEY is missing...` | `backend/.env` is missing, blank, or still uses a placeholder marker (`your-gemini-...`). Set a real key and restart Uvicorn. |
| `503` | `GEMINI_MODEL is missing...` | Set `GEMINI_MODEL=gemini-3.1-flash-lite` (or another active free-tier model) in `backend/.env` and restart. |
| `502` | `AI provider authentication failed...` | Key was revoked, mistyped, or lacks Gemini API permission. Regenerate in Google AI Studio. |
| `502` | `The configured GEMINI_MODEL was not found...` | Model ID typo or deprecated model. Verify the exact ID on `ai.google.dev/gemini-api/docs/models`. |
| `429` | `The Gemini API rate limit or free-tier quota was exceeded...` | Exceeded requests-per-minute (RPM), tokens-per-minute (TPM), or daily cap. Wait briefly and retry, or try `gemini-3.1-flash-lite`. |
| `502` | `The AI response failed verbatim source excerpt validation after one retry...` | Model paraphrased a quote twice; BriefReady refused to accept unverified excerpts. Retry the request or try `gemini-3.8-flash`. |
| `504` | `The AI analysis request timed out...` | Upstream latency exceeded `AI_TIMEOUT_SECONDS` (default `45`). Retry or increase `AI_TIMEOUT_SECONDS` modestly in `backend/.env`. |

---

## 7. Free-Tier Usage Limits & Privacy Considerations

- **Rate Limits**: Free-tier projects enforce lower RPM, TPM, and RPD limits than paid tiers. BriefReady performs at most **one** controlled retry if verbatim excerpt validation fails, which counts as a second API call when triggered.
- **Data Privacy (Important!)**: Under Google's **Gemini API Free Tier**, prompts and responses **may be reviewed and used by Google to improve its products**. **Do not submit confidential client contracts, passwords, personal data, or NDA-protected project requests on the free tier.** Switch to a paid Google Cloud billing tier (or another private provider) before processing sensitive client documents.
- **Human Review**: BriefReady enforces strict verbatim quoting for `CONFIRMED` and `UNCLEAR` items and marks omissions `To Be Confirmed`, but users must always review the generated project brief before sharing it with a client.
