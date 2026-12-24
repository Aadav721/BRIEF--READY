"""Freelancer certificate upload, verification analysis, resubmission, and private download."""

from __future__ import annotations

from datetime import date
from typing import Any
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Request, UploadFile, status
from fastapi.responses import JSONResponse

from app.core.auth import AuthenticatedUser, get_current_user
from app.db.supabase_rest import SupabaseRestClient, SupabaseRestError
from app.schemas.platform import CertificateVisibilityInput
from app.services.certificates.verifier import (
    MAX_CERTIFICATE_BYTES,
    analyze_certificate_bytes,
    detect_magic_mime,
    sanitize_filename,
)

router = APIRouter(prefix="/api/v1/certificates", tags=["certificates"])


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


async def _require_freelancer(
    client: SupabaseRestClient,
    user: AuthenticatedUser,
    token: str,
) -> dict[str, Any]:
    try:
        rows = await client.request(
            "GET",
            "profiles",
            bearer_token=token,
            params={
                "id": f"eq.{user.id}",
                "select": "id,display_name,account_role,identity_verification_status",
            },
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found.")
    if rows[0].get("account_role") != "freelancer":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Certificate submission is restricted to freelancer accounts.",
        )
    return rows[0]


def _parse_optional_date(raw: str | None, field_label: str) -> date | None:
    if not raw or not raw.strip():
        return None
    try:
        return date.fromisoformat(raw.strip())
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{field_label} must use YYYY-MM-DD format.",
        ) from exc


