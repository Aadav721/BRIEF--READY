"""Round 3 Gemini AI workflows:
1. Comprehensive Deliverable Verification & Revision Comparison
2. Portfolio Content Enhancement (strictly no fabricated experience)
3. Optional Certificate OCR Field Extraction (never proof of authenticity)

All functions strictly reuse Settings.gemini_api_key / Settings.gemini_model
via the existing lazy-loaded google-genai helper `_run_structured_gemini`.
"""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

from pydantic import ValidationError

from app.core.config import Settings
from app.schemas.round3 import (
    CertificateOcrAIOutput,
    DeliverableVerificationAIOutput,
    PortfolioEnhanceAIOutput,
    SubmissionComparisonAIOutput,
)
from app.services.ai.base import (
    AIProviderAuthError,
    AIProviderInvalidResponseError,
    AIProviderRateLimitError,
    AIProviderTimeoutError,
    AIProviderUnavailableError,
)
from app.services.ai.platform_ai import _require_gemini_creds, _run_structured_gemini

logger = logging.getLogger("briefready.ai.round3")


async def verify_deliverable_comprehensive_ai(
    settings: Settings,
    *,
    approved_brief: dict[str, Any] | None,
    project_title: str,
    project_description: str,
    submission_title: str,
    submission_summary: str,
    submission_url: str | None,
    extracted_attachments: list[dict[str, str]],
) -> tuple[DeliverableVerificationAIOutput, str]:
    system_instruction = (
        "You are BriefReady's Deliverable Verification Engine (ASSISTIVE ONLY). Compare the "
        "submitted work and extracted document text STRICTLY against the approved project brief "
        "and acceptance criteria. Assign each requirement exactly one status: "
        "PASS (clear textual evidence provided in submission/attachment — still requires human verification), "
        "NEEDS_REVIEW (mentioned or linked externally, cannot be confirmed from text alone), "
        "MISSING (not addressed at all), or INCOMPLETE (partially addressed). "
        "RULES: NEVER fabricate evidence. Quote actual attachment/submission excerpts when present. "
        "NEVER claim running software or external URLs were tested. NEVER approve or reject deliverables. "
        "Detect inconsistencies between brief, acceptance criteria, and submission."
    )
    prompt = json.dumps(
        {
            "project_title": project_title,
            "project_description": project_description[:3500],
            "approved_brief": approved_brief or {},
            "submission": {
                "title": submission_title,
                "summary": submission_summary[:5000],
                "url_provided": bool(submission_url),
            },
            "extracted_attachment_evidence": extracted_attachments[:6],
        },
        ensure_ascii=False,
    )
    return await _run_structured_gemini(
        settings,
        system_instruction=system_instruction,
        prompt=prompt,
        schema_cls=DeliverableVerificationAIOutput,
        max_output_tokens=3200,
    )


async def compare_submissions_ai(
    settings: Settings,
    *,
    approved_brief: dict[str, Any] | None,
    previous_submission: dict[str, Any],
    latest_submission: dict[str, Any],
) -> tuple[SubmissionComparisonAIOutput, str]:
    system_instruction = (
        "You are BriefReady's Submission Revision Comparator. Compare the previous and latest "
        "deliverable submissions against the approved brief and any prior client feedback. "
        "List resolved_items, still_missing_or_open, regressions_or_inconsistencies, and a "
        "manual_verification_checklist for the human client. NEVER fabricate evidence or auto-approve."
    )
    prompt = json.dumps(
        {
            "approved_brief": approved_brief or {},
            "previous_submission": {
                "title": previous_submission.get("title"),
                "summary": str(previous_submission.get("summary") or "")[:4000],
                "status": previous_submission.get("status"),
                "client_feedback": str(previous_submission.get("client_feedback") or "")[:2000],
            },
            "latest_submission": {
                "title": latest_submission.get("title"),
                "summary": str(latest_submission.get("summary") or "")[:4000],
                "status": latest_submission.get("status"),
                "url_provided": bool(latest_submission.get("deliverable_url")),
            },
        },
        ensure_ascii=False,
    )
    return await _run_structured_gemini(
        settings,
        system_instruction=system_instruction,
        prompt=prompt,
        schema_cls=SubmissionComparisonAIOutput,
        max_output_tokens=2000,
    )


