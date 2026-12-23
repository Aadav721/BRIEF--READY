"""Schemas for the service health endpoint."""

from typing import Literal

from pydantic import BaseModel


class HealthResponse(BaseModel):
    """Contract for GET /health."""

    status: Literal["ok"] = "ok"
    service: Literal["briefready-api"] = "briefready-api"
