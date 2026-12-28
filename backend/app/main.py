"""FastAPI application entrypoint for BriefReady API."""

from __future__ import annotations

import logging
import os
import sys
import time
from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.routes import (
    admin,
    analysis,
    auth,
    calendar,
    certificates,
    collaboration,
    copilot,
    execution,
    health,
    platform,
    trust,
)
from app.core.config import Settings, get_settings
from app.core.logging_config import configure_logging
from app.db.supabase import SupabaseClientManager

logger = logging.getLogger("briefready.api")
_MODULE_IMPORT_STARTED = time.perf_counter()


def _emit_startup_stage(stage: str, **details: object) -> None:
    """Emit a flushed, secret-free startup diagnostic line to stderr for hosting logs."""
    safe_fields = " ".join(f"{k}={v}" for k, v in details.items())
    line = f"[briefready-startup] stage={stage}"
    if safe_fields:
        line = f"{line} {safe_fields}"
    print(line, file=sys.stderr, flush=True)


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build and configure the FastAPI application instance."""
    t0 = time.perf_counter()
    _emit_startup_stage("load_settings")
    try:
        active_settings = settings or get_settings()
    except Exception as exc:
        _emit_startup_stage("config_error", error_type=type(exc).__name__)
        raise

    configure_logging(active_settings.log_level)
    _emit_startup_stage(
        "configure_app",
        env=active_settings.app_env,
        port_env_set=bool(os.environ.get("PORT", "").strip()),
        cors_origin_count=len(active_settings.cors_origins_list),
    )

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        lifespan_t0 = time.perf_counter()
        _emit_startup_stage("lifespan_enter")
        db_manager = SupabaseClientManager(active_settings)
        provider_name = active_settings.effective_ai_provider
        if provider_name not in ("", "unconfigured", "none", "gemini", "openai"):
            ai_status = "unsupported configuration"
        elif active_settings.is_ai_configured:
            ai_status = f"{provider_name} configured (model={active_settings.effective_ai_model})"
        else:
            ai_status = "not configured"

        logger.info(
            "Starting %s v%s (env=%s, ai=%s, database=%s, supabase_auth=%s)",
            active_settings.app_name,
            active_settings.app_version,
            active_settings.app_env,
            ai_status,
            db_manager.status(),
            active_settings.is_supabase_auth_configured,
        )
        _emit_startup_stage(
            "lifespan_ready",
            ai_provider=provider_name,
            ai_configured=active_settings.is_ai_configured,
            supabase_auth=active_settings.is_supabase_auth_configured,
            database=db_manager.status(),
            duration_ms=int((time.perf_counter() - lifespan_t0) * 1000),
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
    application.include_router(copilot.router)
    application.include_router(execution.router)
    application.include_router(trust.router)
    application.include_router(admin.router)
    application.include_router(calendar.router)
    _emit_startup_stage(
        "app_ready",
        routes=len(application.routes),
        duration_ms=int((time.perf_counter() - t0) * 1000),
        import_elapsed_ms=int((time.perf_counter() - _MODULE_IMPORT_STARTED) * 1000),
    )
    return application


app = create_app()
