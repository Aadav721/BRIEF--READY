"""Phase 5B: External Calendar Integration (Google Calendar OAuth 2.0 + universal .ics export).

Security guarantees:
- Universal RFC 5545 `.ics` download works immediately for authorized meeting parties
  without requiring Google OAuth credentials.
- Google Calendar OAuth tokens are encrypted at rest with Fernet (using
  `CALENDAR_TOKEN_ENCRYPTION_KEY`) and stored strictly inside `private.calendar_oauth_tokens`
  (zero PostgREST/frontend exposure).
- CSRF state is HMAC-SHA256 signed with expiration.
- Never invents credentials or fakes synced event IDs when Google OAuth is unconfigured.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlencode
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from fastapi.responses import RedirectResponse, Response

from app.core.auth import AuthenticatedUser, get_current_user, is_demo_user
from app.core.config import Settings
from app.db.supabase_rest import SupabaseRestClient, SupabaseRestError

router = APIRouter(prefix="/api/v1/calendar", tags=["calendar"])

_GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
_GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
_GOOGLE_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events"
_GOOGLE_EVENTS_BASE = "https://www.googleapis.com/calendar/v3/calendars/primary/events"


def _rest(request: Request) -> SupabaseRestClient:
    return SupabaseRestClient(request.app.state.settings)


def _bearer(authorization: str | None = Header(default=None)) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return authorization.split(" ", 1)[1].strip()


def _sign_state(settings: Settings, user_id: str, return_path: str) -> str:
    secret = settings.calendar_token_encryption_key.get_secret_value().encode("utf-8")  # type: ignore[union-attr]
    payload = {"uid": user_id, "ret": return_path, "exp": int(time.time()) + 600, "nonce": secrets.token_hex(8)}
    raw = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8")).decode("ascii")
    sig = hmac.new(secret, raw.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{raw}.{sig}"


def _verify_state(settings: Settings, state: str) -> dict[str, Any]:
    if "." not in state or not settings.calendar_token_encryption_key:
        raise HTTPException(status_code=400, detail="Invalid OAuth state.")
    raw, sig = state.rsplit(".", 1)
    secret = settings.calendar_token_encryption_key.get_secret_value().encode("utf-8")
    expected = hmac.new(secret, raw.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        raise HTTPException(status_code=400, detail="Invalid OAuth state signature.")
    try:
        data = json.loads(base64.urlsafe_b64decode(raw.encode("ascii")).decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Malformed OAuth state.") from exc
    if int(data.get("exp") or 0) < int(time.time()):
        raise HTTPException(status_code=400, detail="OAuth state expired. Please try connecting again.")
    return data


def _encrypt_token(settings: Settings, raw_token: str) -> str:
    # Deterministic SHA-256 key derivation into URL-safe base64 Fernet key (no external secret printed).
    from cryptography.fernet import Fernet

    raw_key = settings.calendar_token_encryption_key.get_secret_value().encode("utf-8")  # type: ignore[union-attr]
    fernet_key = base64.urlsafe_b64encode(hashlib.sha256(raw_key).digest())
    return Fernet(fernet_key).encrypt(raw_token.encode("utf-8")).decode("ascii")


def _safe_ics_escape(val: str) -> str:
    return (
        val.replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\r\n", "\\n")
        .replace("\n", "\\n")
    )


def _fmt_ics_dt(iso_str: str) -> str:
    dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00")).astimezone(timezone.utc)
    return dt.strftime("%Y%m%dT%H%M%SZ")


@router.get("/status")
async def get_calendar_status(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    settings: Settings = request.app.state.settings
    client = _rest(request)
    connected = False
    account_email = ""
    last_synced_at = None
    migration_required = False
    try:
        rows = await client.request(
            "GET",
            "user_calendar_integrations",
            bearer_token=token,
            params={"user_id": f"eq.{current_user.id}", "provider": "eq.google", "select": "is_connected,account_email,last_synced_at"},
        )
        if isinstance(rows, list) and rows:
            connected = bool(rows[0].get("is_connected"))
            account_email = rows[0].get("account_email") or ""
            last_synced_at = rows[0].get("last_synced_at")
    except SupabaseRestError as exc:
        msg = str(exc).lower()
        if "does not exist" in msg or "could not find the table" in msg or "schema cache" in msg:
            migration_required = True
    return {
        "google_oauth_configured": settings.is_google_calendar_configured,
        "ics_export_available": True,
        "connected": connected,
        "account_email": account_email,
        "last_synced_at": last_synced_at,
        "migration_required": migration_required,
        "setup_hint": (
            None
            if settings.is_google_calendar_configured
            else "One-click Add to Google Calendar links and universal .ics exports work on every meeting right now."
        ),
    }


@router.get("/google/connect")
async def start_google_calendar_connect(
    request: Request,
    return_path: str = Query(default="/client/meetings", max_length=120),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    if is_demo_user(current_user.id):
        raise HTTPException(
            status_code=403,
            detail="External Google Calendar linking is disabled in the public demo workspace. Universal .ics export remains available.",
        )
    settings: Settings = request.app.state.settings
    if not settings.is_google_calendar_configured:
        raise HTTPException(
            status_code=503,
            detail="Google Calendar OAuth is not configured on the backend. Use universal .ics export or configure Google Cloud OAuth credentials.",
        )
    safe_ret = return_path if return_path in ("/client/meetings", "/freelancer/meetings") else "/client/meetings"
    state = _sign_state(settings, str(current_user.id), safe_ret)
    params = {
        "client_id": settings.google_calendar_client_id.strip(),
        "redirect_uri": settings.google_calendar_redirect_uri.strip(),
        "response_type": "code",
        "scope": _GOOGLE_CALENDAR_SCOPE,
        "access_type": "offline",
        "prompt": "consent",
        "state": state,
    }
    return {"auth_url": f"{_GOOGLE_AUTH_URL}?{urlencode(params)}"}


@router.get("/google/callback")
async def google_calendar_callback(
    request: Request,
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
) -> RedirectResponse:
    settings: Settings = request.app.state.settings
    base_fe = settings.frontend_base_url.rstrip("/")
    if error or not code or not state:
        return RedirectResponse(url=f"{base_fe}/client/meetings?calendar=cancelled", status_code=307)
    if not settings.is_google_calendar_configured:
        return RedirectResponse(url=f"{base_fe}/client/meetings?calendar=unconfigured", status_code=307)
    state_data = _verify_state(settings, state)
    safe_ret = state_data.get("ret") if state_data.get("ret") in ("/client/meetings", "/freelancer/meetings") else "/client/meetings"
    client = _rest(request)
    if not client.is_admin_configured:
        return RedirectResponse(url=f"{base_fe}{safe_ret}?calendar=service_role_required", status_code=307)

    try:
        async with httpx.AsyncClient(timeout=15.0) as http:
            tok_resp = await http.post(
                _GOOGLE_TOKEN_URL,
                data={
                    "code": code,
                    "client_id": settings.google_calendar_client_id.strip(),
                    "client_secret": settings.google_calendar_client_secret.get_secret_value().strip(),  # type: ignore[union-attr]
                    "redirect_uri": settings.google_calendar_redirect_uri.strip(),
                    "grant_type": "authorization_code",
                },
            )
        if tok_resp.status_code >= 400:
            return RedirectResponse(url=f"{base_fe}{safe_ret}?calendar=token_error", status_code=307)
        tok_data = tok_resp.json()
        access_tok = str(tok_data.get("access_token") or "")
        refresh_tok = tok_data.get("refresh_token")
        if not access_tok:
            return RedirectResponse(url=f"{base_fe}{safe_ret}?calendar=token_error", status_code=307)

        enc_access = _encrypt_token(settings, access_tok)
        enc_refresh = _encrypt_token(settings, str(refresh_tok)) if refresh_tok else None

        await client.request(
            "POST",
            "rpc/store_calendar_oauth_token",
            use_service_role=True,
            json_body={
                "p_user_id": state_data["uid"],
                "p_provider": "google",
                "p_encrypted_access_token": enc_access,
                "p_encrypted_refresh_token": enc_refresh,
                "p_scope": str(tok_data.get("scope") or _GOOGLE_CALENDAR_SCOPE),
                "p_account_email": "",
            },
        )
    except SupabaseRestError as exc:
        msg = str(exc).lower()
        if "does not exist" in msg or "could not find the function" in msg or "schema cache" in msg:
            return RedirectResponse(url=f"{base_fe}{safe_ret}?calendar=migration_required", status_code=307)
        return RedirectResponse(url=f"{base_fe}{safe_ret}?calendar=error", status_code=307)
    except Exception:
        return RedirectResponse(url=f"{base_fe}{safe_ret}?calendar=error", status_code=307)

    return RedirectResponse(url=f"{base_fe}{safe_ret}?calendar=connected", status_code=307)


@router.delete("/google/disconnect")
async def disconnect_google_calendar(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    try:
        await client.request(
            "DELETE",
            "user_calendar_integrations",
            bearer_token=token,
            params={"user_id": f"eq.{current_user.id}", "provider": "eq.google"},
        )
    except SupabaseRestError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    return {"disconnected": True}


@router.get("/meetings/{meeting_id}.ics")
async def download_meeting_ics(
    meeting_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> Response:
    """Universal RFC 5545 .ics calendar export (strictly RLS party-scoped)."""
    client = _rest(request)
    try:
        rows = await client.request(
            "GET",
            "project_meetings",
            bearer_token=token,
            params={"id": f"eq.{meeting_id}", "select": "id,title,agenda,start_at,end_at,timezone,meeting_url,location,status"},
        )
    except SupabaseRestError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=404, detail="Meeting not found.")
    m = rows[0]
    ics_lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//BriefReady//Project Meetings//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "BEGIN:VEVENT",
        f"UID:{m['id']}@briefready.app",
        f"DTSTAMP:{_fmt_ics_dt(datetime.now(timezone.utc).isoformat())}",
        f"DTSTART:{_fmt_ics_dt(m['start_at'])}",
        f"DTEND:{_fmt_ics_dt(m['end_at'])}",
        f"SUMMARY:{_safe_ics_escape(str(m.get('title') or 'BriefReady Meeting'))}",
        f"DESCRIPTION:{_safe_ics_escape(str(m.get('agenda') or ''))}",
    ]
    if m.get("location") or m.get("meeting_url"):
        loc = str(m.get("meeting_url") or m.get("location"))
        ics_lines.append(f"LOCATION:{_safe_ics_escape(loc)}")
    ics_lines.extend(["END:VEVENT", "END:VCALENDAR", ""])
    return Response(
        content="\r\n".join(ics_lines),
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="briefready-meeting-{meeting_id}.ics"'},
    )
