"""Public homepage BriefReady AI — Intelligent Project Co-Pilot API routes.

Security posture:
- Strictly scoped per-IP sliding window rate limiting + bounded concurrency semaphore.
- Strict Pydantic v2 input/output validation and size caps (25,000 chars max).
- Stateless session context per request (zero cross-user server memory leakage).
- Zero secret exposure; reuses backend-only GEMINI_API_KEY / GEMINI_MODEL.
- Never modifies Supabase tables, existing authenticated routes, or external systems.
"""

from __future__ import annotations

import logging
from typing import AsyncIterator

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import StreamingResponse

from app.core.config import Settings
from app.core.rate_limit import (
    CopilotConcurrencyGuard,
    copilot_rate_limiter,
    extract_client_ip,
)
from app.schemas.copilot import (
    CoPilotAnalyzeRequest,
    CoPilotAssistRequest,
    CoPilotAssistResponse,
    CoPilotConverseRequest,
    CoPilotConverseResponse,
    CoPilotExecuteRequest,
    CoPilotExecuteResponse,
    CoPilotExplainRequest,
    CoPilotExplainResponse,
    CoPilotSessionState,
)
from app.services.ai.base import (
    AIProviderAuthError,
    AIProviderError,
    AIProviderInvalidResponseError,
    AIProviderNotConfiguredError,
    AIProviderRateLimitError,
    AIProviderTimeoutError,
    AIProviderUnavailableError,
)
from app.services.ai.copilot_service import (
    analyze_copilot_sync,
    assist_multifunctional,
    converse_and_revise,
    execute_copilot_deliverable,
    explain_recommendation,
    stream_copilot_analysis,
)

logger = logging.getLogger("briefready.api.copilot")
router = APIRouter(prefix="/api/v1/copilot", tags=["copilot"])
_concurrency_guard = CopilotConcurrencyGuard(limit=6)


def _enforce_rate_limit(request: Request, settings: Settings) -> None:
    if settings.app_env == "test":
        return
    ip = extract_client_ip(request)
    allowed, retry_after = copilot_rate_limiter.check_and_consume(
        ip,
        per_minute=settings.copilot_rate_limit_per_minute,
        per_hour=settings.copilot_rate_limit_per_hour,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many BriefReady AI requests from this connection. Please wait briefly and try again.",
            headers={"Retry-After": str(retry_after)},
        )


def _ai_http_error(exc: Exception) -> HTTPException:
    if isinstance(exc, AIProviderNotConfiguredError):
        return HTTPException(status_code=503, detail="BriefReady AI is not configured on the backend.")
    if isinstance(exc, AIProviderRateLimitError):
        return HTTPException(status_code=429, detail=str(exc))
    if isinstance(exc, AIProviderTimeoutError):
        return HTTPException(status_code=504, detail=str(exc))
    if isinstance(exc, AIProviderAuthError):
        return HTTPException(status_code=502, detail="AI provider authentication failed on server.")
    if isinstance(exc, AIProviderInvalidResponseError):
        return HTTPException(status_code=502, detail=str(exc))
    if isinstance(exc, AIProviderUnavailableError):
        return HTTPException(status_code=503, detail=str(exc))
    if isinstance(exc, AIProviderError):
        return HTTPException(status_code=502, detail="BriefReady AI request failed safely.")
    logger.exception("Unhandled Co-Pilot error: %s", type(exc).__name__)
    return HTTPException(status_code=500, detail="Unexpected error processing Co-Pilot request.")


@router.post(
    "/analyze/stream",
    summary="Stream genuine 7-stage BriefReady AI project analysis (SSE)",
)
async def copilot_analyze_stream(
    payload: CoPilotAnalyzeRequest,
    request: Request,
) -> StreamingResponse:
    settings: Settings = request.app.state.settings
    _enforce_rate_limit(request, settings)
    await _concurrency_guard.acquire_or_429()

    logger.info("Co-Pilot stream analysis started (input_length=%d)", len(payload.raw_input))

    async def event_stream() -> AsyncIterator[str]:
        try:
            async for chunk in stream_copilot_analysis(settings, payload):
                yield chunk
        finally:
            _concurrency_guard.release()

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post(
    "/analyze",
    response_model=CoPilotSessionState,
    summary="Run full 7-stage BriefReady AI project analysis (JSON)",
)
async def copilot_analyze(
    payload: CoPilotAnalyzeRequest,
    request: Request,
) -> CoPilotSessionState:
    settings: Settings = request.app.state.settings
    _enforce_rate_limit(request, settings)
    await _concurrency_guard.acquire_or_429()
    try:
        return await analyze_copilot_sync(settings, payload)
    except Exception as exc:
        raise _ai_http_error(exc) from exc
    finally:
        _concurrency_guard.release()


@router.post(
    "/converse",
    response_model=CoPilotConverseResponse,
    summary="Send conversational follow-up, answer clarification, edit summary, or decide recommendation",
)
async def copilot_converse(
    payload: CoPilotConverseRequest,
    request: Request,
) -> CoPilotConverseResponse:
    settings: Settings = request.app.state.settings
    _enforce_rate_limit(request, settings)
    await _concurrency_guard.acquire_or_429()
    try:
        return await converse_and_revise(settings, payload)
    except Exception as exc:
        raise _ai_http_error(exc) from exc
    finally:
        _concurrency_guard.release()


@router.post(
    "/explain",
    response_model=CoPilotExplainResponse,
    summary="Explain why a specific AI recommendation benefits this project",
)
async def copilot_explain(
    payload: CoPilotExplainRequest,
    request: Request,
) -> CoPilotExplainResponse:
    settings: Settings = request.app.state.settings
    _enforce_rate_limit(request, settings)
    await _concurrency_guard.acquire_or_429()
    try:
        return await explain_recommendation(settings, payload.session_state, payload.recommendation_id)
    except Exception as exc:
        raise _ai_http_error(exc) from exc
    finally:
        _concurrency_guard.release()


@router.post(
    "/execute",
    response_model=CoPilotExecuteResponse,
    summary="Generate an approved project deliverable or report unsupported external action honestly",
)
async def copilot_execute(
    payload: CoPilotExecuteRequest,
    request: Request,
) -> CoPilotExecuteResponse:
    settings: Settings = request.app.state.settings
    _enforce_rate_limit(request, settings)
    await _concurrency_guard.acquire_or_429()
    try:
        return await execute_copilot_deliverable(settings, payload)
    except Exception as exc:
        raise _ai_http_error(exc) from exc
    finally:
        _concurrency_guard.release()


@router.post(
    "/assist",
    response_model=CoPilotAssistResponse,
    summary="Unified BRIEF-AI multifunctional assistant (Q&A, drafting, code, estimates, summaries & platform help)",
)
async def copilot_assist(
    payload: CoPilotAssistRequest,
    request: Request,
) -> CoPilotAssistResponse:
    settings: Settings = request.app.state.settings
    _enforce_rate_limit(request, settings)
    await _concurrency_guard.acquire_or_429()
    logger.info("BRIEF-AI assist started (hint=%s, role=%s, len=%d)", payload.task_hint, payload.role_context, len(payload.query))
    try:
        return await assist_multifunctional(settings, payload)
    except Exception as exc:
        raise _ai_http_error(exc) from exc
    finally:
        _concurrency_guard.release()