async def enhance_portfolio_content_ai(
    settings: Settings,
    *,
    title: str,
    description: str,
    skills: list[str],
    project_context: str,
) -> tuple[PortfolioEnhanceAIOutput, str]:
    system_instruction = (
        "You are BriefReady's honest Portfolio Writing Editor. Improve grammar, clarity, structure, "
        "and professionalism of the freelancer's OWN supplied portfolio description and skills. "
        "STRICT RULE: NEVER invent metrics, revenue, user counts, employers, certifications, "
        "degrees, technologies, or experience not explicitly present in the input. "
        "Suggestions are strictly drafts requiring freelancer approval before saving."
    )
    prompt = json.dumps(
        {
            "title": title,
            "description": description[:3000],
            "skills": skills[:20],
            "project_context": project_context[:1500],
        },
        ensure_ascii=False,
    )
    return await _run_structured_gemini(
        settings,
        system_instruction=system_instruction,
        prompt=prompt,
        schema_cls=PortfolioEnhanceAIOutput,
        max_output_tokens=1600,
    )


async def extract_certificate_fields_with_gemini_ocr(
    settings: Settings,
    *,
    file_bytes: bytes,
    mime_type: str,
) -> CertificateOcrAIOutput | None:
    """Best-effort multimodal extraction for scanned PDFs/images.

    Returns None safely when Gemini is unconfigured or fails — caller keeps
    deterministic results and NEVER treats AI OCR as proof of authenticity.
    """
    try:
        api_key, model, timeout_s = _require_gemini_creds(settings)
    except Exception:
        return None
    if mime_type not in ("application/pdf", "image/png", "image/jpeg"):
        return None

    from google import genai
    from google.genai import _transformers
    from google.genai import errors as genai_errors
    from google.genai import types

    from app.services.ai.gemini_provider import _strip_additional_properties

    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(timeout=int(min(timeout_s, 30) * 1000)),
    )
    try:
        async with client.aio as aio_client:
            raw_schema = _transformers.t_schema(aio_client._api_client, CertificateOcrAIOutput)
            cleaned = _strip_additional_properties(raw_schema.model_dump(exclude_none=True))
            resp_schema = types.Schema.model_validate(cleaned)
            cfg = types.GenerateContentConfig(
                system_instruction=(
                    "Extract only clearly visible text fields from the attached certificate "
                    "(holder_name, issuing_organization, certificate_title, credential_id, "
                    "issue_date in YYYY-MM-DD if clear, expiry_date in YYYY-MM-DD if clear). "
                    "Return null for anything not clearly legible. NEVER guess or judge authenticity."
                ),
                response_mime_type="application/json",
                response_schema=resp_schema,
                max_output_tokens=800,
            )
            contents = [
                types.Part.from_bytes(data=file_bytes, mime_type=mime_type),
                "Read visible certificate metadata fields only.",
            ]
            response = await asyncio.wait_for(
                aio_client.models.generate_content(model=model, contents=contents, config=cfg),
                timeout=min(float(timeout_s), 30.0),
            )
        raw_text = getattr(response, "text", None)
        if not raw_text or not raw_text.strip():
            return None
        return CertificateOcrAIOutput.model_validate_json(raw_text)
    except (
        asyncio.TimeoutError,
        TimeoutError,
        genai_errors.APIError,
        ValidationError,
        json.JSONDecodeError,
        ValueError,
        AIProviderAuthError,
        AIProviderInvalidResponseError,
        AIProviderRateLimitError,
        AIProviderTimeoutError,
        AIProviderUnavailableError,
    ) as exc:
        logger.warning("Gemini certificate OCR fallback skipped (type=%s)", type(exc).__name__)
        return None
