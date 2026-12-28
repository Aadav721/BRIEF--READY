"""Client-Freelancer Platform REST API routes (strict RLS JWT forwarding).

Every route requires a verified Supabase Bearer JWT (`get_current_user`), reads
authoritative roles from `public.profiles.account_role` (never `user_metadata`),
and forwards the caller's JWT to Supabase PostgREST / Storage so PostgreSQL RLS
is enforced on every single operation.
"""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from typing import Any
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Header, HTTPException, Query, Request, UploadFile, status

from app.core.auth import AuthenticatedUser, get_current_user
from app.db.supabase_rest import SupabaseRestClient, SupabaseRestError
from app.schemas.platform import (
    ApproveProjectBriefInput,
    ClientProfileInput,
    ClientProjectInput,
    ClientProjectUpdateInput,
    FreelancerAcceptOpportunityInput,
    FreelancerInvitationResponseInput,
    FreelancerProfileInput,
    FreelancerProgressUpdateInput,
    FreelancerSelectionInput,
    PlatformIdentityResponse,
    ProjectMessageInput,
    ProjectSubmissionInput,
    ProjectSubmissionReviewInput,
    RoleSelectionRequest,
    TechnicalProposalInput,
    TechnicalProposalReviewInput,
)
from app.services.certificates.verifier import (
    MAX_PROJECT_DOC_BYTES,
    detect_project_doc_mime,
    sanitize_filename,
)

router = APIRouter(prefix="/api/v1/platform", tags=["platform"])


def _get_rest_client(request: Request) -> SupabaseRestClient:
    return SupabaseRestClient(request.app.state.settings)


def _bearer_token(authorization: str | None = Header(default=None)) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return authorization.split(" ", 1)[1].strip()


def _http_from_supabase(exc: SupabaseRestError) -> HTTPException:
    return HTTPException(status_code=exc.status_code, detail=str(exc))


async def _fetch_profile_row(
    client: SupabaseRestClient,
    user_id: UUID,
    token: str,
) -> dict[str, Any]:
    try:
        rows = await client.request(
            "GET",
            "profiles",
            bearer_token=token,
            params={
                "id": f"eq.{user_id}",
                "select": "id,display_name,avatar_url,account_role,identity_verification_status",
            },
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profile record not found for authenticated user.",
        )
    return rows[0]


async def _require_role(
    client: SupabaseRestClient,
    user: AuthenticatedUser,
    token: str,
    required_role: str,
) -> dict[str, Any]:
    profile = await _fetch_profile_row(client, user.id, token)
    role = profile.get("account_role")
    if role != required_role:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"This action requires a {required_role} account.",
        )
    return profile


