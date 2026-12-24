"""Factory selecting the configured AI provider without hardcoding vendors."""

from __future__ import annotations

from app.core.config import Settings
from app.schemas.brief import AIAnalysisDraft, ProjectRequestInput
from app.services.ai.base import (
    AIProviderNotConfiguredError,
    RequirementAnalysisProvider,
)


class UnconfiguredAIProvider(RequirementAnalysisProvider):
    """Fail-closed placeholder used when required AI credentials or model are missing."""

    provider_name = "unconfigured"
    model_name = ""

    def __init__(self, message: str | None = None) -> None:
        self._message = (
            message
            or "AI provider is not configured. Set AI_PROVIDER=gemini with GEMINI_API_KEY and GEMINI_MODEL on the backend."
        )

    @property
    def is_configured(self) -> bool:
        return False

    async def analyze_request(
        self,
        payload: ProjectRequestInput,
        correction_feedback: str | None = None,
    ) -> AIAnalysisDraft:
        raise AIProviderNotConfiguredError(self._message)


def get_ai_provider(settings: Settings) -> RequirementAnalysisProvider:
    """Return the active AI provider instance for the given application settings."""
    provider = settings.effective_ai_provider

    if provider in ("", "unconfigured", "none"):
        return UnconfiguredAIProvider(
            "No AI provider is configured. Set AI_PROVIDER=gemini with GEMINI_API_KEY and GEMINI_MODEL "
            "(or AI_PROVIDER=openai with OPENAI_API_KEY and OPENAI_MODEL) on the backend."
        )

    if provider == "gemini":
        api_key_secret = settings.effective_ai_api_key
        if api_key_secret is None:
            return UnconfiguredAIProvider(
                "GEMINI_API_KEY is missing. Configure GEMINI_API_KEY and GEMINI_MODEL on the backend."
            )
        model = settings.effective_ai_model
        if not model:
            return UnconfiguredAIProvider(
                "GEMINI_MODEL is missing. Configure GEMINI_MODEL on the backend (e.g., gemini-3.1-flash-lite)."
            )
        from app.services.ai.gemini_provider import GeminiAnalysisProvider

        return GeminiAnalysisProvider(
            api_key=api_key_secret.get_secret_value(),
            model=model,
            timeout_seconds=settings.ai_timeout_seconds,
            max_output_tokens=settings.ai_max_output_tokens,
        )

    if provider == "openai":
        api_key_secret = settings.effective_ai_api_key
        if api_key_secret is None:
            return UnconfiguredAIProvider(
                "OPENAI_API_KEY is missing. Configure OPENAI_API_KEY and OPENAI_MODEL on the backend."
            )
        model = settings.effective_ai_model
        if not model:
            return UnconfiguredAIProvider(
                "OPENAI_MODEL is missing. Configure OPENAI_MODEL on the backend (e.g., gpt-4o-mini)."
            )
        from app.services.ai.openai_provider import OpenAIAnalysisProvider

        return OpenAIAnalysisProvider(
            api_key=api_key_secret.get_secret_value(),
            model=model,
            timeout_seconds=settings.ai_timeout_seconds,
            max_output_tokens=settings.ai_max_output_tokens,
            base_url=settings.ai_api_base_url,
        )

    raise AIProviderNotConfiguredError(
        f"AI provider '{provider}' is not supported. Supported providers: gemini, openai."
    )
