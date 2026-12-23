"""Abstract interface and domain errors for configurable AI providers."""

from __future__ import annotations

from abc import ABC, abstractmethod

from app.schemas.brief import AIAnalysisDraft, ProjectRequestInput


class AIProviderError(RuntimeError):
    """Base error raised when an AI provider call fails safely."""


class AIProviderNotConfiguredError(AIProviderError):
    """Raised when required provider credentials or model settings are missing."""


class AIProviderAuthError(AIProviderError):
    """Raised when the AI provider rejects authentication credentials."""


class AIProviderRateLimitError(AIProviderError):
    """Raised when the AI provider rate limit or quota is exceeded."""


class AIProviderTimeoutError(AIProviderError):
    """Raised when the AI provider request exceeds the configured timeout."""


class AIProviderUnavailableError(AIProviderError):
    """Raised when the AI provider cannot be reached or returns a server error."""


class AIProviderInvalidResponseError(AIProviderError):
    """Raised when the AI provider returns malformed, empty, or refused output."""


class SourceExcerptValidationError(AIProviderError):
    """Raised when model output still fails verbatim source-excerpt verification after retry."""


class RequirementAnalysisProvider(ABC):
    """Provider-agnostic interface for Phase 3 requirement analysis engines."""

    provider_name: str = "unconfigured"
    model_name: str = ""

    @property
    @abstractmethod
    def is_configured(self) -> bool:
        """Return True only when real credentials and model settings are ready."""

    @abstractmethod
    async def analyze_request(
        self,
        payload: ProjectRequestInput,
        correction_feedback: str | None = None,
    ) -> AIAnalysisDraft:
        """Analyze a raw client request into an AIAnalysisDraft before excerpt verification."""
