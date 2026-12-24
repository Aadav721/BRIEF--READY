"""Schemas for the service health endpoint."""

from typing import Literal

from pydantic import BaseModel


class AIHealthStatus(BaseModel):
    """Secret-free AI configuration status for GET /health/details."""

    configured: bool
    provider: str


class SupabaseHealthStatus(BaseModel):
    """Secret-free Supabase configuration status for GET /health/details."""

    auth_configured: bool
    database_configured: bool


class HealthResponse(BaseModel):
    """Contract for GET /health."""

    status: Literal["ok"] = "ok"
    service: Literal["briefready-api"] = "briefready-api"


class HealthDetailsResponse(BaseModel):
    """Secret-free component status for GET /health/details."""

    status: Literal["ok"] = "ok"
    service: Literal["briefready-api"] = "briefready-api"
    ai: AIHealthStatus
    supabase: SupabaseHealthStatus
