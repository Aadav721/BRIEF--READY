"""API route for live AI-powered project requirement analysis."""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.core.config import Settings
from app.schemas.brief import ProjectBriefOutput, ProjectRequestInput
from app.services.ai.analysis_service import analyze_project_request
from app.services.ai.base import (
    AIProviderAuthError,
    AIProviderError,
    AIProviderInvalidResponseError,
    AIProviderNotConfiguredError,
    AIProviderRateLimitError,
    AIProviderTimeoutError,
    AIProviderUnavailableError,
    RequirementAnalysisProvider,
    SourceExcerptValidationError,
)
from app.services.ai.factory import get_ai_provider

logger = logging.getLogger("briefready.api.analysis")

router = APIRouter(prefix="/api/v1", tags=["analysis"])


def get_analysis_provider(request: Request) -> RequirementAnalysisProvider:
    """Resolve the active AI provider from app settings (overridable in tests)."""
    settings: Settings = request.app.state.settings
    try:
        return get_ai_provider(settings)
    except AIProviderNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.post(
    "/analysis",
    response_model=ProjectBriefOutput,
    summary="Analyze a client project request",
    description=(
        "Runs live structured AI analysis on the submitted client request, verifies every "
        "CONFIRMED and UNCLEAR source_excerpt verbatim against original_request, and ensures "
        "MISSING items never contain fabricated excerpts."
    ),
)
async def create_analysis(
    payload: ProjectRequestInput,
    provider: RequirementAnalysisProvider = Depends(get_analysis_provider),
) -> ProjectBriefOutput:
    """Validate input, run configured AI provider, and return verified analysis output."""
    logger.info(
        "Analysis requested (input_length=%d, provider=%s)",
        len(payload.original_request),
        provider.provider_name,
    )

    try:
        return await analyze_project_request(payload, provider)
    except AIProviderNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except AIProviderRateLimitError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
        ) from exc
    except AIProviderTimeoutError as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail=str(exc),
        ) from exc
    except (AIProviderAuthError, AIProviderInvalidResponseError, SourceExcerptValidationError) as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc
    except AIProviderUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except AIProviderError as exc:
        logger.error("Unhandled AIProviderError (type=%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="AI analysis failed safely. Please try again.",
        ) from exc
