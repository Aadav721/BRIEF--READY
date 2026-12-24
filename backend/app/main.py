"""FastAPI application entrypoint for BriefReady API."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.routes import analysis, auth, certificates, collaboration, health, platform
from app.core.config import Settings, get_settings
from app.core.logging_config import configure_logging
from app.db.supabase import SupabaseClientManager
from app.services.ai.factory import get_ai_provider

logger = logging.getLogger("briefready.api")


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build and configure the FastAPI application instance."""
    active_settings = settings or get_settings()
    configure_logging(active_settings.log_level)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        db_manager = SupabaseClientManager(active_settings)
        try:
            provider = get_ai_provider(active_settings)
            if provider.is_configured:
                ai_status = f"{provider.provider_name} configured (model={provider.model_name})"
            else:
                ai_status = "not configured"
        except Exception:
            ai_status = "unsupported configuration"

        logger.info(
            "Starting %s v%s (env=%s, ai=%s, database=%s)",
            active_settings.app_name,
            active_settings.app_version,
            active_settings.app_env,
            ai_status,
            db_manager.status(),
        )
        yield
        logger.info("Shutting down %s", active_settings.app_name)

    application = FastAPI(
        title=active_settings.app_name,
        version=active_settings.app_version,
        description="Backend API for BriefReady AI-Powered Project Requirement Analysis.",
        lifespan=lifespan,
    )

    application.state.settings = active_settings

    application.add_middleware(
        CORSMiddleware,
        allow_origins=active_settings.cors_origins_list,
        allow_credentials=active_settings.cors_allow_credentials,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization", "Accept"],
    )

    @application.exception_handler(StarletteHTTPException)
    async def http_exception_handler(
        _request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail if isinstance(exc.detail, str) else "Request failed."},
            headers=getattr(exc, "headers", None),
        )

    @application.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        # Log only error types/locations, never raw untrusted request input values.
        error_locs = [(err.get("type"), err.get("loc")) for err in exc.errors()]
        logger.warning("Request validation failed: %s", error_locs)
        first_msg = "Invalid request payload."
        if exc.errors():
            raw_msg = exc.errors()[0].get("msg")
            if isinstance(raw_msg, str) and raw_msg.strip():
                first_msg = raw_msg.replace("Value error, ", "").strip()
        return JSONResponse(
            status_code=422,
            content={"detail": first_msg},
        )

    @application.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled server error: %s", type(exc).__name__)
        return JSONResponse(
            status_code=500,
            content={"detail": "An internal server error occurred."},
        )

    application.include_router(health.router)
    application.include_router(auth.router)
    application.include_router(analysis.router)
    application.include_router(platform.router)
    application.include_router(certificates.router)
    application.include_router(collaboration.router)
    return application


app = create_app()
