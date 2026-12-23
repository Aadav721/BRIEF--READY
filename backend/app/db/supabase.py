"""Supabase / PostgreSQL configuration boundary prepared for Phase 4.

No database tables, credentials, or live connections are created in Phase 1.
Service-role credentials MUST stay exclusively on the backend.
"""

from __future__ import annotations

from typing import Any, Literal

from app.core.config import Settings

PLANNED_ENTITIES: tuple[str, ...] = (
    "users",
    "project_requests",
    "project_briefs",
    "confirmed_requirements",
    "unclear_requirements",
    "missing_requirements",
    "clarification_questions",
)

DatabaseStatus = Literal["unconfigured", "configured_not_connected"]


class DatabaseNotConfiguredError(RuntimeError):
    """Raised when database access is requested before Phase 4 Supabase integration."""


class SupabaseClientManager:
    """Centralizes future Supabase client initialization and status reporting."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    @property
    def is_configured(self) -> bool:
        """True only when non-placeholder Supabase settings are supplied."""
        return self._settings.is_supabase_configured

    def status(self) -> DatabaseStatus:
        """Accurately report that Phase 1 does not open a live Supabase connection."""
        if not self.is_configured:
            return "unconfigured"
        return "configured_not_connected"

    def get_client(self) -> Any:
        """Return a Supabase client once Phase 4 integration is implemented."""
        raise DatabaseNotConfiguredError(
            "Supabase database integration is prepared but not yet implemented (Phase 4)."
        )
