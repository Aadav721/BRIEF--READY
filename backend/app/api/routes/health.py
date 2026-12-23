"""Health-check endpoint for service readiness and frontend connectivity."""

from fastapi import APIRouter

from app.schemas.health import HealthResponse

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
