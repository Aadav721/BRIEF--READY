"""Supabase JWKS JWT verification and FastAPI auth dependency (Phase 4.4)."""

from __future__ import annotations

import logging
import threading
import time
from typing import Any, Callable, Literal
from uuid import UUID

import httpx
import jwt
from fastapi import Header, HTTPException, Request, status
from pydantic import BaseModel

from app.core.config import Settings

logger = logging.getLogger("briefready.auth")

_ALLOWED_ASYMMETRIC_ALGS = frozenset({"ES256", "RS256"})
_REFRESH_COOLDOWN_SECONDS = 60.0
_JWKS_TIMEOUT_SECONDS = 5.0
_JWT_LEEWAY_SECONDS = 10

# Non-secret UUIDs of the two designated shared public demo accounts.
DEMO_USER_IDS = frozenset(
    {
        UUID("d5dd6c27-b913-41f9-aa7f-9df65457118b"),  # Public Demo Client
        UUID("e606cc45-9ce1-4726-b2d1-802437eeeea5"),  # Public Demo Freelancer
    }
)


def is_demo_user(user_id: UUID | str | None) -> bool:
    """Return True strictly for the designated shared public demo identities."""
    if user_id is None:
        return False
    try:
        uid = user_id if isinstance(user_id, UUID) else UUID(str(user_id))
    except (ValueError, TypeError):
        return False
    return uid in DEMO_USER_IDS


class AuthenticatedUser(BaseModel):
    """Verified identity derived strictly from a Supabase Auth access JWT."""

    id: UUID
    email: str | None = None
    role: Literal["authenticated"] = "authenticated"
    session_id: str | None = None


class AuthNotConfiguredError(RuntimeError):
    """Raised when SUPABASE_URL is absent or still a placeholder."""


class AuthUnavailableError(RuntimeError):
    """Raised when JWKS signing keys cannot be retrieved and no cache exists."""


class JWTVerificationError(RuntimeError):
    """Raised when a bearer token fails header, signature, or claim validation."""


def _fetch_jwks_http(url: str) -> dict[str, Any]:
    """Fetch public JWKS JSON from Supabase Auth with a bounded timeout."""
    with httpx.Client(timeout=_JWKS_TIMEOUT_SECONDS) as client:
        response = client.get(url, headers={"Accept": "application/json"})
        response.raise_for_status()
        payload = response.json()
    if not isinstance(payload, dict) or not isinstance(payload.get("keys"), list):
        raise AuthUnavailableError("Invalid JWKS response structure.")
    return payload


