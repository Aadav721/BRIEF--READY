"""Health-check endpoint for service readiness and frontend connectivity."""

from fastapi import APIRouter, Request

from app.core.config import Settings
from app.schemas.health import (
    AIHealthStatus,
    HealthDetailsResponse,
    HealthResponse,
    SupabaseHealthStatus,
)

router = APIRouter(tags=["health"])


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="Health check",
    description="Returns live service health status for monitoring and frontend verification.",
)
def get_health() -> HealthResponse:
    """Return exact health payload expected by clients and monitors."""
    return HealthResponse(status="ok", service="briefready-api")


@router.get(
    "/health/details",
    response_model=HealthDetailsResponse,
    summary="Detailed component health status",
    description=(
        "Returns lightweight, secret-free configuration status for the backend, "
        "AI provider, and Supabase integration without making external network calls."
    ),
)
def get_health_details(request: Request) -> HealthDetailsResponse:
    """Return independent component readiness flags without exposing secrets."""
    settings: Settings = request.app.state.settings
    return HealthDetailsResponse(
        status="ok",
        service="briefready-api",
        ai=AIHealthStatus(
            configured=settings.is_ai_configured,
            provider=settings.effective_ai_provider,
        ),
        supabase=SupabaseHealthStatus(
            auth_configured=settings.is_supabase_auth_configured,
            database_configured=settings.is_supabase_configured,
        ),
    )