@router.get("/me", response_model=PlatformIdentityResponse)
async def get_platform_identity(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> PlatformIdentityResponse:
    client = _get_rest_client(request)
    profile = await _fetch_profile_row(client, current_user.id, token)
    return PlatformIdentityResponse(
        id=current_user.id,
        email=current_user.email,
        display_name=profile.get("display_name") or "",
        avatar_url=profile.get("avatar_url"),
        account_role=profile.get("account_role"),
        identity_verification_status=profile.get("identity_verification_status") or "UNVERIFIED",
        admin_verification_persistence_enabled=client.is_admin_configured,
    )


@router.post("/role", response_model=PlatformIdentityResponse)
async def select_account_role(
    payload: RoleSelectionRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> PlatformIdentityResponse:
    """Assign account_role ONCE during onboarding (immutable thereafter by DB trigger)."""
    client = _get_rest_client(request)
    existing = await _fetch_profile_row(client, current_user.id, token)
    if existing.get("account_role") is not None:
        if existing.get("account_role") == payload.account_role:
            return PlatformIdentityResponse(
                id=current_user.id,
                email=current_user.email,
                display_name=existing.get("display_name") or "",
                avatar_url=existing.get("avatar_url"),
                account_role=existing.get("account_role"),
                identity_verification_status=existing.get("identity_verification_status") or "UNVERIFIED",
                admin_verification_persistence_enabled=client.is_admin_configured,
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Account role has already been set and cannot be changed.",
        )

    try:
        rows = await client.request(
            "PATCH",
            "profiles",
            bearer_token=token,
            params={"id": f"eq.{current_user.id}"},
            json_body={"account_role": payload.account_role},
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    updated = rows[0] if isinstance(rows, list) and rows else {**existing, "account_role": payload.account_role}
    return PlatformIdentityResponse(
        id=current_user.id,
        email=current_user.email,
        display_name=updated.get("display_name") or "",
        avatar_url=updated.get("avatar_url"),
        account_role=updated.get("account_role"),
        identity_verification_status=updated.get("identity_verification_status") or "UNVERIFIED",
        admin_verification_persistence_enabled=client.is_admin_configured,
    )


# ── Client Profile & Projects ─────────────────────────────────────────────────


@router.get("/client/profile")
async def get_client_profile(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "client")
    try:
        rows = await client.request(
            "GET",
            "client_profiles",
            bearer_token=token,
            params={"user_id": f"eq.{current_user.id}", "select": "*"},
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {"profile": rows[0] if isinstance(rows, list) and rows else None}


@router.put("/client/profile")
async def upsert_client_profile(
    payload: ClientProfileInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "client")
    update_body = payload.model_dump(mode="json")
    insert_body = {
        "user_id": str(current_user.id),
        **update_body,
    }
    try:
        # Column-level privileges intentionally withhold UPDATE on user_id (ownership immutability).
        # Avoid PostgREST resolution=merge-duplicates because DO UPDATE SET touches user_id (42501/403).
        existing = await client.request(
            "GET",
            "client_profiles",
            bearer_token=token,
            params={"user_id": f"eq.{current_user.id}", "select": "user_id"},
        )
        if isinstance(existing, list) and existing:
            rows = await client.request(
                "PATCH",
                "client_profiles",
                bearer_token=token,
                params={"user_id": f"eq.{current_user.id}"},
                json_body=update_body,
                prefer="return=representation",
            )
        else:
            try:
                rows = await client.request(
                    "POST",
                    "client_profiles",
                    bearer_token=token,
                    json_body=insert_body,
                    prefer="return=representation",
                )
            except SupabaseRestError as exc:
                if exc.status_code != 409:
                    raise
                rows = await client.request(
                    "PATCH",
                    "client_profiles",
                    bearer_token=token,
                    params={"user_id": f"eq.{current_user.id}"},
                    json_body=update_body,
                    prefer="return=representation",
                )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {"profile": rows[0] if isinstance(rows, list) and rows else insert_body}


@router.get("/client/projects")
async def list_client_projects(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "client")
    try:
        rows = await client.request(
            "GET",
            "client_projects",
            bearer_token=token,
            params={
                "client_user_id": f"eq.{current_user.id}",
                "select": "*",
                "order": "updated_at.desc",
            },
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {"projects": rows if isinstance(rows, list) else []}


@router.post("/client/projects", status_code=status.HTTP_201_CREATED)
async def create_client_project(
    payload: ClientProjectInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "client")
    body = {
        "client_user_id": str(current_user.id),
        **payload.model_dump(mode="json"),
    }
    try:
        rows = await client.request(
            "POST",
            "client_projects",
            bearer_token=token,
            json_body=body,
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {"project": rows[0] if isinstance(rows, list) and rows else body}


@router.patch("/client/projects/{project_id}")
async def update_client_project(
    project_id: UUID,
    payload: ClientProjectUpdateInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "client")
    updates = payload.model_dump(mode="json", exclude_none=True)
    if not updates:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No fields to update.")
    try:
        rows = await client.request(
            "PATCH",
            "client_projects",
            bearer_token=token,
            params={"id": f"eq.{project_id}", "client_user_id": f"eq.{current_user.id}"},
            json_body=updates,
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
    return {"project": rows[0]}


@router.delete("/client/projects/{project_id}")
async def delete_client_project(
    project_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "client")
    try:
        await client.request(
            "DELETE",
            "client_projects",
            bearer_token=token,
            params={"id": f"eq.{project_id}", "client_user_id": f"eq.{current_user.id}"},
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {"deleted": True}


@router.get("/client/projects/{project_id}/documents")
async def list_project_documents(
    project_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "client")
    try:
        rows = await client.request(
            "GET",
            "project_documents",
            bearer_token=token,
            params={
                "project_id": f"eq.{project_id}",
                "owner_user_id": f"eq.{current_user.id}",
                "select": "id,project_id,original_filename,mime_type,file_size_bytes,sha256_hash,created_at",
                "order": "created_at.desc",
            },
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {"documents": rows if isinstance(rows, list) else []}


@router.post("/client/projects/{project_id}/documents", status_code=status.HTTP_201_CREATED)
async def upload_project_document(
    project_id: UUID,
    request: Request,
    file: UploadFile = File(...),
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "client")

    data = await file.read(MAX_PROJECT_DOC_BYTES + 1)
    if not data:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if len(data) > MAX_PROJECT_DOC_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Supporting document exceeds the 10 MB limit.",
        )

    safe_name = sanitize_filename(file.filename or "document")
    mime_type, ext = detect_project_doc_mime(data, safe_name)
    if not mime_type or not ext:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only genuine PDF, PNG, JPEG, TXT, or Markdown files are accepted.",
        )

    # Verify client owns project before uploading to Storage.
    try:
        proj_rows = await client.request(
            "GET",
            "client_projects",
            bearer_token=token,
            params={"id": f"eq.{project_id}", "client_user_id": f"eq.{current_user.id}", "select": "id"},
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    if not isinstance(proj_rows, list) or not proj_rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")

    doc_id = uuid4()
    storage_path = f"{current_user.id}/{project_id}/{doc_id}.{ext}"
    digest = hashlib.sha256(data).hexdigest()

    try:
        await client.upload_storage_object(
            bucket="project-documents",
            storage_path=storage_path,
            content=data,
            content_type=mime_type,
            bearer_token=token,
        )
        rows = await client.request(
            "POST",
            "project_documents",
            bearer_token=token,
            json_body={
                "id": str(doc_id),
                "project_id": str(project_id),
                "owner_user_id": str(current_user.id),
                "storage_path": storage_path,
                "original_filename": safe_name,
                "mime_type": mime_type,
                "file_size_bytes": len(data),
                "sha256_hash": digest,
            },
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {"document": rows[0] if isinstance(rows, list) and rows else {"id": str(doc_id)}}


@router.get("/client/projects/{project_id}/documents/{doc_id}/download")
async def get_project_document_download(
    project_id: UUID,
    doc_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "client")
    try:
        rows = await client.request(
            "GET",
            "project_documents",
            bearer_token=token,
            params={
                "id": f"eq.{doc_id}",
                "project_id": f"eq.{project_id}",
                "owner_user_id": f"eq.{current_user.id}",
                "select": "storage_path,original_filename",
            },
        )
        if not isinstance(rows, list) or not rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
        signed = await client.create_signed_download_url(
            bucket="project-documents",
            storage_path=rows[0]["storage_path"],
            bearer_token=token,
            expires_in_seconds=60,
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {"signed_url": signed, "expires_in_seconds": 60, "filename": rows[0]["original_filename"]}


# ── Freelancer Profile ────────────────────────────────────────────────────────


@router.get("/freelancer/profile")
async def get_own_freelancer_profile(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "freelancer")
    try:
        rows = await client.request(
            "GET",
            "freelancer_profiles",
            bearer_token=token,
            params={"user_id": f"eq.{current_user.id}", "select": "*"},
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {"profile": rows[0] if isinstance(rows, list) and rows else None}


@router.put("/freelancer/profile")
async def upsert_freelancer_profile(
    payload: FreelancerProfileInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "freelancer")
    update_body = payload.model_dump(mode="json")
    insert_body = {"user_id": str(current_user.id), **update_body}
    try:
        # Column-level privileges intentionally withhold UPDATE on user_id (ownership immutability).
        # Avoid PostgREST resolution=merge-duplicates because DO UPDATE SET touches user_id (42501/403).
        existing = await client.request(
            "GET",
            "freelancer_profiles",
            bearer_token=token,
            params={"user_id": f"eq.{current_user.id}", "select": "user_id"},
        )
        if isinstance(existing, list) and existing:
            rows = await client.request(
                "PATCH",
                "freelancer_profiles",
                bearer_token=token,
                params={"user_id": f"eq.{current_user.id}"},
                json_body=update_body,
                prefer="return=representation",
            )
        else:
            try:
                rows = await client.request(
                    "POST",
                    "freelancer_profiles",
                    bearer_token=token,
                    json_body=insert_body,
                    prefer="return=representation",
                )
            except SupabaseRestError as exc:
                if exc.status_code != 409:
                    raise
                rows = await client.request(
                    "PATCH",
                    "freelancer_profiles",
                    bearer_token=token,
                    params={"user_id": f"eq.{current_user.id}"},
                    json_body=update_body,
                    prefer="return=representation",
                )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {"profile": rows[0] if isinstance(rows, list) and rows else insert_body}


# ── Discovery & Comparison (Sanitized Public Profiles + Badges ONLY) ──────────


@router.get("/freelancers")
async def discover_freelancers(
    request: Request,
    q: str = Query(default="", max_length=120),
    skill: str = Query(default="", max_length=60),
    specialization: str = Query(default="", max_length=120),
    availability: str = Query(default="", max_length=30),
    verified_certs_only: bool = Query(default=False),
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """List published freelancer profiles with sanitized certificate badge summaries."""
    client = _get_rest_client(request)
    try:
        profiles = await client.request(
            "GET",
            "freelancer_profiles",
            bearer_token=token,
            params={
                "is_public": "eq.true",
                "select": (
                    "user_id,display_name,headline,specialization,bio,years_experience,"
                    "skills,education,experience,portfolio_items,hourly_rate_note,"
                    "availability_status,location,identity_verification_badge,updated_at"
                ),
                "order": "updated_at.desc",
                "limit": "100",
            },
        )
        badges = await client.request(
            "GET",
            "certificate_public_badges",
            bearer_token=token,
            params={
                "select": (
                    "certificate_id,freelancer_user_id,title,issuing_organization,"
                    "issue_date,verification_status,verification_method_label,verified_at"
                ),
                "limit": "500",
            },
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc

    badges_by_user: dict[str, list[dict[str, Any]]] = {}
    if isinstance(badges, list):
        for badge in badges:
            uid = str(badge.get("freelancer_user_id") or "")
            if uid:
                badges_by_user.setdefault(uid, []).append(badge)

    q_low = q.strip().lower()
    skill_low = skill.strip().lower()
    spec_low = specialization.strip().lower()
    avail_up = availability.strip().upper()

    results: list[dict[str, Any]] = []
    for p in profiles if isinstance(profiles, list) else []:
        uid = str(p.get("user_id") or "")
        user_badges = badges_by_user.get(uid, [])
        verified_count = sum(1 for b in user_badges if b.get("verification_status") == "VERIFIED")
        pending_count = sum(1 for b in user_badges if b.get("verification_status") == "PENDING")

        if verified_certs_only and verified_count == 0:
            continue
        if avail_up and str(p.get("availability_status") or "").upper() != avail_up:
            continue
        if spec_low and spec_low not in str(p.get("specialization") or "").lower():
            continue
        p_skills = [str(s) for s in (p.get("skills") or [])]
        if skill_low and not any(skill_low in s.lower() for s in p_skills):
            continue
        if q_low:
            haystack = " ".join([
                str(p.get("display_name") or ""),
                str(p.get("headline") or ""),
                str(p.get("specialization") or ""),
                str(p.get("bio") or ""),
                " ".join(p_skills),
                " ".join(str(b.get("title") or "") for b in user_badges),
            ]).lower()
            if q_low not in haystack:
                continue

        results.append({
            **p,
            "certificates": user_badges,
            "certificate_counts": {
                "verified": verified_count,
                "pending": pending_count,
                "unverified": sum(1 for b in user_badges if b.get("verification_status") == "UNVERIFIED"),
                "total": len(user_badges),
            },
        })

    return {"freelancers": results}


@router.get("/freelancers/{freelancer_id}")
async def get_freelancer_detail(
    freelancer_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Return a single public freelancer profile + sanitized certificate badges only."""
    client = _get_rest_client(request)
    try:
        rows = await client.request(
            "GET",
            "freelancer_profiles",
            bearer_token=token,
            params={
                "user_id": f"eq.{freelancer_id}",
                "select": (
                    "user_id,display_name,headline,specialization,bio,years_experience,"
                    "skills,education,experience,portfolio_items,hourly_rate_note,"
                    "availability_status,location,is_public,identity_verification_badge,updated_at"
                ),
            },
        )
        if not isinstance(rows, list) or not rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Freelancer profile not found.")
        badges = await client.request(
            "GET",
            "certificate_public_badges",
            bearer_token=token,
            params={
                "freelancer_user_id": f"eq.{freelancer_id}",
                "select": (
                    "certificate_id,freelancer_user_id,title,issuing_organization,"
                    "issue_date,verification_status,verification_method_label,verified_at"
                ),
                "order": "updated_at.desc",
            },
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc

    user_badges = badges if isinstance(badges, list) else []
    return {
        "freelancer": {
            **rows[0],
            "certificates": user_badges,
            "certificate_counts": {
                "verified": sum(1 for b in user_badges if b.get("verification_status") == "VERIFIED"),
                "pending": sum(1 for b in user_badges if b.get("verification_status") == "PENDING"),
                "unverified": sum(1 for b in user_badges if b.get("verification_status") == "UNVERIFIED"),
                "total": len(user_badges),
            },
        }
    }


# ── Client <-> Freelancer Selections / Invitations ────────────────────────────


@router.get("/selections")
async def list_selections(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Return client's selections OR freelancer's shared project invitations (RLS-scoped)."""
    client = _get_rest_client(request)
    try:
        rows = await client.request(
            "GET",
            "project_freelancer_selections",
            bearer_token=token,
            params={"select": "*", "order": "updated_at.desc"},
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {"selections": rows if isinstance(rows, list) else []}


@router.post("/projects/{project_id}/selections", status_code=status.HTTP_201_CREATED)
async def select_freelancer_for_project(
    project_id: UUID,
    payload: FreelancerSelectionInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "client")

    try:
        proj_rows = await client.request(
            "GET",
            "client_projects",
            bearer_token=token,
            params={"id": f"eq.{project_id}", "client_user_id": f"eq.{current_user.id}", "select": "*"},
        )
        if not isinstance(proj_rows, list) or not proj_rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
        proj = proj_rows[0]

        cprof_rows = await client.request(
            "GET",
            "client_profiles",
            bearer_token=token,
            params={"user_id": f"eq.{current_user.id}", "select": "organization_name"},
        )
        org_name = (
            cprof_rows[0].get("organization_name") or ""
            if isinstance(cprof_rows, list) and cprof_rows
            else ""
        )

        # Ensure selected freelancer profile is public.
        fprof_rows = await client.request(
            "GET",
            "freelancer_profiles",
            bearer_token=token,
            params={"user_id": f"eq.{payload.freelancer_user_id}", "is_public": "eq.true", "select": "user_id"},
        )
        if not isinstance(fprof_rows, list) or not fprof_rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Public freelancer profile not found.",
            )

        update_body = {
            "selection_status": payload.selection_status,
            "shared_project_title": proj["title"],
            "shared_project_summary": str(proj.get("description") or "")[:2000],
            "shared_required_skills": proj.get("required_skills") or [],
            "shared_deadline": proj.get("deadline"),
            "shared_organization_name": org_name,
        }
        body = {
            "project_id": str(project_id),
            "client_user_id": str(current_user.id),
            "freelancer_user_id": str(payload.freelancer_user_id),
            **update_body,
        }
        # Column-level privileges intentionally withhold UPDATE on project_id/client_user_id/freelancer_user_id.
        existing = await client.request(
            "GET",
            "project_freelancer_selections",
            bearer_token=token,
            params={
                "project_id": f"eq.{project_id}",
                "freelancer_user_id": f"eq.{payload.freelancer_user_id}",
                "select": "id",
            },
        )
        if isinstance(existing, list) and existing:
            rows = await client.request(
                "PATCH",
                "project_freelancer_selections",
                bearer_token=token,
                params={"id": f"eq.{existing[0]['id']}"},
                json_body=update_body,
                prefer="return=representation",
            )
        else:
            try:
                rows = await client.request(
                    "POST",
                    "project_freelancer_selections",
                    bearer_token=token,
                    json_body=body,
                    prefer="return=representation",
                )
            except SupabaseRestError as exc:
                if exc.status_code != 409:
                    raise
                rows = await client.request(
                    "PATCH",
                    "project_freelancer_selections",
                    bearer_token=token,
                    params={
                        "project_id": f"eq.{project_id}",
                        "freelancer_user_id": f"eq.{payload.freelancer_user_id}",
                    },
                    json_body=update_body,
                    prefer="return=representation",
                )
        if payload.selection_status == "SELECTED" and proj.get("status") in ("DRAFT", "OPEN", "IN_SELECTION"):
            await client.request(
                "PATCH",
                "client_projects",
                bearer_token=token,
                params={"id": f"eq.{project_id}", "client_user_id": f"eq.{current_user.id}"},
                json_body={
                    "selected_freelancer_id": str(payload.freelancer_user_id),
                    "status": "ASSIGNED",
                },
            )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc

    return {"selection": rows[0] if isinstance(rows, list) and rows else body}


def _sanitize_approved_brief(source: dict[str, Any], proj: dict[str, Any]) -> dict[str, Any]:
    """Build a strictly non-sensitive approved brief snapshot safe for freelancers."""
    allowed_keys = (
        "source",
        "project_title",
        "project_summary",
        "original_request",
        "confirmed_count",
        "unclear_count",
        "missing_count",
        "confirmed_requirements",
        "unclear_requirements",
        "missing_requirements",
        "accepted_ai_suggestions",
        "review_decisions",
        "deliverables",
        "clarification_questions",
        "project_brief",
        "agreed_technical_details",
        "revision_history",
        "metadata",
    )
    sanitized: dict[str, Any] = {k: source[k] for k in allowed_keys if k in source}
    sanitized.setdefault("project_title", proj.get("title") or "")
    sanitized.setdefault("project_summary", str(proj.get("description") or "")[:2000])
    if "deliverables" not in sanitized and isinstance(proj.get("deliverables"), list):
        sanitized["deliverables"] = [
            {"title": str(d.get("title") or ""), "status": str(d.get("status") or "pending")}
            for d in proj["deliverables"]
            if isinstance(d, dict) and d.get("title")
        ]
    return sanitized


@router.post("/client/projects/{project_id}/approve-brief")
async def approve_client_project_brief(
    project_id: UUID,
    payload: ApproveProjectBriefInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Client approves a project brief and optionally publishes the project as OPEN."""
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "client")
    try:
        proj_rows = await client.request(
            "GET",
            "client_projects",
            bearer_token=token,
            params={"id": f"eq.{project_id}", "client_user_id": f"eq.{current_user.id}", "select": "*"},
        )
        if not isinstance(proj_rows, list) or not proj_rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
        proj = proj_rows[0]

        raw_snapshot = payload.approved_brief_snapshot or proj.get("brief_snapshot") or {}
        if not isinstance(raw_snapshot, dict):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Brief snapshot must be an object.")
        approved_snapshot = _sanitize_approved_brief(raw_snapshot, proj)

        patch_body: dict[str, Any] = {
            "brief_approved": True,
            "approved_brief_snapshot": approved_snapshot,
        }
        if payload.publish_open and proj.get("status") == "DRAFT":
            patch_body["status"] = "OPEN"

        rows = await client.request(
            "PATCH",
            "client_projects",
            bearer_token=token,
            params={"id": f"eq.{project_id}", "client_user_id": f"eq.{current_user.id}"},
            json_body=patch_body,
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
    return {"project": rows[0]}


@router.get("/opportunities")
async def list_open_project_opportunities(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Return sanitized OPEN / IN_SELECTION client projects strictly for freelancers."""
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "freelancer")
    try:
        rows = await client.request(
            "GET",
            "open_project_opportunities",
            bearer_token=token,
            params={"select": "*", "order": "updated_at.desc", "limit": "50"},
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {"opportunities": rows if isinstance(rows, list) else []}


@router.get("/opportunities/{project_id}")
async def get_open_project_opportunity_detail(
    project_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Return one sanitized OPEN / IN_SELECTION opportunity plus its approved brief (if approved)."""
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "freelancer")
    try:
        rows = await client.request(
            "GET",
            "open_project_opportunities",
            bearer_token=token,
            params={"project_id": f"eq.{project_id}", "select": "*"},
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project opportunity not found.")
    return {"opportunity": rows[0]}


async def _enrich_client_acceptance_notification(
    client: SupabaseRestClient,
    *,
    selection_id: str,
    client_user_id: str,
    project_id: str,
    project_title: str,
    freelancer_name: str,
    note: str,
) -> None:
    """Ensure the client receives a clear notification naming the accepting freelancer."""
    if not client.is_admin_configured:
        return
    clean_name = (freelancer_name or "A freelancer").strip()[:80]
    clean_title = (project_title or "your project").strip()[:140]
    body = f'{clean_name} accepted your project "{clean_title}".'
    if note:
        body = f'{body} Message: "{note[:300]}"'
    body = body[:1000]
    dedupe_key = f"resp-{selection_id}-ACCEPTED"
    try:
        updated = await client.request(
            "PATCH",
            "notifications",
            use_service_role=True,
            params={"dedupe_key": f"eq.{dedupe_key}"},
            json_body={
                "title": "Freelancer Accepted Project",
                "body": body,
                "link_path": "/client/projects",
                "is_read": False,
                "read_at": None,
            },
            prefer="return=representation",
        )
        if not (isinstance(updated, list) and updated):
            await client.request(
                "POST",
                "notifications",
                use_service_role=True,
                params={"on_conflict": "dedupe_key"},
                json_body={
                    "user_id": client_user_id,
                    "category": "RESPONSE",
                    "title": "Freelancer Accepted Project",
                    "body": body,
                    "related_project_id": project_id,
                    "link_path": "/client/projects",
                    "dedupe_key": dedupe_key,
                },
                prefer="resolution=merge-duplicates,return=minimal",
            )
    except SupabaseRestError:
        pass


@router.post("/opportunities/{project_id}/accept")
async def accept_open_project_opportunity(
    project_id: UUID,
    payload: FreelancerAcceptOpportunityInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Freelancer directly accepts an OPEN / IN_SELECTION project and notifies the client."""
    client = _get_rest_client(request)
    profile = await _require_role(client, current_user, token, "freelancer")
    if not client.is_admin_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="SUPABASE_SERVICE_ROLE_KEY is required on the backend to accept open projects directly.",
        )

    try:
        fp_rows = await client.request(
            "GET",
            "freelancer_profiles",
            bearer_token=token,
            params={"user_id": f"eq.{current_user.id}", "select": "user_id,display_name"},
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    if not (isinstance(fp_rows, list) and fp_rows):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please complete your freelancer profile before accepting a project.",
        )
    freelancer_name = str(fp_rows[0].get("display_name") or profile.get("display_name") or "A freelancer")

    try:
        proj_rows = await client.request(
            "GET",
            "client_projects",
            use_service_role=True,
            params={
                "id": f"eq.{project_id}",
                "select": (
                    "id,client_user_id,title,description,required_skills,deadline,"
                    "status,selected_freelancer_id,brief_approved,approved_brief_snapshot"
                ),
            },
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    if not (isinstance(proj_rows, list) and proj_rows):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project opportunity not found.")
    proj = proj_rows[0]

    if str(proj.get("client_user_id")) == str(current_user.id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You cannot accept your own project.")

    try:
        existing_rows = await client.request(
            "GET",
            "project_freelancer_selections",
            use_service_role=True,
            params={
                "project_id": f"eq.{project_id}",
                "freelancer_user_id": f"eq.{current_user.id}",
                "select": "*",
            },
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc

    existing = existing_rows[0] if isinstance(existing_rows, list) and existing_rows else None
    if existing:
        wf = str(existing.get("workflow_status") or "INVITED")
        if wf in ("ACCEPTED", "WORK_IN_PROGRESS", "SUBMITTED_FOR_REVIEW", "REVISION_REQUESTED", "COMPLETED"):
            return {"selection": existing, "already_accepted": True, "notified_client": True}
        if wf == "DECLINED":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You previously declined this project.",
            )
        selection_id = str(existing["id"])
    else:
        if proj.get("status") not in ("OPEN", "IN_SELECTION"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This project is no longer open for acceptance.",
            )
        existing_assignee = proj.get("selected_freelancer_id")
        if existing_assignee and str(existing_assignee) != str(current_user.id):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This project has already been assigned to another freelancer.",
            )

        org_name = ""
        try:
            cp_rows = await client.request(
                "GET",
                "client_profiles",
                use_service_role=True,
                params={"user_id": f"eq.{proj['client_user_id']}", "select": "organization_name"},
            )
            if isinstance(cp_rows, list) and cp_rows:
                org_name = str(cp_rows[0].get("organization_name") or "")
        except SupabaseRestError:
            org_name = ""

        try:
            inserted = await client.request(
                "POST",
                "project_freelancer_selections",
                use_service_role=True,
                json_body={
                    "project_id": str(project_id),
                    "client_user_id": str(proj["client_user_id"]),
                    "freelancer_user_id": str(current_user.id),
                    "selection_status": "SELECTED",
                    "shared_project_title": str(proj.get("title") or "Project")[:200],
                    "shared_project_summary": str(proj.get("description") or "")[:2000],
                    "shared_required_skills": (
                        proj.get("required_skills") if isinstance(proj.get("required_skills"), list) else []
                    ),
                    "shared_deadline": proj.get("deadline"),
                    "shared_organization_name": org_name[:160],
                    "shared_approved_brief": (
                        proj.get("approved_brief_snapshot") if proj.get("brief_approved") else None
                    ),
                },
                prefer="return=representation",
            )
        except SupabaseRestError as exc:
            raise _http_from_supabase(exc) from exc
        if not (isinstance(inserted, list) and inserted):
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Unable to create project acceptance record.",
            )
        selection_id = str(inserted[0]["id"])

        # Remove synthetic self-invitation notification created by the INSERT trigger.
        try:
            await client.request(
                "DELETE",
                "notifications",
                use_service_role=True,
                params={"dedupe_key": f"eq.inv-{selection_id}"},
            )
        except SupabaseRestError:
            pass

    # Transition INVITED -> ACCEPTED using the freelancer's own JWT so all DB triggers enforce integrity.
    try:
        accepted_rows = await client.request(
            "PATCH",
            "project_freelancer_selections",
            bearer_token=token,
            params={"id": f"eq.{selection_id}", "freelancer_user_id": f"eq.{current_user.id}"},
            json_body={
                "workflow_status": "ACCEPTED",
                "freelancer_response_note": payload.note,
            },
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    if not (isinstance(accepted_rows, list) and accepted_rows):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project selection could not be accepted.")

    accepted = accepted_rows[0]
    await _enrich_client_acceptance_notification(
        client,
        selection_id=selection_id,
        client_user_id=str(proj["client_user_id"]),
        project_id=str(project_id),
        project_title=str(proj.get("title") or accepted.get("shared_project_title") or "Project"),
        freelancer_name=freelancer_name,
        note=payload.note,
    )
    return {"selection": accepted, "already_accepted": False, "notified_client": True}


@router.post("/selections/{selection_id}/respond")
async def respond_to_project_invitation(
    selection_id: UUID,
    payload: FreelancerInvitationResponseInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Freelancer accepts or declines a client project invitation (DB-trigger guarded)."""
    client = _get_rest_client(request)
    profile = await _require_role(client, current_user, token, "freelancer")
    try:
        rows = await client.request(
            "PATCH",
            "project_freelancer_selections",
            bearer_token=token,
            params={"id": f"eq.{selection_id}", "freelancer_user_id": f"eq.{current_user.id}"},
            json_body={
                "workflow_status": payload.decision,
                "freelancer_response_note": payload.note,
            },
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project invitation not found.")
    updated = rows[0]
    if payload.decision == "ACCEPTED":
        await _enrich_client_acceptance_notification(
            client,
            selection_id=str(updated.get("id") or selection_id),
            client_user_id=str(updated.get("client_user_id") or ""),
            project_id=str(updated.get("project_id") or ""),
            project_title=str(updated.get("shared_project_title") or "Project"),
            freelancer_name=str(profile.get("display_name") or "A freelancer"),
            note=payload.note,
        )
    return {"selection": updated}


@router.patch("/selections/{selection_id}/progress")
async def update_freelancer_project_progress(
    selection_id: UUID,
    payload: FreelancerProgressUpdateInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Freelancer marks accepted/revision project WORK_IN_PROGRESS and updates 0..99% progress."""
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "freelancer")
    try:
        rows = await client.request(
            "PATCH",
            "project_freelancer_selections",
            bearer_token=token,
            params={"id": f"eq.{selection_id}", "freelancer_user_id": f"eq.{current_user.id}"},
            json_body={
                "workflow_status": "WORK_IN_PROGRESS",
                "progress_percent": payload.progress_percent,
            },
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Active project assignment not found.")
    return {"selection": rows[0]}


@router.get("/selections/{selection_id}/submissions")
async def list_project_submissions(
    selection_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Return deliverable submissions for a selection (strictly RLS-scoped to assigned parties)."""
    client = _get_rest_client(request)
    try:
        rows = await client.request(
            "GET",
            "project_submissions",
            bearer_token=token,
            params={
                "selection_id": f"eq.{selection_id}",
                "select": "*",
                "order": "created_at.desc",
            },
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {"submissions": rows if isinstance(rows, list) else []}


@router.post("/selections/{selection_id}/submissions", status_code=status.HTTP_201_CREATED)
async def create_project_submission(
    selection_id: UUID,
    payload: ProjectSubmissionInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Assigned freelancer submits deliverables (DB trigger transitions project to SUBMITTED_FOR_REVIEW)."""
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "freelancer")
    try:
        sel_rows = await client.request(
            "GET",
            "project_freelancer_selections",
            bearer_token=token,
            params={
                "id": f"eq.{selection_id}",
                "freelancer_user_id": f"eq.{current_user.id}",
                "select": "id,project_id,client_user_id,freelancer_user_id,workflow_status",
            },
        )
        if not isinstance(sel_rows, list) or not sel_rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assigned project not found.")
        sel = sel_rows[0]
        if sel.get("workflow_status") not in ("ACCEPTED", "WORK_IN_PROGRESS", "REVISION_REQUESTED"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Deliverables can only be submitted on accepted or active projects.",
            )

        submission_body: dict[str, Any] = {
            "project_id": sel["project_id"],
            "selection_id": sel["id"],
            "client_user_id": sel["client_user_id"],
            "freelancer_user_id": str(current_user.id),
            "title": payload.title,
            "summary": payload.summary,
            "deliverable_url": payload.deliverable_url,
        }
        if payload.previous_submission_id:
            submission_body["previous_submission_id"] = str(payload.previous_submission_id)
        if payload.attachment_ids:
            submission_body["attachment_ids"] = [str(aid) for aid in payload.attachment_ids]

        try:
            rows = await client.request(
                "POST",
                "project_submissions",
                bearer_token=token,
                json_body=submission_body,
                prefer="return=representation",
            )
        except SupabaseRestError as col_exc:
            # Backward compatibility before Round 3 migration adds optional revision/attachment columns.
            msg = str(col_exc).lower()
            if col_exc.status_code == 400 and ("previous_submission_id" in msg or "attachment_ids" in msg or "column" in msg):
                submission_body.pop("previous_submission_id", None)
                submission_body.pop("attachment_ids", None)
                rows = await client.request(
                    "POST",
                    "project_submissions",
                    bearer_token=token,
                    json_body=submission_body,
                    prefer="return=representation",
                )
            else:
                raise
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {"submission": rows[0] if isinstance(rows, list) and rows else {}}


@router.patch("/submissions/{submission_id}/review")
async def review_project_submission(
    submission_id: UUID,
    payload: ProjectSubmissionReviewInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Client reviews a deliverable submission: REVISION_REQUESTED (feedback required) or APPROVED (COMPLETED)."""
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "client")
    if payload.decision == "REVISION_REQUESTED" and not payload.client_feedback:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Feedback is required when requesting a revision.",
        )
    try:
        rows = await client.request(
            "PATCH",
            "project_submissions",
            bearer_token=token,
            params={"id": f"eq.{submission_id}", "client_user_id": f"eq.{current_user.id}"},
            json_body={
                "status": payload.decision,
                "client_feedback": payload.client_feedback,
            },
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found.")
    return {"submission": rows[0]}


@router.get("/selections/{selection_id}/messages")
async def list_project_messages(
    selection_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Return authorized client-freelancer messages for a selection (RLS-scoped)."""
    client = _get_rest_client(request)
    try:
        rows = await client.request(
            "GET",
            "project_messages",
            bearer_token=token,
            params={
                "selection_id": f"eq.{selection_id}",
                "select": "*",
                "order": "created_at.asc",
            },
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    visible = [
        m
        for m in (rows if isinstance(rows, list) else [])
        if not (
            isinstance(m, dict)
            and str(m.get("body") or "").startswith(
                (_TECH_PROPOSAL_PREFIX, _TECH_DECISION_PREFIX)
            )
        )
    ]
    return {"messages": visible}


_TECH_PROPOSAL_PREFIX = "[BRIEFREADY_TECH_PROPOSAL_V1] "
_TECH_DECISION_PREFIX = "[BRIEFREADY_TECH_DECISION_V1] "
_ACTIVE_PROPOSAL_STATUSES = (
    "ACCEPTED",
    "WORK_IN_PROGRESS",
    "REVISION_REQUESTED",
    "SUBMITTED_FOR_REVIEW",
    "COMPLETED",
)


def _fold_technical_proposals(messages: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Reconstruct immutable proposal state and revision history from RLS-scoped messages."""
    proposals_by_id: dict[str, dict[str, Any]] = {}
    history: list[dict[str, Any]] = []
    for msg in messages:
        if not isinstance(msg, dict):
            continue
        body = str(msg.get("body") or "")
        created_at = msg.get("created_at") or ""
        sender_role = msg.get("sender_role") or ""
        sender_user_id = msg.get("sender_user_id") or ""
        if body.startswith(_TECH_PROPOSAL_PREFIX) and sender_role == "freelancer":
            try:
                data = json.loads(body[len(_TECH_PROPOSAL_PREFIX):])
            except (ValueError, TypeError):
                continue
            pid = str(data.get("proposal_id") or msg.get("id") or "")
            if not pid:
                continue
            entry = {
                "proposal_id": pid,
                "field_key": str(data.get("field_key") or ""),
                "field_label": str(data.get("field_label") or ""),
                "proposed_text": str(data.get("proposed_text") or ""),
                "rationale": str(data.get("rationale") or ""),
                "status": "FREELANCER_PROPOSED",
                "proposed_by": sender_user_id,
                "proposed_at": str(data.get("ts") or created_at),
                "decision_note": "",
                "reviewed_by": None,
                "reviewed_at": None,
            }
            proposals_by_id[pid] = entry
            history.append(
                {
                    "event": "PROPOSED",
                    "proposal_id": pid,
                    "field_label": entry["field_label"],
                    "status": "FREELANCER_PROPOSED",
                    "actor_role": "freelancer",
                    "note": entry["rationale"],
                    "timestamp": entry["proposed_at"],
                }
            )
        elif body.startswith(_TECH_DECISION_PREFIX) and sender_role == "client":
            try:
                data = json.loads(body[len(_TECH_DECISION_PREFIX):])
            except (ValueError, TypeError):
                continue
            pid = str(data.get("proposal_id") or "")
            decision = str(data.get("decision") or "")
            if pid not in proposals_by_id or decision not in ("ACCEPT", "REJECT", "REQUEST_CHANGES"):
                continue
            status_map = {
                "ACCEPT": "MUTUALLY_AGREED",
                "REJECT": "REJECTED",
                "REQUEST_CHANGES": "CHANGES_REQUESTED",
            }
            new_status = status_map[decision]
            ts = str(data.get("ts") or created_at)
            note = str(data.get("note") or "")
            proposals_by_id[pid]["status"] = new_status
            proposals_by_id[pid]["decision_note"] = note
            proposals_by_id[pid]["reviewed_by"] = sender_user_id
            proposals_by_id[pid]["reviewed_at"] = ts
            history.append(
                {
                    "event": decision,
                    "proposal_id": pid,
                    "field_label": proposals_by_id[pid]["field_label"],
                    "status": new_status,
                    "actor_role": "client",
                    "note": note,
                    "timestamp": ts,
                }
            )
    return list(proposals_by_id.values()), history


@router.get("/selections/{selection_id}/technical-proposals")
async def list_technical_proposals(
    selection_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Return RLS-scoped freelancer technical proposals and full revision history."""
    client = _get_rest_client(request)
    try:
        rows = await client.request(
            "GET",
            "project_messages",
            bearer_token=token,
            params={"selection_id": f"eq.{selection_id}", "select": "*", "order": "created_at.asc"},
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    proposals, history = _fold_technical_proposals(rows if isinstance(rows, list) else [])
    return {"proposals": proposals, "revision_history": history}


@router.post("/selections/{selection_id}/technical-proposals", status_code=status.HTTP_201_CREATED)
async def submit_technical_proposal(
    selection_id: UUID,
    payload: TechnicalProposalInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Freelancer proposes an optional technical detail AFTER accepting the project.

    Never overwrites the client-approved brief; stored immutably in RLS-scoped
    `project_messages` so only the assigned client and freelancer can read it.
    """
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "freelancer")
    try:
        sel_rows = await client.request(
            "GET",
            "project_freelancer_selections",
            bearer_token=token,
            params={
                "id": f"eq.{selection_id}",
                "freelancer_user_id": f"eq.{current_user.id}",
                "select": "id,project_id,client_user_id,freelancer_user_id,workflow_status",
            },
        )
        if not isinstance(sel_rows, list) or not sel_rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found.")
        sel = sel_rows[0]
        if sel.get("workflow_status") not in _ACTIVE_PROPOSAL_STATUSES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Accept the project invitation before submitting technical proposals.",
            )
        pid = str(uuid4())
        ts = datetime.now(timezone.utc).isoformat()
        envelope = {
            "proposal_id": pid,
            "field_key": payload.field_key,
            "field_label": payload.field_label,
            "proposed_text": payload.proposed_text,
            "rationale": payload.rationale,
            "ts": ts,
        }
        body = _TECH_PROPOSAL_PREFIX + json.dumps(envelope, ensure_ascii=False, separators=(",", ":"))
        if len(body) > 2000:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Proposal text is too long. Please shorten the proposal or rationale.",
            )
        await client.request(
            "POST",
            "project_messages",
            bearer_token=token,
            json_body={
                "project_id": sel["project_id"],
                "selection_id": sel["id"],
                "sender_user_id": str(current_user.id),
                "sender_role": "freelancer",
                "body": body,
            },
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {
        "proposal": {
            "proposal_id": pid,
            "field_key": payload.field_key,
            "field_label": payload.field_label,
            "proposed_text": payload.proposed_text,
            "rationale": payload.rationale,
            "status": "FREELANCER_PROPOSED",
            "proposed_by": str(current_user.id),
            "proposed_at": ts,
        }
    }


@router.post("/selections/{selection_id}/technical-proposals/{proposal_id}/review")
async def review_technical_proposal(
    selection_id: UUID,
    proposal_id: str,
    payload: TechnicalProposalReviewInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Client accepts, rejects, or requests changes on a freelancer technical proposal.

    Freelancers are strictly blocked (403) from approving their own proposals.
    Accepting marks the item MUTUALLY_AGREED and appends it cleanly to
    `client_projects.approved_brief_snapshot.agreed_technical_details` without
    overwriting original client requirements.
    """
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "client")
    if payload.decision == "REQUEST_CHANGES" and not payload.note:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Add a brief feedback note when requesting changes.",
        )
    try:
        sel_rows = await client.request(
            "GET",
            "project_freelancer_selections",
            bearer_token=token,
            params={
                "id": f"eq.{selection_id}",
                "client_user_id": f"eq.{current_user.id}",
                "select": "id,project_id,client_user_id,freelancer_user_id",
            },
        )
        if not isinstance(sel_rows, list) or not sel_rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found.")
        sel = sel_rows[0]

        msg_rows = await client.request(
            "GET",
            "project_messages",
            bearer_token=token,
            params={"selection_id": f"eq.{selection_id}", "select": "*", "order": "created_at.asc"},
        )
        proposals, _ = _fold_technical_proposals(msg_rows if isinstance(msg_rows, list) else [])
        target = next((p for p in proposals if p["proposal_id"] == proposal_id), None)
        if not target:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Proposal not found.")

        ts = datetime.now(timezone.utc).isoformat()
        decision_env = {
            "proposal_id": proposal_id,
            "decision": payload.decision,
            "note": payload.note,
            "ts": ts,
        }
        body = _TECH_DECISION_PREFIX + json.dumps(decision_env, ensure_ascii=False, separators=(",", ":"))
        await client.request(
            "POST",
            "project_messages",
            bearer_token=token,
            json_body={
                "project_id": sel["project_id"],
                "selection_id": sel["id"],
                "sender_user_id": str(current_user.id),
                "sender_role": "client",
                "body": body,
            },
            prefer="return=representation",
        )

        status_map = {
            "ACCEPT": "MUTUALLY_AGREED",
            "REJECT": "REJECTED",
            "REQUEST_CHANGES": "CHANGES_REQUESTED",
        }
        new_status = status_map[payload.decision]

        if payload.decision == "ACCEPT":
            proj_rows = await client.request(
                "GET",
                "client_projects",
                bearer_token=token,
                params={
                    "id": f"eq.{sel['project_id']}",
                    "client_user_id": f"eq.{current_user.id}",
                    "select": "id,title,description,deliverables,approved_brief_snapshot",
                },
            )
            if isinstance(proj_rows, list) and proj_rows:
                proj = proj_rows[0]
                snap = proj.get("approved_brief_snapshot")
                snap_dict = dict(snap) if isinstance(snap, dict) else {}
                agreed = list(snap_dict.get("agreed_technical_details") or [])
                agreed = [a for a in agreed if isinstance(a, dict) and a.get("proposal_id") != proposal_id]
                agreed.append(
                    {
                        "proposal_id": proposal_id,
                        "field_key": target["field_key"],
                        "field_label": target["field_label"],
                        "proposed_text": target["proposed_text"],
                        "proposed_by": target["proposed_by"],
                        "proposed_at": target["proposed_at"],
                        "approved_by": str(current_user.id),
                        "agreed_at": ts,
                        "note": payload.note,
                        "status": "MUTUALLY_AGREED",
                    }
                )
                snap_dict["agreed_technical_details"] = agreed
                await client.request(
                    "PATCH",
                    "client_projects",
                    bearer_token=token,
                    params={"id": f"eq.{sel['project_id']}", "client_user_id": f"eq.{current_user.id}"},
                    json_body={"approved_brief_snapshot": snap_dict},
                )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc

    return {
        "proposal_id": proposal_id,
        "status": new_status,
        "reviewed_at": ts,
        "decision_note": payload.note,
    }


@router.post("/selections/{selection_id}/messages", status_code=status.HTTP_201_CREATED)
async def send_project_message(
    selection_id: UUID,
    payload: ProjectMessageInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Send an immutable party-only project message using authoritative DB account_role."""
    client = _get_rest_client(request)
    profile = await _fetch_profile_row(client, current_user.id, token)
    role = profile.get("account_role")
    if role not in ("client", "freelancer"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Complete role setup first.")
    try:
        sel_rows = await client.request(
            "GET",
            "project_freelancer_selections",
            bearer_token=token,
            params={"id": f"eq.{selection_id}", "select": "id,project_id,client_user_id,freelancer_user_id"},
        )
        if not isinstance(sel_rows, list) or not sel_rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project collaboration not found.")
        sel = sel_rows[0]
        rows = await client.request(
            "POST",
            "project_messages",
            bearer_token=token,
            json_body={
                "project_id": sel["project_id"],
                "selection_id": sel["id"],
                "sender_user_id": str(current_user.id),
                "sender_role": role,
                "body": payload.body,
            },
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {"message": rows[0] if isinstance(rows, list) and rows else {}}


@router.post("/freelancer/photo", status_code=status.HTTP_201_CREATED)
async def upload_freelancer_photo(
    request: Request,
    file: UploadFile = File(...),
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Upload an optional private freelancer profile photo (PNG/JPEG/WEBP, max 2 MB)."""
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "freelancer")
    max_photo_bytes = 2 * 1024 * 1024
    data = await file.read(max_photo_bytes + 1)
    if not data:
        raise HTTPException(status_code=400, detail="Photo file is empty.")
    if len(data) > max_photo_bytes:
        raise HTTPException(status_code=413, detail="Profile photo exceeds 2 MB limit.")

    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        mime_type, ext = "image/png", "png"
    elif data.startswith(b"\xff\xd8\xff"):
        mime_type, ext = "image/jpeg", "jpg"
    elif data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        mime_type, ext = "image/webp", "webp"
    else:
        raise HTTPException(status_code=400, detail="Only genuine PNG, JPEG, or WEBP photos are accepted.")

    photo_id = uuid4()
    storage_path = f"{current_user.id}/{photo_id}.{ext}"
    try:
        await client.upload_storage_object(
            bucket="profile-photos",
            storage_path=storage_path,
            content=data,
            content_type=mime_type,
            bearer_token=token,
        )
        rows = await client.request(
            "PATCH",
            "freelancer_profiles",
            bearer_token=token,
            params={"user_id": f"eq.{current_user.id}"},
            json_body={"profile_photo_path": storage_path},
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    if not isinstance(rows, list) or not rows:
        await client.delete_storage_object(
            bucket="profile-photos",
            storage_path=storage_path,
            bearer_token=token,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please save your freelancer profile details before uploading a profile photo.",
        )
    return {"profile_photo_path": storage_path, "updated": True}


@router.get("/freelancer/onboarding-status")
async def get_freelancer_onboarding_status(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Return authoritative database-backed 4-step freelancer registration progress."""
    client = _get_rest_client(request)
    profile_row = await _require_role(client, current_user, token, "freelancer")
    try:
        fp_rows = await client.request(
            "GET",
            "freelancer_profiles",
            bearer_token=token,
            params={"user_id": f"eq.{current_user.id}", "select": "*"},
        )
        cert_rows = await client.request(
            "GET",
            "certificates",
            bearer_token=token,
            params={
                "freelancer_user_id": f"eq.{current_user.id}",
                "select": "id,title,issuing_organization,verification_status,verification_summary,verification_method_label,rejection_reason,verified_at,created_at,updated_at,submission_number",
                "order": "created_at.desc",
            },
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc

    fp = fp_rows[0] if isinstance(fp_rows, list) and fp_rows else None
    certs = cert_rows if isinstance(cert_rows, list) else []
    latest_cert = certs[0] if certs else None

    profile_completed = bool(
        fp
        and str(fp.get("display_name") or "").strip()
        and str(fp.get("headline") or "").strip()
        and str(fp.get("specialization") or "").strip()
        and isinstance(fp.get("skills"), list)
        and len(fp.get("skills")) > 0
    )
    cert_completed = len(certs) > 0
    if latest_cert:
        ver_status = str(latest_cert.get("verification_status") or "PENDING").upper()
    else:
        ver_status = "NOT_STARTED"

    if not profile_completed:
        next_step = 2
    elif not cert_completed:
        next_step = 3
    else:
        next_step = 4

    return {
        "steps": {
            "account": {"status": "COMPLETED", "display_name": profile_row.get("display_name") or ""},
            "profile": {
                "status": "COMPLETED" if profile_completed else ("IN_PROGRESS" if fp else "NOT_STARTED"),
                "is_public": bool(fp.get("is_public")) if fp else False,
                "has_photo": bool(fp.get("profile_photo_path")) if fp else False,
                "skills_count": len(fp.get("skills") or []) if fp else 0,
            },
            "certificate": {
                "status": "COMPLETED" if cert_completed else "NOT_STARTED",
                "count": len(certs),
            },
            "verification": {
                "status": ver_status,
                "latest_certificate": latest_cert,
            },
        },
        "next_incomplete_step": next_step,
        "all_submitted": profile_completed and cert_completed,
        "admin_verification_persistence_enabled": client.is_admin_configured,
    }


@router.get("/freelancer/photo")
async def get_freelancer_photo_url(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "freelancer")
    try:
        rows = await client.request(
            "GET",
            "freelancer_profiles",
            bearer_token=token,
            params={"user_id": f"eq.{current_user.id}", "select": "profile_photo_path"},
        )
        path = rows[0].get("profile_photo_path") if isinstance(rows, list) and rows else None
        if not path:
            return {"signed_url": None}
        signed = await client.create_signed_download_url(
            bucket="profile-photos",
            storage_path=path,
            bearer_token=token,
            expires_in_seconds=60,
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {"signed_url": signed, "expires_in_seconds": 60}


@router.delete("/projects/{project_id}/selections/{freelancer_id}")
async def remove_freelancer_selection(
    project_id: UUID,
    freelancer_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    client = _get_rest_client(request)
    await _require_role(client, current_user, token, "client")
    try:
        await client.request(
            "DELETE",
            "project_freelancer_selections",
            bearer_token=token,
            params={
                "project_id": f"eq.{project_id}",
                "freelancer_user_id": f"eq.{freelancer_id}",
                "client_user_id": f"eq.{current_user.id}",
            },
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {"deleted": True}
