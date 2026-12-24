"""Improvement 3: Intelligent Freelancer Trust & Credential Verification profile routes.

Strictly separates three independent pillars:
1. Certificate Verification (VERIFIED / PENDING / UNVERIFIED / REJECTED / EXPIRED)
2. Skill Assessment Evidence (portfolio, completed projects, client reviews, relevant certs — NOT official certification)
3. Identity Verification (UNVERIFIED / PENDING / VERIFIED / REJECTED)
"""

from __future__ import annotations

from datetime import date
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status

from app.core.auth import AuthenticatedUser, get_current_user
from app.db.supabase_rest import SupabaseRestClient, SupabaseRestError

router = APIRouter(prefix="/api/v1/trust", tags=["trust"])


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


def _http_err(exc: SupabaseRestError) -> HTTPException:
    return HTTPException(status_code=exc.status_code, detail=str(exc))


def _derive_effective_cert_status(cert: dict[str, Any]) -> str:
    raw_status = str(cert.get("verification_status") or "PENDING").upper()
    raw_exp = cert.get("expiry_date") or cert.get("extracted_expiry_date")
    if raw_exp and raw_status not in ("REJECTED", "EXPIRED"):
        try:
            if date.fromisoformat(str(raw_exp)[:10]) < date.today():
                return "EXPIRED"
        except ValueError:
            pass
    return raw_status


