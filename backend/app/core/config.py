"""Application configuration loaded securely from environment variables."""

from __future__ import annotations

import json
from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_PLACEHOLDER_MARKERS = (
    "your-project-ref",
    "your-supabase-",
    "your-ai-provider-",
    "your-openai-",
    "your-gemini-",
    "your-google-",
    "your-password",
)


def _is_real_secret(value: SecretStr | None) -> bool:
    """Return True when a secret is set and does not look like a placeholder."""
    if value is None:
        return False
    raw = value.get_secret_value().strip()
    if not raw:
        return False
    lowered = raw.lower()
    return not any(marker in lowered for marker in _PLACEHOLDER_MARKERS)


def _is_real_url(value: str) -> bool:
    """Return True when a URL starts with http(s) and is not a template value."""
    raw = value.strip()
    if not raw.startswith(("https://", "http://")):
        return False
    lowered = raw.lower()
    return not any(marker in lowered for marker in _PLACEHOLDER_MARKERS)


class Settings(BaseSettings):
    """Strongly typed runtime settings for BriefReady API."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application
    app_name: str = "BriefReady API"
    app_env: Literal["development", "staging", "production", "test"] = "development"
    app_version: str = "0.1.0"
    host: str = "127.0.0.1"
    port: int = Field(default=8000, ge=1, le=65535)
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"

    # CORS
    cors_allowed_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    cors_allow_credentials: bool = False

    # Google Gemini (primary provider - server-side only)
    gemini_api_key: SecretStr | None = None
    gemini_model: str = ""

    # OpenAI (optional alternative provider - server-side only)
    openai_api_key: SecretStr | None = None
    openai_model: str = ""

    # Provider-agnostic AI settings (server-side only)
    ai_provider: str = "unconfigured"
    ai_model: str = ""
    ai_api_key: SecretStr | None = None
    ai_api_base_url: str | None = None
    ai_timeout_seconds: int = Field(default=45, ge=1, le=120)
    ai_max_output_tokens: int = Field(default=4096, ge=512, le=16384)

    # Supabase / PostgreSQL (Phase 4 - server-side secrets must stay backend-only)
    supabase_url: str = ""
    supabase_publishable_key: SecretStr | None = None
    supabase_service_role_key: SecretStr | None = None
    supabase_db_url: SecretStr | None = None
    supabase_jwt_audience: str = "authenticated"
    supabase_jwt_algorithms: str = "ES256,RS256"
    supabase_jwks_cache_ttl_seconds: int = Field(default=600, ge=60, le=3600)

    # Google Calendar OAuth (optional, server-side only; never exposed to frontend)
    google_calendar_client_id: str = ""
    google_calendar_client_secret: SecretStr | None = None
    google_calendar_redirect_uri: str = ""
    calendar_token_encryption_key: SecretStr | None = None
    frontend_base_url: str = "http://localhost:3000"

    # Homepage BriefReady AI Co-Pilot abuse protection (server-side only)
    copilot_rate_limit_per_minute: int = Field(default=12, ge=1, le=200)
    copilot_rate_limit_per_hour: int = Field(default=60, ge=1, le=2000)
    copilot_max_concurrent: int = Field(default=6, ge=1, le=50)
    copilot_max_input_chars: int = Field(default=25000, ge=500, le=50000)

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse comma-separated or JSON-array CORS origins into a clean list."""
        raw = self.cors_allowed_origins.strip()
        if not raw:
            return []
        if raw.startswith("["):
            parsed = json.loads(raw)
            if not isinstance(parsed, list):
                raise ValueError("CORS_ALLOWED_ORIGINS JSON value must be a list.")
            return [str(origin).strip().rstrip("/") for origin in parsed if str(origin).strip()]
        return [origin.strip().rstrip("/") for origin in raw.split(",") if origin.strip()]

    @model_validator(mode="after")
    def validate_cors_security(self) -> "Settings":
        """Reject unsafe wildcard CORS configurations."""
        origins = self.cors_origins_list
        if "*" in origins and self.cors_allow_credentials:
            raise ValueError("CORS_ALLOWED_ORIGINS cannot include '*' when credentials are enabled.")
        if self.app_env == "production" and "*" in origins:
            raise ValueError("CORS_ALLOWED_ORIGINS cannot include '*' in production.")
        return self

    @property
    def effective_ai_provider(self) -> str:
        """Resolve active provider; prefers explicit AI_PROVIDER, then Gemini, then OpenAI."""
        explicit = self.ai_provider.strip().lower()
        if explicit not in ("", "unconfigured", "none"):
            return explicit
        if _is_real_secret(self.gemini_api_key):
            return "gemini"
        if _is_real_secret(self.openai_api_key):
            return "openai"
        return "unconfigured"

    @property
    def effective_ai_api_key(self) -> SecretStr | None:
        """Return the active provider API key without ever exposing it in logs."""
        provider = self.effective_ai_provider
        if provider == "gemini":
            if _is_real_secret(self.gemini_api_key):
                return self.gemini_api_key
            if _is_real_secret(self.ai_api_key):
                return self.ai_api_key
            return None
        if provider == "openai":
            if _is_real_secret(self.openai_api_key):
                return self.openai_api_key
            if _is_real_secret(self.ai_api_key):
                return self.ai_api_key
            return None
        return self.ai_api_key if _is_real_secret(self.ai_api_key) else None

    @property
    def effective_ai_model(self) -> str:
        """Return the configured model name for the active AI provider."""
        provider = self.effective_ai_provider
        if provider == "gemini":
            return self.gemini_model.strip() or self.ai_model.strip()
        if provider == "openai":
            return self.openai_model.strip() or self.ai_model.strip()
        return self.ai_model.strip()

    @property
    def is_ai_configured(self) -> bool:
        """True only when provider, model, and non-placeholder API key are set."""
        provider = self.effective_ai_provider
        return (
            provider not in ("", "unconfigured", "none")
            and bool(self.effective_ai_model)
            and _is_real_secret(self.effective_ai_api_key)
        )

    @property
    def supabase_issuer(self) -> str:
        """Canonical Supabase Auth issuer URL derived from SUPABASE_URL."""
        return f"{self.supabase_url.strip().rstrip('/')}/auth/v1"

    @property
    def supabase_jwks_url(self) -> str:
        """Canonical Supabase Auth public JWKS URL."""
        return f"{self.supabase_issuer}/.well-known/jwks.json"

    @property
    def supabase_jwt_algorithms_list(self) -> list[str]:
        """Strict asymmetric JWT algorithm allowlist (blocks 'none' and symmetric HS256)."""
        allowed = {"ES256", "RS256"}
        parsed = [
            alg.strip().upper()
            for alg in self.supabase_jwt_algorithms.split(",")
            if alg.strip()
        ]
        safe = [alg for alg in parsed if alg in allowed]
        return safe or ["ES256", "RS256"]

    @property
    def is_supabase_auth_configured(self) -> bool:
        """True when a non-placeholder SUPABASE_URL is set for JWKS verification."""
        return _is_real_url(self.supabase_url)

    @property
    def is_supabase_admin_configured(self) -> bool:
        """True only when SUPABASE_URL and backend-only service-role/secret key are set."""
        return _is_real_url(self.supabase_url) and _is_real_secret(self.supabase_service_role_key)

    @property
    def is_supabase_db_configured(self) -> bool:
        """True only when a non-placeholder direct PostgreSQL DB URL is set."""
        return _is_real_secret(self.supabase_db_url)

    @property
    def is_supabase_configured(self) -> bool:
        """True only when Supabase URL and at least one non-placeholder key are set."""
        has_key = _is_real_secret(self.supabase_service_role_key) or _is_real_secret(
            self.supabase_publishable_key
        )
        return _is_real_url(self.supabase_url) and has_key

    @property
    def is_google_calendar_configured(self) -> bool:
        """True only when Google Calendar OAuth credentials and token encryption key are configured."""
        return (
            bool(self.google_calendar_client_id.strip())
            and _is_real_secret(self.google_calendar_client_secret)
            and _is_real_url(self.google_calendar_redirect_uri)
            and _is_real_secret(self.calendar_token_encryption_key)
        )


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance for the running process."""
    return Settings()