class SupabaseJWTVerifier:
    """Thread-safe local ES256/RS256 JWT verifier with cooldown-gated JWKS refresh."""

    def __init__(
        self,
        *,
        jwks_url: str,
        issuer: str,
        audience: str = "authenticated",
        algorithms: list[str] | None = None,
        cache_ttl_seconds: int = 600,
        refresh_cooldown_seconds: float = _REFRESH_COOLDOWN_SECONDS,
        jwks_fetcher: Callable[[str], dict[str, Any]] | None = None,
        clock: Callable[[], float] | None = None,
    ) -> None:
        self._jwks_url = jwks_url
        self._issuer = issuer
        self._audience = audience
        chosen = [a.upper() for a in (algorithms or ["ES256", "RS256"])]
        safe = [a for a in chosen if a in _ALLOWED_ASYMMETRIC_ALGS]
        if not safe:
            raise ValueError("JWT algorithms must include at least one of ES256 or RS256.")
        self._allowed_algorithms = frozenset(safe)
        self._cache_ttl = float(cache_ttl_seconds)
        self._refresh_cooldown = float(refresh_cooldown_seconds)
        self._jwks_fetcher = jwks_fetcher or _fetch_jwks_http
        self._clock = clock or time.monotonic

        self._lock = threading.Lock()
        self._keys_by_kid: dict[str, Any] = {}
        self._cache_expires_at: float = 0.0
        self._last_refresh_at: float = -1e9

    def _load_jwks(self, *, force: bool = False) -> None:
        """Load or refresh JWKS keys under lock while enforcing refresh cooldown."""
        now = self._clock()
        if not force and self._keys_by_kid and now < self._cache_expires_at:
            return
        if not self._keys_by_kid and (now - self._last_refresh_at) < self._refresh_cooldown:
            raise AuthUnavailableError("Authentication service is temporarily unavailable.")
        if force and (now - self._last_refresh_at) < self._refresh_cooldown:
            return

        try:
            data = self._jwks_fetcher(self._jwks_url)
            jwk_set = jwt.PyJWKSet.from_dict(data)
        except Exception as exc:
            logger.warning("JWKS fetch failed (type=%s)", type(exc).__name__)
            self._last_refresh_at = now
            if not self._keys_by_kid:
                raise AuthUnavailableError(
                    "Authentication service is temporarily unavailable."
                ) from exc
            return

        new_keys: dict[str, Any] = {}
        for jwk in jwk_set.keys:
            kid = getattr(jwk, "key_id", None)
            if isinstance(kid, str) and kid.strip():
                new_keys[kid.strip()] = jwk.key

        if not new_keys:
            logger.warning("JWKS response contained no usable signing keys.")
            self._last_refresh_at = now
            if not self._keys_by_kid:
                raise AuthUnavailableError("Authentication service is temporarily unavailable.")
            return

        self._keys_by_kid = new_keys
        self._cache_expires_at = now + self._cache_ttl
        self._last_refresh_at = now

    def _get_signing_key(self, kid: str) -> Any:
        with self._lock:
            now = self._clock()
            if not self._keys_by_kid or now >= self._cache_expires_at:
                self._load_jwks(force=False)
            key = self._keys_by_kid.get(kid)
            if key is not None:
                return key

            # Unknown kid: attempt at most one cooldown-gated refresh (DoS protection).
            self._load_jwks(force=True)
            key = self._keys_by_kid.get(kid)
            if key is None:
                raise JWTVerificationError("Unknown token signing key.")
            return key

    def verify_token(self, token: str) -> AuthenticatedUser:
        """Verify JWT header, signature, issuer, audience, expiry, role, and subject."""
        if not token or any(ch.isspace() for ch in token):
            raise JWTVerificationError("Malformed bearer token.")

        try:
            header = jwt.get_unverified_header(token)
        except jwt.PyJWTError as exc:
            raise JWTVerificationError("Malformed token header.") from exc

        alg = header.get("alg")
        if not isinstance(alg, str) or alg.upper() not in self._allowed_algorithms:
            raise JWTVerificationError("Unsupported token signing algorithm.")
        alg_upper = alg.upper()

        kid = header.get("kid")
        if not isinstance(kid, str) or not kid.strip():
            raise JWTVerificationError("Missing token key identifier.")

        signing_key = self._get_signing_key(kid.strip())

        try:
            claims = jwt.decode(
                token,
                signing_key,
                algorithms=[alg_upper],
                issuer=self._issuer,
                audience=self._audience,
                leeway=_JWT_LEEWAY_SECONDS,
                options={
                    "require": ["exp", "iss", "aud", "sub"],
                    "verify_signature": True,
                    "verify_exp": True,
                    "verify_iss": True,
                    "verify_aud": True,
                },
            )
        except jwt.PyJWTError as exc:
            raise JWTVerificationError("Invalid or expired token.") from exc

        if claims.get("is_anonymous") is True:
            raise JWTVerificationError("Anonymous sessions are not permitted.")

        if claims.get("role") != "authenticated":
            raise JWTVerificationError("Token role is not authorized.")

        raw_sub = claims.get("sub")
        try:
            user_id = UUID(str(raw_sub))
        except (ValueError, TypeError) as exc:
            raise JWTVerificationError("Invalid token subject claim.") from exc

        raw_email = claims.get("email")
        email = raw_email.strip() if isinstance(raw_email, str) and raw_email.strip() else None
        raw_sid = claims.get("session_id")
        session_id = raw_sid.strip() if isinstance(raw_sid, str) and raw_sid.strip() else None

        return AuthenticatedUser(
            id=user_id,
            email=email,
            role="authenticated",
            session_id=session_id,
        )


def get_jwt_verifier(request: Request) -> SupabaseJWTVerifier:
    """Return a per-app cached JWT verifier built from runtime settings."""
    existing = getattr(request.app.state, "jwt_verifier", None)
    if existing is not None:
        return existing

    settings: Settings = request.app.state.settings
    if not settings.is_supabase_auth_configured:
        raise AuthNotConfiguredError(
            "Supabase authentication is not configured on the backend (set SUPABASE_URL)."
        )

    verifier = SupabaseJWTVerifier(
        jwks_url=settings.supabase_jwks_url,
        issuer=settings.supabase_issuer,
        audience=settings.supabase_jwt_audience,
        algorithms=settings.supabase_jwt_algorithms_list,
        cache_ttl_seconds=settings.supabase_jwks_cache_ttl_seconds,
    )
    request.app.state.jwt_verifier = verifier
    return verifier


def _extract_bearer_token(authorization: str | None) -> str:
    if not authorization:
        raise JWTVerificationError("Authentication required.")
    parts = authorization.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        raise JWTVerificationError("Authorization header must use Bearer scheme.")
    token = parts[1].strip()
    if not token or any(ch.isspace() for ch in token):
        raise JWTVerificationError("Malformed bearer token.")
    return token


def get_current_user(
    request: Request,
    authorization: str | None = Header(default=None),
) -> AuthenticatedUser:
    """FastAPI dependency enforcing a verified Supabase Bearer JWT."""
    try:
        token = _extract_bearer_token(authorization)
        verifier = get_jwt_verifier(request)
        return verifier.verify_token(token)
    except (AuthNotConfiguredError, AuthUnavailableError) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except JWTVerificationError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