def _build_skill_evidence(
    *,
    skills: list[str],
    portfolio_items: list[dict[str, Any]],
    showcase_items: list[dict[str, Any]],
    certs: list[dict[str, Any]],
    completed_projects: int,
    reviews: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    evidence_out: list[dict[str, Any]] = []
    for raw_skill in skills[:30]:
        skill = str(raw_skill).strip()
        if not skill:
            continue
        low = skill.lower()
        matching_portfolio = [
            p.get("title")
            for p in portfolio_items
            if low in str(p.get("title") or "").lower() or low in str(p.get("description") or "").lower()
        ]
        matching_showcase = [
            s.get("title")
            for s in showcase_items
            if any(low in str(sk).lower() for sk in (s.get("skills") or []))
            or low in str(s.get("title") or "").lower()
        ]
        matching_certs = [
            {"title": c.get("title"), "status": _derive_effective_cert_status(c)}
            for c in certs
            if low in str(c.get("title") or "").lower() or low in str(c.get("issuing_organization") or "").lower()
        ]
        verified_match = any(c["status"] == "VERIFIED" for c in matching_certs)
        if verified_match or (matching_showcase and completed_projects > 0):
            strength = "STRONG_EVIDENCE"
        elif matching_portfolio or matching_showcase or matching_certs or completed_projects > 0:
            strength = "SUPPORTING_EVIDENCE"
        else:
            strength = "SELF_DECLARED"
        evidence_out.append(
            {
                "skill": skill,
                "evidence_level": strength,
                "portfolio_references": list(dict.fromkeys(matching_portfolio + matching_showcase))[:5],
                "related_certificates": matching_certs[:5],
                "platform_completed_projects": completed_projects,
                "client_review_count": len(reviews),
                "is_official_certification": False,
            }
        )
    return evidence_out


async def _assemble_credibility_profile(
    *,
    client: SupabaseRestClient,
    token: str,
    target_user_id: UUID,
    is_owner_or_admin: bool,
) -> dict[str, Any]:
    try:
        fp_rows = await client.request(
            "GET",
            "freelancer_profiles",
            bearer_token=token,
            params={
                "user_id": f"eq.{target_user_id}",
                "select": "user_id,display_name,headline,specialization,skills,years_experience,portfolio_items,identity_verification_badge,is_public",
            },
        )
        if not isinstance(fp_rows, list) or not fp_rows:
            raise HTTPException(status_code=404, detail="Freelancer profile not found.")
        fp = fp_rows[0]
        if not is_owner_or_admin and not fp.get("is_public"):
            raise HTTPException(status_code=404, detail="Freelancer profile not found.")

        if is_owner_or_admin:
            cert_rows = await client.request(
                "GET",
                "certificates",
                bearer_token=token,
                params={
                    "freelancer_user_id": f"eq.{target_user_id}",
                    "select": "id,title,issuing_organization,issue_date,expiry_date,verification_status,verification_method_label,verified_at,submission_number",
                    "order": "created_at.desc",
                },
            )
        else:
            cert_rows = await client.request(
                "GET",
                "certificate_public_badges",
                bearer_token=token,
                params={
                    "freelancer_user_id": f"eq.{target_user_id}",
                    "select": "certificate_id,title,issuing_organization,issue_date,verification_status,verification_method_label,verified_at",
                },
            )

        showcase_rows = await client.request(
            "GET",
            "portfolio_showcase_items",
            bearer_token=token,
            params={
                "freelancer_user_id": f"eq.{target_user_id}",
                "select": "title,description,skills,visibility,external_url,source_project_id,client_permission_status",
            },
        )
        reviews_rows = await client.request(
            "GET",
            "project_reviews",
            bearer_token=token,
            params={
                "reviewee_user_id": f"eq.{target_user_id}",
                "reviewer_role": "eq.client",
                "select": "rating,comment,created_at",
                "order": "created_at.desc",
            },
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    completed_count = 0
    if is_owner_or_admin:
        try:
            sels = await client.request(
                "GET",
                "project_freelancer_selections",
                bearer_token=token,
                params={"freelancer_user_id": f"eq.{target_user_id}", "workflow_status": "eq.COMPLETED", "select": "id"},
            )
            completed_count = len(sels) if isinstance(sels, list) else 0
        except SupabaseRestError:
            pass
    else:
        # Derive conservative floor from public completed-project reviews without leaking private selection rows.
        completed_count = len(reviews_rows) if isinstance(reviews_rows, list) else 0

    raw_certs = cert_rows if isinstance(cert_rows, list) else []
    counts = {"VERIFIED": 0, "PENDING": 0, "UNVERIFIED": 0, "REJECTED": 0, "EXPIRED": 0}
    sanitized_certs: list[dict[str, Any]] = []
    for c in raw_certs:
        eff = _derive_effective_cert_status(c)
        if eff in counts:
            counts[eff] += 1
        sanitized_certs.append(
            {
                "id": c.get("id") or c.get("certificate_id"),
                "title": c.get("title"),
                "issuing_organization": c.get("issuing_organization"),
                "issue_date": c.get("issue_date"),
                "expiry_date": c.get("expiry_date"),
                "verification_status": eff,
                "verification_method_label": c.get("verification_method_label"),
                "verified_at": c.get("verified_at"),
            }
        )

    reviews = reviews_rows if isinstance(reviews_rows, list) else []
    avg_rating = round(sum(int(r.get("rating") or 0) for r in reviews) / len(reviews), 2) if reviews else None
    showcase = [
        s
        for s in (showcase_rows if isinstance(showcase_rows, list) else [])
        if is_owner_or_admin or (s.get("visibility") == "PUBLIC" and (not s.get("source_project_id") or s.get("client_permission_status") == "GRANTED"))
    ]
    skills = fp.get("skills") if isinstance(fp.get("skills"), list) else []
    portfolio_items = fp.get("portfolio_items") if isinstance(fp.get("portfolio_items"), list) else []

    return {
        "freelancer_user_id": str(target_user_id),
        "display_name": fp.get("display_name") or "",
        "headline": fp.get("headline") or "",
        "certificate_verification": {
            "counts": counts,
            "certificates": sanitized_certs,
            "disclaimer": "Only official issuer checks or manual reviewer approval confer VERIFIED status. OCR/AI alone never verifies a certificate.",
        },
        "skill_assessment": {
            "skills": _build_skill_evidence(
                skills=skills,
                portfolio_items=portfolio_items,
                showcase_items=showcase,
                certs=sanitized_certs,
                completed_projects=completed_count,
                reviews=reviews,
            ),
            "completed_projects": completed_count,
            "review_count": len(reviews),
            "average_rating": avg_rating,
            "recent_reviews": reviews[:10],
            "portfolio_count": len(portfolio_items) + len(showcase),
            "disclaimer": "Evidence-based profile summary only — NOT an official certification or standardized skill exam.",
        },
        "identity_verification": {
            "status": str(fp.get("identity_verification_badge") or "UNVERIFIED").upper(),
            "disclaimer": "Identity verification is tracked strictly separately from certificate verification and skill evidence.",
        },
    }


@router.get("/me")
async def get_my_credibility_profile(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    try:
        prof = await client.request("GET", "profiles", bearer_token=token, params={"id": f"eq.{current_user.id}", "select": "account_role"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    if not isinstance(prof, list) or not prof or prof[0].get("account_role") != "freelancer":
        raise HTTPException(status_code=403, detail="This endpoint requires a freelancer account.")
    return await _assemble_credibility_profile(client=client, token=token, target_user_id=current_user.id, is_owner_or_admin=True)


@router.get("/freelancers/{freelancer_id}")
async def get_freelancer_credibility_profile(
    freelancer_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    is_owner = str(current_user.id) == str(freelancer_id)
    is_admin = False
    if not is_owner:
        try:
            prof = await client.request("GET", "profiles", bearer_token=token, params={"id": f"eq.{current_user.id}", "select": "account_role"})
            is_admin = isinstance(prof, list) and bool(prof) and prof[0].get("account_role") == "admin"
        except SupabaseRestError:
            is_admin = False
    return await _assemble_credibility_profile(
        client=client,
        token=token,
        target_user_id=freelancer_id,
        is_owner_or_admin=is_owner or is_admin,
    )
