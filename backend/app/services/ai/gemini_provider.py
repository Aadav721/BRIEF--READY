"""Google Gemini provider implementation using the official google-genai SDK."""

from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import Any

import httpx2
from google import genai
from google.genai import _transformers
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import ValidationError

from app.schemas.brief import AIAnalysisDraft, ProjectRequestInput
from app.services.ai.base import (
    AIProviderAuthError,
    AIProviderInvalidResponseError,
    AIProviderNotConfiguredError,
    AIProviderRateLimitError,
    AIProviderTimeoutError,
    AIProviderUnavailableError,
    RequirementAnalysisProvider,
)
from app.services.ai.prompt_templates import PROMPT_VERSION, build_analysis_messages

logger = logging.getLogger("briefready.ai.gemini")


def _strip_additional_properties(obj: Any) -> Any:
    """Recursively remove additional_properties unsupported by Gemini v1 response_schema."""
    if isinstance(obj, dict):
        return {
            key: _strip_additional_properties(val)
            for key, val in obj.items()
            if key not in ("additional_properties", "additionalProperties")
        }
    if isinstance(obj, list):
        return [_strip_additional_properties(item) for item in obj]
    return obj


def _build_gemini_response_schema(api_client: Any) -> types.Schema:
    """Convert AIAnalysisDraft to a Gemini-compatible Schema while keeping extra='forbid' on backend validation."""
    raw_schema = _transformers.t_schema(api_client, AIAnalysisDraft)
    cleaned = _strip_additional_properties(raw_schema.model_dump(exclude_none=True))
    return types.Schema.model_validate(cleaned)


