"""OpenAI provider implementation using the official AsyncOpenAI SDK."""

from __future__ import annotations

import logging
import time
from typing import Any

import openai
from openai import AsyncOpenAI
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

logger = logging.getLogger("briefready.ai.openai")


class OpenAIAnalysisProvider(RequirementAnalysisProvider):
    """Structured-output requirement analysis provider backed by OpenAI."""

    provider_name = "openai"

    def __init__(
        self,
        *,
        api_key: str,
        model: str,
        timeout_seconds: int = 45,
        max_output_tokens: int = 4096,
        base_url: str | None = None,
        client: Any | None = None,
    ) -> None:
        self._api_key = api_key.strip()
        self.model_name = model.strip()
        self._timeout_seconds = timeout_seconds
        self._max_output_tokens = max_output_tokens
        self._base_url = base_url.strip() if base_url and base_url.strip() else None
        self._injected_client = client

    @property
    def is_configured(self) -> bool:
        return bool(self._api_key) and bool(self.model_name)

    def _create_client(self) -> AsyncOpenAI:
        kwargs: dict[str, Any] = {
            "api_key": self._api_key,
            "timeout": float(self._timeout_seconds),
            "max_retries": 1,
        }
        if self._base_url:
            kwargs["base_url"] = self._base_url
        return AsyncOpenAI(**kwargs)

    async def _invoke_parse(
        self,
        client: Any,
        payload: ProjectRequestInput,
        correction_feedback: str | None,
    ) -> AIAnalysisDraft:
        messages = build_analysis_messages(payload, correction_feedback=correction_feedback)

        completion = await client.chat.completions.parse(
            model=self.model_name,
            messages=messages,
            response_format=AIAnalysisDraft,
            max_completion_tokens=self._max_output_tokens,
        )

        choices = getattr(completion, "choices", None) or []
        if not choices:
            raise AIProviderInvalidResponseError(
                "The AI provider returned an empty response."
            )

        message = choices[0].message
        if getattr(message, "refusal", None):
            raise AIProviderInvalidResponseError(
                "The AI provider declined to analyze this request."
            )

        parsed = getattr(message, "parsed", None)
        if parsed is None:
            raise AIProviderInvalidResponseError(
                "The AI provider did not return a valid structured analysis response."
            )

        if isinstance(parsed, AIAnalysisDraft):
            return parsed

        return AIAnalysisDraft.model_validate(parsed)

    async def analyze_request(
        self,
        payload: ProjectRequestInput,
        correction_feedback: str | None = None,
    ) -> AIAnalysisDraft:
        if not self._api_key:
            raise AIProviderNotConfiguredError(
                "OPENAI_API_KEY is not configured on the backend."
            )
        if not self.model_name:
            raise AIProviderNotConfiguredError(
                "OPENAI_MODEL is not configured on the backend."
            )

        started = time.perf_counter()
        attempt_kind = "retry" if correction_feedback else "initial"

        try:
            if self._injected_client is not None:
                draft = await self._invoke_parse(
                    self._injected_client, payload, correction_feedback
                )
            else:
                async with self._create_client() as client:
                    draft = await self._invoke_parse(client, payload, correction_feedback)
        except openai.APITimeoutError as exc:
            logger.warning("OpenAI timeout (model=%s, attempt=%s)", self.model_name, attempt_kind)
            raise AIProviderTimeoutError(
                "The AI analysis request timed out. Please try again."
            ) from exc
        except openai.RateLimitError as exc:
            logger.warning("OpenAI rate limit (model=%s, attempt=%s)", self.model_name, attempt_kind)
            raise AIProviderRateLimitError(
                "The AI provider rate limit or quota was exceeded. Please wait and try again."
            ) from exc
        except (openai.AuthenticationError, openai.PermissionDeniedError) as exc:
            logger.error("OpenAI auth/permission failure (type=%s)", type(exc).__name__)
            raise AIProviderAuthError(
                "AI provider authentication failed. Verify OPENAI_API_KEY and model access on the server."
            ) from exc
        except openai.APIConnectionError as exc:
            logger.warning("OpenAI connection failure (model=%s)", self.model_name)
            raise AIProviderUnavailableError(
                "Unable to connect to the AI provider. Please try again later."
            ) from exc
        except (openai.LengthFinishReasonError, openai.ContentFilterFinishReasonError) as exc:
            logger.warning("OpenAI finish reason error (type=%s)", type(exc).__name__)
            raise AIProviderInvalidResponseError(
                "The AI response was truncated or filtered and could not be validated."
            ) from exc
        except (openai.APIResponseValidationError, ValidationError) as exc:
            logger.warning("OpenAI schema validation failure (type=%s)", type(exc).__name__)
            raise AIProviderInvalidResponseError(
                "The AI provider returned a response that failed schema validation."
            ) from exc
        except openai.APIStatusError as exc:
            logger.error(
                "OpenAI HTTP error (status=%s, model=%s)",
                getattr(exc, "status_code", "unknown"),
                self.model_name,
            )
            raise AIProviderUnavailableError(
                "The AI provider returned an unexpected error. Please try again."
            ) from exc
        except AIProviderInvalidResponseError:
            raise
        except Exception as exc:
            logger.exception("Unexpected OpenAI provider error (type=%s)", type(exc).__name__)
            raise AIProviderUnavailableError(
                "An unexpected error occurred while contacting the AI provider."
            ) from exc

        elapsed_ms = int((time.perf_counter() - started) * 1000)
        logger.info(
            "OpenAI analysis completed (model=%s, prompt=%s, attempt=%s, duration_ms=%d, "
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
