"""API route for live AI-powered project requirement analysis."""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import Settings
from app.db.supabase_rest import SupabaseRestClient, SupabaseRestError
from app.schemas.brief import (
    BriefSuggestionRequest,
    BriefSuggestionResponse,
    ProjectBriefOutput,
    ProjectRequestInput,
)
from app.services.ai.analysis_service import analyze_project_request
from app.services.ai.platform_ai import generate_brief_suggestion_ai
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


async def require_client_user(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    authorization: str | None = Header(default=None),
) -> AuthenticatedUser:
    """Enforce authoritative public.profiles.account_role == 'client' (never user_metadata)."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    token = authorization.split(" ", 1)[1].strip()
    rest = SupabaseRestClient(request.app.state.settings)
    try:
        rows = await rest.request(
            "GET",
            "profiles",
            bearer_token=token,
            params={"id": f"eq.{current_user.id}", "select": "id,account_role"},
        )
    except SupabaseRestError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Profile role could not be verified. Brief generation is restricted to Client accounts.",
        )
    if rows[0].get("account_role") != "client":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Brief generation and AI requirement analysis are restricted to Client accounts.",
        )
    return current_user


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
        "Client-only endpoint. Runs live structured AI analysis on the submitted client request, "
        "verifies every CONFIRMED and UNCLEAR source_excerpt verbatim against original_request, "
        "and ensures MISSING items never contain fabricated excerpts."
    ),
)
async def create_analysis(
    payload: ProjectRequestInput,
    current_user: AuthenticatedUser = Depends(require_client_user),
    provider: RequirementAnalysisProvider = Depends(get_analysis_provider),
) -> ProjectBriefOutput:
    """Validate input, run configured AI provider, and return verified analysis output."""
    logger.info(
        "Analysis requested (user_id=%s, input_length=%d, provider=%s)",
        current_user.id,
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


@router.post(
    "/analysis/suggest",
    response_model=BriefSuggestionResponse,
    summary="Generate an optional AI suggestion for an unclear, missing, or technical brief field",
)
async def suggest_brief_item(
    payload: BriefSuggestionRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(require_client_user),
) -> BriefSuggestionResponse:
    """Client-only advisory suggestion endpoint. Never mutates project data or auto-confirms items."""
    logger.info(
        "Brief suggestion requested (user_id=%s, category=%s, field_key=%s)",
        current_user.id,
        payload.category,
        payload.field_key,
    )
    try:
        parsed, model = await generate_brief_suggestion_ai(
            request.app.state.settings,
            project_title=payload.project_title,
            original_request=payload.original_request,
            category=payload.category,
            field_key=payload.field_key,
            item_label=payload.item_label,
            current_context=payload.current_context,
        )
    except AIProviderNotConfiguredError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except AIProviderRateLimitError as exc:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=str(exc)) from exc
    except AIProviderTimeoutError as exc:
        raise HTTPException(status_code=status.HTTP_504_GATEWAY_TIMEOUT, detail=str(exc)) from exc
    except (AIProviderAuthError, AIProviderInvalidResponseError) as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    except AIProviderUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    return BriefSuggestionResponse(
        suggestion=parsed.suggestion,
        suggested_question=parsed.suggested_question,
        rationale=parsed.rationale,
        status_label="AI SUGGESTED",
        advisory_only=True,
        provider="gemini",
        model=model,
    )