class GeminiAnalysisProvider(RequirementAnalysisProvider):
    """Structured-output requirement analysis provider backed by Google Gemini."""

    provider_name = "gemini"

    def __init__(
        self,
        *,
        api_key: str,
        model: str,
        timeout_seconds: int = 45,
        max_output_tokens: int = 4096,
        client: Any | None = None,
    ) -> None:
        self._api_key = api_key.strip()
        self.model_name = model.strip()
        self._timeout_seconds = timeout_seconds
        self._max_output_tokens = max_output_tokens
        self._injected_client = client

    @property
    def is_configured(self) -> bool:
        return bool(self._api_key) and bool(self.model_name)

    def _get_response_schema(self, aio_client: Any) -> Any:
        api_client = getattr(aio_client, "_api_client", None)
        if api_client is not None:
            return _build_gemini_response_schema(api_client)
        # Injected mock clients in unit tests don't serialize against REST; pass raw model.
        return AIAnalysisDraft

    def _create_client(self) -> genai.Client:
        # google-genai HttpOptions.timeout expects milliseconds.
        return genai.Client(
            api_key=self._api_key,
            http_options=types.HttpOptions(timeout=int(self._timeout_seconds * 1000)),
        )

    def _extract_draft(self, response: Any) -> AIAnalysisDraft:
        prompt_feedback = getattr(response, "prompt_feedback", None)
        block_reason = getattr(prompt_feedback, "block_reason", None)
        if block_reason:
            raise AIProviderInvalidResponseError(
                "The AI provider declined to analyze this request."
            )

        candidates = getattr(response, "candidates", None) or []
        if candidates:
            finish_reason = str(getattr(candidates[0], "finish_reason", "") or "").upper()
            if "MAX_TOKENS" in finish_reason:
                raise AIProviderInvalidResponseError(
                    "The AI response was truncated before completing the brief. Try a shorter request."
                )
            if any(flag in finish_reason for flag in ("SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED")):
                raise AIProviderInvalidResponseError(
                    "The AI provider declined to complete this analysis due to safety filters."
                )

        parsed = getattr(response, "parsed", None)
        if isinstance(parsed, AIAnalysisDraft):
            return parsed
        if parsed is not None:
            return AIAnalysisDraft.model_validate(parsed)

        raw_text = getattr(response, "text", None)
        if not raw_text or not raw_text.strip():
            raise AIProviderInvalidResponseError(
                "The AI provider returned an empty response."
            )

        return AIAnalysisDraft.model_validate_json(raw_text)

    async def _invoke_generate(
        self,
        aio_client: Any,
        payload: ProjectRequestInput,
        correction_feedback: str | None,
    ) -> AIAnalysisDraft:
        messages = build_analysis_messages(payload, correction_feedback=correction_feedback)
        system_prompt = messages[0]["content"]
        user_content = messages[1]["content"]

        config = types.GenerateContentConfig(
            system_instruction=system_prompt,
            response_mime_type="application/json",
            response_schema=self._get_response_schema(aio_client),
            max_output_tokens=self._max_output_tokens,
        )

        response = await asyncio.wait_for(
            aio_client.models.generate_content(
                model=self.model_name,
                contents=user_content,
                config=config,
            ),
            timeout=float(self._timeout_seconds),
        )
        return self._extract_draft(response)

    def _map_api_error(self, exc: genai_errors.APIError, attempt_kind: str) -> Exception:
        status_code = getattr(exc, "code", None)
        if status_code in (401, 403):
            logger.error("Gemini auth/permission failure (status=%s)", status_code)
            return AIProviderAuthError(
                "AI provider authentication failed. Verify GEMINI_API_KEY and project access on the server."
            )
        if status_code == 429:
            logger.warning("Gemini rate limit (model=%s, attempt=%s)", self.model_name, attempt_kind)
            return AIProviderRateLimitError(
                "The Gemini API rate limit or free-tier quota was exceeded. Please wait and try again."
            )
        if status_code in (408, 504):
            logger.warning("Gemini timeout status (status=%s, model=%s)", status_code, self.model_name)
            return AIProviderTimeoutError(
                "The AI analysis request timed out. Please try again."
            )
        if status_code == 404:
            logger.error("Gemini model not found (model=%s)", self.model_name)
            return AIProviderInvalidResponseError(
                "The configured GEMINI_MODEL was not found or is unavailable. Verify GEMINI_MODEL in backend/.env."
            )
        if status_code == 400:
            logger.error("Gemini bad request (model=%s)", self.model_name)
            return AIProviderInvalidResponseError(
                "The AI provider rejected the request or structured schema configuration."
            )
        logger.error("Gemini HTTP error (status=%s, model=%s)", status_code, self.model_name)
        return AIProviderUnavailableError(
            "The AI provider is temporarily unavailable. Please try again later."
        )

    async def analyze_request(
        self,
        payload: ProjectRequestInput,
        correction_feedback: str | None = None,
    ) -> AIAnalysisDraft:
        if not self._api_key:
            raise AIProviderNotConfiguredError(
                "GEMINI_API_KEY is missing. Configure GEMINI_API_KEY and GEMINI_MODEL on the backend."
            )
        if not self.model_name:
            raise AIProviderNotConfiguredError(
                "GEMINI_MODEL is missing. Configure GEMINI_MODEL on the backend (e.g., gemini-3.1-flash-lite)."
            )

        started = time.perf_counter()
        attempt_kind = "retry" if correction_feedback else "initial"

        max_transient_attempts = 2 if attempt_kind == "initial" else 1
        draft: AIAnalysisDraft | None = None
        for transient_idx in range(max_transient_attempts):
            try:
                if self._injected_client is not None:
                    draft = await self._invoke_generate(
                        self._injected_client, payload, correction_feedback
                    )
                else:
                    client = self._create_client()
                    async with client.aio as aio_client:
                        draft = await self._invoke_generate(
                            aio_client, payload, correction_feedback
                        )
                break
            except (asyncio.TimeoutError, TimeoutError, httpx2.TimeoutException) as exc:
                logger.warning("Gemini timeout (model=%s, attempt=%s)", self.model_name, attempt_kind)
                raise AIProviderTimeoutError(
                    "The AI analysis request timed out. Please try again."
                ) from exc
            except genai_errors.APIError as exc:
                status_code = getattr(exc, "code", None)
                if status_code in (503, 504) and transient_idx + 1 < max_transient_attempts:
                    logger.warning(
                        "Transient Gemini HTTP %s (model=%s); retrying once.",
                        status_code,
                        self.model_name,
                    )
                    await asyncio.sleep(1.0)
                    continue
                raise self._map_api_error(exc, attempt_kind) from exc
            except (ValidationError, json.JSONDecodeError, ValueError) as exc:
                logger.warning("Gemini schema/JSON validation failure (type=%s)", type(exc).__name__)
                raise AIProviderInvalidResponseError(
                    "The AI provider returned invalid JSON or a response that failed schema validation."
                ) from exc
            except (httpx2.RequestError, ConnectionError, OSError) as exc:
                logger.warning("Gemini connection failure (model=%s, type=%s)", self.model_name, type(exc).__name__)
                raise AIProviderUnavailableError(
                    "Unable to connect to the AI provider. Please try again later."
                ) from exc
            except AIProviderInvalidResponseError:
                raise
            except Exception as exc:
                logger.exception("Unexpected Gemini provider error (type=%s)", type(exc).__name__)
                raise AIProviderUnavailableError(
                    "An unexpected error occurred while contacting the AI provider."
                ) from exc

        assert draft is not None

        elapsed_ms = int((time.perf_counter() - started) * 1000)
        logger.info(
            "Gemini analysis completed (model=%s, prompt=%s, attempt=%s, duration_ms=%d, "
            "confirmed=%d, unclear=%d, missing=%d)",
            self.model_name,
            PROMPT_VERSION,
            attempt_kind,
            elapsed_ms,
            len(draft.confirmed_requirements),
            len(draft.unclear_requirements),
            len(draft.missing_requirements),
        )
        return draft
