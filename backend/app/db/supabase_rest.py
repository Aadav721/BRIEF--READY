"""Lightweight Supabase PostgREST & Storage HTTP client with strict RLS forwarding.

User-owned reads and writes always forward the caller's verified Supabase Bearer JWT
plus the publishable key so PostgreSQL Row Level Security is enforced on every query.
Optional admin/service-role helpers are used ONLY for backend-only non-forgeable
records (e.g., certificate verification results & audit logs) when configured.
"""

from __future__ import annotations

import logging
from typing import Any
from urllib.parse import quote

import httpx

from app.core.config import Settings

logger = logging.getLogger("briefready.supabase.rest")

_DEFAULT_TIMEOUT = 15.0


class SupabaseRestError(RuntimeError):
    """Safe error raised when a Supabase Data API or Storage call fails."""

    def __init__(self, message: str, *, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


class SupabaseRestClient:
    """Async client targeting Supabase PostgREST (/rest/v1) and Storage (/storage/v1)."""

    def __init__(self, settings: Settings) -> None:
        self._base_url = settings.supabase_url.strip().rstrip("/")
        pub = settings.supabase_publishable_key
        self._publishable_key = pub.get_secret_value().strip() if pub else ""
        svc = settings.supabase_service_role_key
        self._service_role_key = (
            svc.get_secret_value().strip()
            if settings.is_supabase_admin_configured and svc
            else ""
        )

    @property
    def is_configured(self) -> bool:
        return bool(self._base_url) and bool(self._publishable_key)

    @property
    def is_admin_configured(self) -> bool:
        return bool(self._base_url) and bool(self._service_role_key)

    def _headers(
        self,
        *,
        bearer_token: str | None = None,
        use_service_role: bool = False,
        extra: dict[str, str] | None = None,
    ) -> dict[str, str]:
        if use_service_role:
            if not self._service_role_key:
                raise SupabaseRestError(
                    "Backend administrative database credential is not configured.",
                    status_code=503,
                )
            api_key = self._service_role_key
            token = self._service_role_key
        else:
            if not self.is_configured:
                raise SupabaseRestError(
                    "Supabase URL or publishable key is not configured.",
                    status_code=503,
                )
            api_key = self._publishable_key
            token = bearer_token or self._publishable_key

        headers = {
            "apikey": api_key,
            "Authorization": f"Bearer {token}",
            "Accept": "application/json",
        }
        if extra:
            headers.update(extra)
        return headers

    def _map_http_error(self, response: httpx.Response, context: str) -> SupabaseRestError:
        code = response.status_code
        if code == 401:
            return SupabaseRestError("Authentication required or expired.", status_code=401)
        if code == 403:
            return SupabaseRestError("Access denied by security policy.", status_code=403)
        if code == 404:
            return SupabaseRestError("Requested record was not found.", status_code=404)
        if code == 409:
            return SupabaseRestError("A conflicting record already exists.", status_code=409)
        if code in (400, 422):
            try:
                body = response.json()
                msg = body.get("message") if isinstance(body, dict) else None
            except Exception:
                msg = None
            safe = msg.strip()[:240] if isinstance(msg, str) and msg.strip() else "Invalid request."
            if "42501" in str(body if 'body' in locals() else ''):
                return SupabaseRestError("Operation forbidden by security policy.", status_code=403)
            return SupabaseRestError(safe, status_code=400)
        logger.warning("Supabase %s error (status=%d)", context, code)
        return SupabaseRestError("Database service temporarily unavailable.", status_code=502)

    async def request(
        self,
        method: str,
        path: str,
        *,
        bearer_token: str | None = None,
        use_service_role: bool = False,
        params: dict[str, str] | None = None,
        json_body: Any = None,
        prefer: str | None = None,
    ) -> Any:
        extra: dict[str, str] = {}
        if json_body is not None:
            extra["Content-Type"] = "application/json"
        if prefer:
            extra["Prefer"] = prefer
        headers = self._headers(
            bearer_token=bearer_token,
            use_service_role=use_service_role,
            extra=extra,
        )
        url = f"{self._base_url}/rest/v1/{path.lstrip('/')}"
        try:
            async with httpx.AsyncClient(timeout=_DEFAULT_TIMEOUT) as client:
                response = await client.request(
                    method,
                    url,
                    headers=headers,
                    params=params,
                    json=json_body,
                )
        except httpx.HTTPError as exc:
            logger.warning("Supabase REST network failure (type=%s)", type(exc).__name__)
            raise SupabaseRestError("Unable to reach Supabase service.", status_code=503) from exc

        if response.status_code >= 400:
            raise self._map_http_error(response, f"REST {method}")
        if not response.content:
            return None
        try:
            return response.json()
        except Exception:
            return None

    async def upload_storage_object(
        self,
        *,
        bucket: str,
        storage_path: str,
        content: bytes,
        content_type: str,
        bearer_token: str,
    ) -> None:
        safe_path = "/".join(quote(part, safe="") for part in storage_path.split("/"))
        url = f"{self._base_url}/storage/v1/object/{quote(bucket, safe='')}/{safe_path}"
        headers = self._headers(
            bearer_token=bearer_token,
            extra={"Content-Type": content_type, "x-upsert": "false"},
        )
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.post(url, headers=headers, content=content)
        except httpx.HTTPError as exc:
            logger.warning("Supabase Storage upload failure (type=%s)", type(exc).__name__)
            raise SupabaseRestError("Unable to upload file to private storage.", status_code=503) from exc

        if response.status_code >= 400:
            raise self._map_http_error(response, "Storage upload")

    async def create_signed_download_url(
        self,
        *,
        bucket: str,
        storage_path: str,
        bearer_token: str,
        expires_in_seconds: int = 60,
    ) -> str:
        safe_path = "/".join(quote(part, safe="") for part in storage_path.split("/"))
        url = f"{self._base_url}/storage/v1/object/sign/{quote(bucket, safe='')}/{safe_path}"
        headers = self._headers(
            bearer_token=bearer_token,
            extra={"Content-Type": "application/json"},
        )
        try:
            async with httpx.AsyncClient(timeout=_DEFAULT_TIMEOUT) as client:
                response = await client.post(
                    url,
                    headers=headers,
                    json={"expiresIn": max(15, min(expires_in_seconds, 300))},
                )
        except httpx.HTTPError as exc:
            logger.warning("Supabase Storage sign failure (type=%s)", type(exc).__name__)
            raise SupabaseRestError("Unable to generate download link.", status_code=503) from exc

        if response.status_code >= 400:
            raise self._map_http_error(response, "Storage sign")
        data = response.json() if response.content else {}
        signed_rel = data.get("signedURL") if isinstance(data, dict) else None
        if not isinstance(signed_rel, str) or not signed_rel.startswith("/"):
            raise SupabaseRestError("Storage returned an invalid signed URL.", status_code=502)
        return f"{self._base_url}/storage/v1{signed_rel}"

    async def delete_storage_object(
        self,
        *,
        bucket: str,
        storage_path: str,
        bearer_token: str,
    ) -> None:
        safe_path = "/".join(quote(part, safe="") for part in storage_path.split("/"))
        url = f"{self._base_url}/storage/v1/object/{quote(bucket, safe='')}/{safe_path}"
        headers = self._headers(bearer_token=bearer_token)
        try:
            async with httpx.AsyncClient(timeout=_DEFAULT_TIMEOUT) as client:
                response = await client.delete(url, headers=headers)
        except httpx.HTTPError as exc:
            logger.warning("Supabase Storage delete failure (type=%s)", type(exc).__name__)
            raise SupabaseRestError("Unable to delete stored file.", status_code=503) from exc

        if response.status_code not in (200, 204, 404):
            raise self._map_http_error(response, "Storage delete")

    async def download_storage_object(
        self,
        *,
        bucket: str,
        storage_path: str,
        bearer_token: str,
        max_bytes: int = 5 * 1024 * 1024,
    ) -> bytes:
        """Download a private Storage object strictly under the caller's JWT (RLS enforced)."""
        safe_path = "/".join(quote(part, safe="") for part in storage_path.split("/"))
        url = f"{self._base_url}/storage/v1/object/authenticated/{quote(bucket, safe='')}/{safe_path}"
        headers = self._headers(bearer_token=bearer_token)
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                response = await client.get(url, headers=headers)
        except httpx.HTTPError as exc:
            logger.warning("Supabase Storage download failure (type=%s)", type(exc).__name__)
            raise SupabaseRestError("Unable to read stored file.", status_code=503) from exc
        if response.status_code >= 400:
            raise self._map_http_error(response, "Storage download")
        return response.content[: max_bytes + 1]
