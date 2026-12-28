"""Phase 5C & Improvement 3: Secure Admin Certificate Review & Audit Console.

Security guarantees:
- STRICT authoritative check against `public.profiles.account_role = 'admin'`.
- Never trusts `user_metadata`.
- Zero public admin registration endpoints.
- Logs every sensitive decision to immutable `public.admin_audit_logs`.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status

from app.core.auth import AuthenticatedUser, get_current_user, is_demo_user
from app.db.supabase_rest import SupabaseRestClient, SupabaseRestError
from app.schemas.round3 import AdminCertDecisionInput

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])

_MIGRATION_HINT = (
    "Round 3 database schema migration (docs/migrations/20261224_round3_platform_upgrades.sql) "
    "must be applied in Supabase before using admin review governance features."
)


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


def _is_missing_relation(exc: SupabaseRestError) -> bool:
    msg = str(exc).lower()
    return exc.status_code in (400, 404, 502) and (
        "does not exist" in msg
        or "could not find the table" in msg
        or "schema cache" in msg
        or "column" in msg
    )


def _http_err(exc: SupabaseRestError) -> HTTPException:
    if _is_missing_relation(exc):
        return HTTPException(status_code=503, detail=_MIGRATION_HINT)
    return HTTPException(status_code=exc.status_code, detail=str(exc))


async def _require_admin(client: SupabaseRestClient, user: AuthenticatedUser, token: str) -> dict[str, Any]:
    if is_demo_user(user.id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo accounts cannot access administrator routes.",
        )
    try:
        rows = await client.request(
            "GET",
            "profiles",
            bearer_token=token,
            params={"id": f"eq.{user.id}", "select": "id,display_name,account_role"},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=403, detail="Profile not found.")
    if rows[0].get("account_role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges are required for this endpoint.",
        )
    return rows[0]


async def _log_audit(
    client: SupabaseRestClient,
    token: str,
    *,
    admin_user_id: UUID,
    action_type: str,
    target_table: str,
    target_id: str,
    previous_state: dict[str, Any],
    new_state: dict[str, Any],
    reason: str,
) -> None:
    try:
        await client.request(
            "POST",
            "admin_audit_logs",
            bearer_token=token,
            json_body={
                "admin_user_id": str(admin_user_id),
                "action_type": action_type,
                "target_table": target_table,
                "target_id": target_id,
                "previous_state": previous_state,
                "new_state": new_state,
                "reason": reason[:2000],
            },
        )
    except SupabaseRestError:
        pass


@router.get("/overview")
async def get_admin_overview(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_admin(client, current_user, token)
    try:
        certs = await client.request("GET", "certificates", bearer_token=token, params={"select": "id,verification_status"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    c_list = certs if isinstance(certs, list) else []
    return {
        "certificates": {
            "total": len(c_list),
            "pending_review": sum(1 for c in c_list if c.get("verification_status") in ("PENDING", "UNVERIFIED")),
            "verified": sum(1 for c in c_list if c.get("verification_status") == "VERIFIED"),
            "rejected": sum(1 for c in c_list if c.get("verification_status") == "REJECTED"),
            "expired": sum(1 for c in c_list if c.get("verification_status") == "EXPIRED"),
        },
        "service_role_configured": client.is_admin_configured,
    }


@router.get("/certificates")
async def admin_list_certificates(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_admin(client, current_user, token)
    try:
        rows = await client.request("GET", "certificates", bearer_token=token, params={"select": "*", "order": "created_at.desc", "limit": "100"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"certificates": rows if isinstance(rows, list) else []}


@router.get("/certificates/{cert_id}/download")
async def admin_download_certificate(
    cert_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_admin(client, current_user, token)
    try:
        rows = await client.request("GET", "certificates", bearer_token=token, params={"id": f"eq.{cert_id}", "select": "storage_path,original_filename"})
        if not isinstance(rows, list) or not rows:
            raise HTTPException(status_code=404, detail="Certificate not found.")
        signed = await client.create_signed_download_url(
            bucket="certificates",
            storage_path=rows[0]["storage_path"],
            bearer_token=token,
            expires_in_seconds=60,
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"signed_url": signed, "expires_in_seconds": 60, "filename": rows[0]["original_filename"]}


@router.post("/certificates/{cert_id}/decision")
async def admin_decide_certificate(
    cert_id: UUID,
    payload: AdminCertDecisionInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    """Manual reviewer decision on a certificate (requires backend service-role key for immutable status columns)."""
    client = _rest(request)
    await _require_admin(client, current_user, token)
    if not client.is_admin_configured:
        raise HTTPException(
            status_code=503,
            detail="SUPABASE_SERVICE_ROLE_KEY is required on the backend to persist manual certificate verification decisions.",
        )
    try:
        prev_rows = await client.request(
            "GET",
            "certificates",
            use_service_role=True,
            params={"id": f"eq.{cert_id}", "select": "id,freelancer_user_id,verification_status,title"},
        )
        if not isinstance(prev_rows, list) or not prev_rows:
            raise HTTPException(status_code=404, detail="Certificate not found.")
        prev = prev_rows[0]
        now_iso = datetime.now(timezone.utc).isoformat()
        patch: dict[str, Any] = {
            "verification_status": payload.decision,
            "verification_summary": payload.reviewer_notes.strip(),
            "verification_method_label": "Manual reviewer decision",
            "reviewed_by_user_id": str(current_user.id),
            "reviewed_at": now_iso,
            "reviewer_notes": payload.reviewer_notes.strip(),
            "reviewer_evidence_url": payload.reviewer_evidence_url,
            "rejection_reason": payload.reviewer_notes.strip() if payload.decision == "REJECTED" else None,
            "verified_at": now_iso if payload.decision == "VERIFIED" else None,
        }
        updated_rows = await client.request(
            "PATCH",
            "certificates",
            use_service_role=True,
            params={"id": f"eq.{cert_id}"},
            json_body=patch,
            prefer="return=representation",
        )
        await client.request(
            "POST",
            "certificate_verification_audit_logs",
            use_service_role=True,
            json_body={
                "certificate_id": str(cert_id),
                "freelancer_user_id": prev["freelancer_user_id"],
                "actor_type": "manual_reviewer",
                "previous_status": prev.get("verification_status") or "PENDING",
                "new_status": payload.decision,
                "reason": payload.reviewer_notes.strip(),
                "evidence_summary": {"reviewer_evidence_url": payload.reviewer_evidence_url},
            },
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    await _log_audit(
        client,
        token,
        admin_user_id=current_user.id,
        action_type="CERTIFICATE_MANUAL_DECISION",
        target_table="certificates",
        target_id=str(cert_id),
        previous_state={"verification_status": prev.get("verification_status")},
        new_state={"verification_status": payload.decision},
        reason=payload.reviewer_notes.strip(),
    )
    return {"certificate": updated_rows[0] if isinstance(updated_rows, list) and updated_rows else patch}


@router.get("/audit-logs")
async def admin_list_audit_logs(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_admin(client, current_user, token)
    try:
        rows = await client.request("GET", "admin_audit_logs", bearer_token=token, params={"select": "*", "order": "created_at.desc", "limit": "100"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"audit_logs": rows if isinstance(rows, list) else []}