@router.get("")
async def list_own_certificates(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    client = _get_rest_client(request)
    await _require_freelancer(client, current_user, token)
    try:
        certs = await client.request(
            "GET",
            "certificates",
            bearer_token=token,
            params={
                "freelancer_user_id": f"eq.{current_user.id}",
                "select": "*",
                "order": "created_at.desc",
            },
        )
        verifications = await client.request(
            "GET",
            "certificate_verifications",
            bearer_token=token,
            params={
                "freelancer_user_id": f"eq.{current_user.id}",
                "select": "*",
                "order": "created_at.desc",
            },
        )
        audits = await client.request(
            "GET",
            "certificate_verification_audit_logs",
            bearer_token=token,
            params={
                "freelancer_user_id": f"eq.{current_user.id}",
                "select": "*",
                "order": "created_at.desc",
            },
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc

    latest_ver_by_cert: dict[str, dict[str, Any]] = {}
    for v in verifications if isinstance(verifications, list) else []:
        cid = str(v.get("certificate_id") or "")
        if cid and cid not in latest_ver_by_cert:
            latest_ver_by_cert[cid] = v

    audits_by_cert: dict[str, list[dict[str, Any]]] = {}
    for a in audits if isinstance(audits, list) else []:
        cid = str(a.get("certificate_id") or "")
        if cid:
            audits_by_cert.setdefault(cid, []).append(a)

    enriched = []
    for c in certs if isinstance(certs, list) else []:
        cid = str(c.get("id") or "")
        enriched.append({
            **c,
            "latest_verification": latest_ver_by_cert.get(cid),
            "audit_logs": audits_by_cert.get(cid, []),
        })

    return {
        "certificates": enriched,
        "admin_verification_persistence_enabled": client.is_admin_configured,
    }


@router.post("/upload-and-analyze", status_code=status.HTTP_201_CREATED)
async def upload_and_analyze_certificate(
    request: Request,
    file: UploadFile = File(...),
    title: str = Form(...),
    issuing_organization: str = Form(...),
    credential_id: str | None = Form(default=None),
    issue_date: str | None = Form(default=None),
    expiry_date: str | None = Form(default=None),
    issuer_verification_url: str | None = Form(default=None),
    is_visible_on_profile: bool = Form(default=False),
    supersedes_certificate_id: str | None = Form(default=None),
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    client = _get_rest_client(request)
    profile = await _require_freelancer(client, current_user, token)

    clean_title = title.strip()
    clean_issuer = issuing_organization.strip()
    if len(clean_title) < 2 or len(clean_title) > 200:
        raise HTTPException(status_code=400, detail="Certificate title must be 2 to 200 characters.")
    if len(clean_issuer) < 2 or len(clean_issuer) > 200:
        raise HTTPException(status_code=400, detail="Issuing organization must be 2 to 200 characters.")

    parsed_issue = _parse_optional_date(issue_date, "Issue date")
    parsed_expiry = _parse_optional_date(expiry_date, "Expiry date")
    if parsed_issue and parsed_expiry and parsed_expiry < parsed_issue:
        raise HTTPException(status_code=400, detail="Expiry date cannot precede issue date.")

    clean_url = (issuer_verification_url or "").strip() or None
    if clean_url and (not clean_url.startswith("https://") or len(clean_url) < 12 or len(clean_url) > 600):
        raise HTTPException(status_code=400, detail="Issuer verification URL must be a valid https:// URL.")

    file_bytes = await file.read(MAX_CERTIFICATE_BYTES + 1)
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded certificate file is empty.")
    if len(file_bytes) > MAX_CERTIFICATE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Certificate file exceeds the 5 MB maximum size limit.",
        )

    safe_name = sanitize_filename(file.filename or "certificate")

    # Prefer freelancer profile display_name when available.
    display_name = profile.get("display_name") or ""
    try:
        fp_rows = await client.request(
            "GET",
            "freelancer_profiles",
            bearer_token=token,
            params={"user_id": f"eq.{current_user.id}", "select": "display_name"},
        )
        if isinstance(fp_rows, list) and fp_rows and fp_rows[0].get("display_name"):
            display_name = fp_rows[0]["display_name"]
    except SupabaseRestError:
        pass

    report = analyze_certificate_bytes(
        file_bytes=file_bytes,
        filename=safe_name,
        profile_display_name=display_name,
        claimed_title=clean_title,
        claimed_issuer=clean_issuer,
        claimed_credential_id=(credential_id or "").strip() or None,
        claimed_issue_date=parsed_issue,
        claimed_expiry_date=parsed_expiry,
        claimed_verification_url=clean_url,
    )

    # Optional Gemini OCR fallback strictly for scanned PDFs/images with no readable embedded text.
    # NEVER alters verification_status to VERIFIED and NEVER rejects automatically.
    if (
        report.status_decision not in ("REJECTED",)
        and report.ocr_method in ("none_image_or_scanned_pdf", "image_ocr_not_configured")
        and request.app.state.settings.is_ai_configured
    ):
        from app.services.ai.round3_ai import extract_certificate_fields_with_gemini_ocr

        mime_guess, _ = detect_magic_mime(file_bytes)
        if mime_guess:
            ocr_ai = await extract_certificate_fields_with_gemini_ocr(
                request.app.state.settings,
                file_bytes=file_bytes,
                mime_type=mime_guess,
            )
            if ocr_ai is not None:
                ef = report.extracted_fields
                if not ef.holder_name and ocr_ai.holder_name:
                    ef.holder_name = ocr_ai.holder_name
                if not ef.issuing_organization and ocr_ai.issuing_organization:
                    ef.issuing_organization = ocr_ai.issuing_organization
                if not ef.certificate_title and ocr_ai.certificate_title:
                    ef.certificate_title = ocr_ai.certificate_title
                if not ef.credential_id and ocr_ai.credential_id:
                    ef.credential_id = ocr_ai.credential_id
                if not ef.issue_date and ocr_ai.issue_date:
                    ef.issue_date = ocr_ai.issue_date
                if not ef.expiry_date and ocr_ai.expiry_date:
                    ef.expiry_date = ocr_ai.expiry_date
                ef.extraction_notes.append(
                    "Gemini multimodal OCR fallback ran on scanned/image content. "
                    "Extracted fields are unverified hints only — NOT proof of authenticity."
                )
                report.ocr_method = f"{report.ocr_method}+gemini_ocr_fallback"
                if report.status_decision == "UNVERIFIED" and (ef.credential_id or ef.issuing_organization):
                    report.status_decision = "PENDING"
                    report.verification_method_label = "Pending manual & issuer review"
                # Flag EXPIRED if extracted expiry_date is clearly an ISO past date and none was claimed.
                if not parsed_expiry and ef.expiry_date:
                    try:
                        ext_exp = date.fromisoformat(ef.expiry_date[:10])
                        if ext_exp < date.today():
                            report.status_decision = "EXPIRED"
                            report.verification_method_label = "Expired credential (OCR date)"
                            report.reasons.append(f"Extracted expiry date ({ext_exp.isoformat()}) has passed.")
                    except ValueError:
                        pass

    # Objective REJECTED files (spoofed signature, corrupt container, PDF active script/JS payload)
    # are NOT uploaded to private Storage — return 422 with transparent rejection report.
    if report.status_decision == "REJECTED":
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content={
                "accepted": False,
                "stored": False,
                "verification_record_persisted": False,
                "certificate": None,
                "analysis_report": report.model_dump(mode="json"),
            },
        )

    # Prevent accidental duplicate uploads of the exact same certificate file unless resubmitting.
    if not supersedes_certificate_id or not supersedes_certificate_id.strip():
        try:
            dup_rows = await client.request(
                "GET",
                "certificates",
                bearer_token=token,
                params={
                    "freelancer_user_id": f"eq.{current_user.id}",
                    "sha256_hash": f"eq.{report.sha256_hash}",
                    "select": "id,title,verification_status",
                    "limit": "1",
                },
            )
            if isinstance(dup_rows, list) and dup_rows:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        f"This exact certificate file is already submitted as "
                        f"'{dup_rows[0].get('title')}' ({dup_rows[0].get('verification_status')}). "
                        "Use Resubmit on that certificate if you need to replace it."
                    ),
                )
        except SupabaseRestError as exc:
            raise _http_from_supabase(exc) from exc

    # Resolve submission_number if resubmitting.
    submission_number = 1
    supersedes_uuid: str | None = None
    if supersedes_certificate_id and supersedes_certificate_id.strip():
        try:
            supersedes_uuid = str(UUID(supersedes_certificate_id.strip()))
            prev_rows = await client.request(
                "GET",
                "certificates",
                bearer_token=token,
                params={
                    "id": f"eq.{supersedes_uuid}",
                    "freelancer_user_id": f"eq.{current_user.id}",
                    "select": "id,submission_number",
                },
            )
            if isinstance(prev_rows, list) and prev_rows:
                submission_number = int(prev_rows[0].get("submission_number") or 1) + 1
            else:
                supersedes_uuid = None
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid resubmission reference ID.") from exc

    mime_type, ext = detect_magic_mime(file_bytes)
    assert mime_type is not None and ext is not None
    cert_id = uuid4()
    storage_path = f"{current_user.id}/{cert_id}.{ext}"

    # Upload raw file strictly to private bucket under caller's JWT, then insert metadata row.
    # DB column grants enforce verification_status='PENDING' (never forgeable by authenticated).
    try:
        await client.upload_storage_object(
            bucket="certificates",
            storage_path=storage_path,
            content=file_bytes,
            content_type=mime_type,
            bearer_token=token,
        )
        cert_rows = await client.request(
            "POST",
            "certificates",
            bearer_token=token,
            json_body={
                "id": str(cert_id),
                "freelancer_user_id": str(current_user.id),
                "title": clean_title,
                "issuing_organization": clean_issuer,
                "credential_id": (credential_id or "").strip() or None,
                "issue_date": parsed_issue.isoformat() if parsed_issue else None,
                "expiry_date": parsed_expiry.isoformat() if parsed_expiry else None,
                "issuer_verification_url": clean_url,
                "original_filename": safe_name,
                "storage_path": storage_path,
                "mime_type": mime_type,
                "file_size_bytes": len(file_bytes),
                "sha256_hash": report.sha256_hash,
                "submission_number": submission_number,
                "supersedes_certificate_id": supersedes_uuid,
                "is_visible_on_profile": bool(is_visible_on_profile),
            },
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc

    cert_record = cert_rows[0] if isinstance(cert_rows, list) and cert_rows else {"id": str(cert_id)}
    verification_record_persisted = False

    # Persist non-forgeable analysis report & audit log ONLY when backend service-role is configured.
    if client.is_admin_configured:
        try:
            await client.request(
                "POST",
                "certificate_verifications",
                use_service_role=True,
                json_body={
                    "certificate_id": str(cert_id),
                    "freelancer_user_id": str(current_user.id),
                    "analyzer_version": report.analyzer_version,
                    "status_decision": report.status_decision,
                    "ocr_method": report.ocr_method,
                    "extracted_fields": report.extracted_fields.model_dump(mode="json"),
                    "consistency_checks": [c.model_dump(mode="json") for c in report.consistency_checks],
                    "issuer_verification": report.issuer_verification.model_dump(mode="json"),
                    "tamper_signals": [t.model_dump(mode="json") for t in report.tamper_signals],
                    "ai_detection_signals": report.ai_detection_signals.model_dump(mode="json"),
                    "reasons": report.reasons,
                },
            )
            await client.request(
                "POST",
                "certificate_verification_audit_logs",
                use_service_role=True,
                json_body={
                    "certificate_id": str(cert_id),
                    "freelancer_user_id": str(current_user.id),
                    "actor_type": "system_analyzer",
                    "previous_status": "PENDING",
                    "new_status": report.status_decision,
                    "reason": report.summary,
                    "evidence_summary": {
                        "analyzer_version": report.analyzer_version,
                        "ocr_method": report.ocr_method,
                        "issuer_status": report.issuer_verification.status,
                        "ai_assessment": report.ai_detection_signals.assessment,
                    },
                },
            )
            updated_rows = await client.request(
                "PATCH",
                "certificates",
                use_service_role=True,
                params={"id": f"eq.{cert_id}"},
                json_body={
                    "verification_status": report.status_decision,
                    "verification_summary": report.summary,
                    "verification_method_label": report.verification_method_label,
                    "rejection_reason": report.rejection_reason,
                },
                prefer="return=representation",
            )
            if isinstance(updated_rows, list) and updated_rows:
                cert_record = updated_rows[0]
            verification_record_persisted = True
        except SupabaseRestError:
            verification_record_persisted = False

    return {
        "accepted": True,
        "stored": True,
        "verification_record_persisted": verification_record_persisted,
        "certificate": cert_record,
        "analysis_report": report.model_dump(mode="json"),
    }


@router.patch("/{cert_id}/visibility")
async def update_certificate_visibility(
    cert_id: UUID,
    payload: CertificateVisibilityInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    client = _get_rest_client(request)
    await _require_freelancer(client, current_user, token)
    try:
        rows = await client.request(
            "PATCH",
            "certificates",
            bearer_token=token,
            params={"id": f"eq.{cert_id}", "freelancer_user_id": f"eq.{current_user.id}"},
            json_body={"is_visible_on_profile": payload.is_visible_on_profile},
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Certificate not found.")
    return {"certificate": rows[0]}


@router.get("/{cert_id}/download")
async def get_certificate_download_url(
    cert_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    """Generate a 60-second signed download URL strictly for the owning freelancer."""
    client = _get_rest_client(request)
    await _require_freelancer(client, current_user, token)
    try:
        rows = await client.request(
            "GET",
            "certificates",
            bearer_token=token,
            params={
                "id": f"eq.{cert_id}",
                "freelancer_user_id": f"eq.{current_user.id}",
                "select": "storage_path,original_filename",
            },
        )
        if not isinstance(rows, list) or not rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Certificate not found.")
        signed = await client.create_signed_download_url(
            bucket="certificates",
            storage_path=rows[0]["storage_path"],
            bearer_token=token,
            expires_in_seconds=60,
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {
        "signed_url": signed,
        "expires_in_seconds": 60,
        "filename": rows[0]["original_filename"],
    }


@router.delete("/{cert_id}")
async def delete_certificate(
    cert_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer_token),
) -> dict[str, Any]:
    client = _get_rest_client(request)
    await _require_freelancer(client, current_user, token)
    try:
        rows = await client.request(
            "GET",
            "certificates",
            bearer_token=token,
            params={
                "id": f"eq.{cert_id}",
                "freelancer_user_id": f"eq.{current_user.id}",
                "select": "storage_path",
            },
        )
        if not isinstance(rows, list) or not rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Certificate not found.")
        storage_path = rows[0]["storage_path"]
        await client.request(
            "DELETE",
            "certificates",
            bearer_token=token,
            params={"id": f"eq.{cert_id}", "freelancer_user_id": f"eq.{current_user.id}"},
        )
        await client.delete_storage_object(
            bucket="certificates",
            storage_path=storage_path,
            bearer_token=token,
        )
    except SupabaseRestError as exc:
        raise _http_from_supabase(exc) from exc
    return {"deleted": True}
