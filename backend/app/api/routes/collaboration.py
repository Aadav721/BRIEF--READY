"""Complete Client-Freelancer collaboration, matching, AI assistant & health routes.

Every route verifies a Supabase Bearer JWT, checks authoritative
public.profiles.account_role from PostgreSQL (never user_metadata), and forwards
the caller's JWT to Supabase PostgREST/Storage so RLS enforces isolation.
"""

from __future__ import annotations

import hashlib
from datetime import date, datetime, timezone
from typing import Any
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Header, HTTPException, Query, Request, UploadFile, status

from app.core.auth import AuthenticatedUser, get_current_user
from app.db.supabase_rest import SupabaseRestClient, SupabaseRestError
from app.schemas.collaboration import (
    CertificateReminderUpdateInput,
    CostEstimateInput,
    DeliverableCheckInput,
    DisputeInput,
    DisputeMessageInput,
    FreelancerTaskInput,
    FreelancerTaskUpdateInput,
    MeetingInput,
    MeetingUpdateInput,
    MilestoneClientUpdateInput,
    MilestoneFreelancerUpdateInput,
    MilestoneInput,
    MilestoneReviewInput,
    PortfolioPermissionInput,
    PortfolioShowcaseInput,
    PortfolioShowcaseUpdateInput,
    ProjectAssistantInput,
    ProjectReviewInput,
    TaskSuggestInput,
)
from app.services.ai.base import (
    AIProviderAuthError,
    AIProviderInvalidResponseError,
    AIProviderNotConfiguredError,
    AIProviderRateLimitError,
    AIProviderTimeoutError,
    AIProviderUnavailableError,
)
from app.services.ai.platform_ai import (
    answer_project_question,
    check_deliverable_with_ai,
    compute_project_health,
    estimate_project_cost,
    score_freelancer_match,
    score_opportunity_match,
    suggest_planner_tasks,
)
from app.schemas.round3 import (
    DeliverableVerifyInput,
    PortfolioEnhanceInput,
    SubmissionCompareInput,
)
from app.services.ai.round3_ai import (
    compare_submissions_ai,
    enhance_portfolio_content_ai,
    verify_deliverable_comprehensive_ai,
)
from app.services.certificates.verifier import sanitize_filename

router = APIRouter(prefix="/api/v1/collab", tags=["collaboration"])

MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024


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


def _ai_http_err(exc: Exception) -> HTTPException:
    if isinstance(exc, AIProviderNotConfiguredError):
        return HTTPException(status_code=503, detail=str(exc))
    if isinstance(exc, AIProviderRateLimitError):
        return HTTPException(status_code=429, detail=str(exc))
    if isinstance(exc, AIProviderTimeoutError):
        return HTTPException(status_code=504, detail=str(exc))
    if isinstance(exc, (AIProviderAuthError, AIProviderInvalidResponseError)):
        return HTTPException(status_code=502, detail=str(exc))
    if isinstance(exc, AIProviderUnavailableError):
        return HTTPException(status_code=503, detail=str(exc))
    return HTTPException(status_code=502, detail="AI assistant request failed safely.")


async def _get_role(client: SupabaseRestClient, user: AuthenticatedUser, token: str) -> str:
    try:
        rows = await client.request(
            "GET",
            "profiles",
            bearer_token=token,
            params={"id": f"eq.{user.id}", "select": "id,account_role"},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=403, detail="Profile not found.")
    role = rows[0].get("account_role")
    if role not in ("client", "freelancer"):
        raise HTTPException(status_code=403, detail="Complete role setup before accessing this feature.")
    return role


async def _require(client: SupabaseRestClient, user: AuthenticatedUser, token: str, required: str) -> None:
    role = await _get_role(client, user, token)
    if role != required:
        raise HTTPException(status_code=403, detail=f"This action requires a {required} account.")


def _detect_attachment_mime(data: bytes, filename: str) -> tuple[str | None, str | None]:
    low = filename.lower()
    if data.startswith(b"%PDF-"):
        return "application/pdf", "pdf"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", "png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", "jpg"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp", "webp"
    if data.startswith(b"PK\x03\x04") and low.endswith(".zip"):
        return "application/zip", "zip"
    if low.endswith(".csv"):
        return "text/csv", "csv"
    if low.endswith(".md"):
        return "text/markdown", "md"
    if low.endswith(".txt"):
        return "text/plain", "txt"
    return None, None


# ── AI: Cost Estimator (Client Only) ─────────────────────────────────────────


@router.post("/ai/estimate-cost", status_code=status.HTTP_201_CREATED)
async def create_cost_estimate(
    payload: CostEstimateInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "client")
    try:
        out, model_name = await estimate_project_cost(
            request.app.state.settings,
            title=payload.title,
            description=payload.description,
            required_skills=payload.required_skills,
            deliverables=payload.deliverables,
            deadline=payload.deadline,
            currency=payload.currency,
            additional_context=payload.additional_context,
        )
    except Exception as exc:
        raise _ai_http_err(exc) from exc

    row = {
        "project_id": str(payload.project_id) if payload.project_id else None,
        "client_user_id": str(current_user.id),
        "currency": payload.currency,
        "estimated_min_cost": round(out.estimated_min_cost, 2),
        "estimated_max_cost": round(out.estimated_max_cost, 2),
        "estimated_duration_days": out.estimated_duration_days,
        "estimated_hours_min": out.estimated_hours_min,
        "estimated_hours_max": out.estimated_hours_max,
        "complexity": out.complexity,
        "required_skills": out.required_skills[:30],
        "suggested_milestones": [m.model_dump() for m in out.suggested_milestones[:15]],
        "suggested_deliverables": out.suggested_deliverables[:25],
        "cost_factors": out.cost_factors[:15],
        "assumptions": out.assumptions[:15],
        "missing_information": out.missing_information[:15],
        "explanation": out.explanation[:3000],
        "provider_name": "gemini",
        "model_name": model_name,
        "is_ai_approximation": True,
    }
    try:
        rows = await client.request(
            "POST",
            "project_cost_estimates",
            bearer_token=token,
            json_body=row,
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {
        "estimate": rows[0] if isinstance(rows, list) and rows else row,
        "disclaimer": "AI-generated approximation only — not a guaranteed price or live market rate.",
    }


@router.get("/ai/cost-estimates")
async def list_cost_estimates(
    request: Request,
    project_id: UUID | None = Query(default=None),
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "client")
    params = {"client_user_id": f"eq.{current_user.id}", "select": "*", "order": "created_at.desc", "limit": "25"}
    if project_id:
        params["project_id"] = f"eq.{project_id}"
    try:
        rows = await client.request("GET", "project_cost_estimates", bearer_token=token, params=params)
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"estimates": rows if isinstance(rows, list) else []}


# ── AI: Deliverable Checker (Client Only; NEVER auto-approves) ───────────────


@router.post("/ai/check-deliverable", status_code=status.HTTP_201_CREATED)
async def ai_check_deliverable(
    payload: DeliverableCheckInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "client")
    try:
        proj_rows = await client.request(
            "GET",
            "client_projects",
            bearer_token=token,
            params={"id": f"eq.{payload.project_id}", "client_user_id": f"eq.{current_user.id}", "select": "*"},
        )
        if not isinstance(proj_rows, list) or not proj_rows:
            raise HTTPException(status_code=404, detail="Project not found.")
        proj = proj_rows[0]
        ms_data = None
        if payload.milestone_id:
            ms_rows = await client.request(
                "GET",
                "project_milestones",
                bearer_token=token,
                params={"id": f"eq.{payload.milestone_id}", "project_id": f"eq.{payload.project_id}", "select": "*"},
            )
            ms_data = ms_rows[0] if isinstance(ms_rows, list) and ms_rows else None
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    try:
        out, model_name = await check_deliverable_with_ai(
            request.app.state.settings,
            approved_brief=proj.get("approved_brief_snapshot") or proj.get("brief_snapshot"),
            project_title=proj.get("title") or "",
            project_description=proj.get("description") or "",
            milestone=ms_data,
            submission_title=payload.submission_title,
            submission_summary=payload.submission_summary,
            submission_url=payload.submission_url,
        )
    except Exception as exc:
        raise _ai_http_err(exc) from exc

    record = {
        "project_id": str(payload.project_id),
        "submission_id": str(payload.submission_id) if payload.submission_id else None,
        "milestone_id": str(payload.milestone_id) if payload.milestone_id else None,
        "client_user_id": str(current_user.id),
        "summary": out.summary[:2000],
        "requirement_checks": [r.model_dump() for r in out.requirement_checks[:30]],
        "missing_items": out.missing_items[:20],
        "manual_inspection_items": out.manual_inspection_items[:20],
        "provider_name": "gemini",
        "model_name": model_name,
        "ai_cannot_auto_approve": True,
    }
    try:
        rows = await client.request(
            "POST",
            "deliverable_ai_reviews",
            bearer_token=token,
            json_body=record,
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {
        "review": rows[0] if isinstance(rows, list) and rows else record,
        "disclaimer": "AI review is assistive only and never approves or rejects work. Manual technical verification is required.",
    }


@router.get("/ai/deliverable-reviews/{project_id}")
async def list_deliverable_ai_reviews(
    project_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "client")
    try:
        rows = await client.request(
            "GET",
            "deliverable_ai_reviews",
            bearer_token=token,
            params={"project_id": f"eq.{project_id}", "client_user_id": f"eq.{current_user.id}", "select": "*", "order": "created_at.desc"},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"reviews": rows if isinstance(rows, list) else []}


def _extract_attachment_text(data: bytes, mime_type: str) -> str:
    """Safely extract bounded readable text from PDF/TXT/MD/CSV attachments (no binary fabrication)."""
    if mime_type in ("text/plain", "text/markdown", "text/csv"):
        if b"\x00" in data[:4096]:
            return ""
        return data[:32000].decode("utf-8", errors="replace").strip()[:3000]
    if mime_type == "application/pdf":
        import io
        try:
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(data), strict=False)
            if reader.is_encrypted:
                return ""
            chunks = []
            for idx in range(min(len(reader.pages), 6)):
                txt = reader.pages[idx].extract_text() or ""
                if txt.strip():
                    chunks.append(txt.strip())
            return "\n".join(chunks)[:3000]
        except Exception:
            return ""
    return ""


@router.post("/ai/verify-deliverable", status_code=status.HTTP_201_CREATED)
async def ai_verify_deliverable_comprehensive(
    payload: DeliverableVerifyInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    """Improvement 2: comprehensive deliverable verification using brief + milestone + private attachment text."""
    client = _rest(request)
    await _require(client, current_user, token, "client")
    try:
        proj_rows = await client.request(
            "GET",
            "client_projects",
            bearer_token=token,
            params={"id": f"eq.{payload.project_id}", "client_user_id": f"eq.{current_user.id}", "select": "*"},
        )
        if not isinstance(proj_rows, list) or not proj_rows:
            raise HTTPException(status_code=404, detail="Project not found.")
        proj = proj_rows[0]
        ms_data = None
        if payload.milestone_id:
            ms_rows = await client.request(
                "GET",
                "project_milestones",
                bearer_token=token,
                params={"id": f"eq.{payload.milestone_id}", "project_id": f"eq.{payload.project_id}", "select": "*"},
            )
            ms_data = ms_rows[0] if isinstance(ms_rows, list) and ms_rows else None

        evidence_sources: list[dict[str, str]] = []
        if payload.attachment_ids:
            for att_id in payload.attachment_ids[:6]:
                att_rows = await client.request(
                    "GET",
                    "project_attachments",
                    bearer_token=token,
                    params={
                        "id": f"eq.{att_id}",
                        "project_id": f"eq.{payload.project_id}",
                        "select": "id,original_filename,mime_type,storage_path",
                    },
                )
                if not isinstance(att_rows, list) or not att_rows:
                    continue
                att = att_rows[0]
                mime = str(att.get("mime_type") or "")
                raw = await client.download_storage_object(
                    bucket="project-attachments",
                    storage_path=att["storage_path"],
                    bearer_token=token,
                    max_bytes=5 * 1024 * 1024,
                )
                excerpt = _extract_attachment_text(raw, mime)
                evidence_sources.append({
                    "filename": str(att.get("original_filename") or "attachment"),
                    "mime_type": mime,
                    "excerpt": excerpt or "(Binary/image or non-readable file — requires manual visual inspection.)",
                })
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    try:
        out, model_name = await verify_deliverable_comprehensive_ai(
            request.app.state.settings,
            approved_brief=proj.get("approved_brief_snapshot") or proj.get("brief_snapshot"),
            project_title=proj.get("title") or "",
            project_description=proj.get("description") or "",
            milestone=ms_data,
            submission_title=payload.submission_title,
            submission_summary=payload.submission_summary,
            submission_url=payload.submission_url,
            extracted_attachments=evidence_sources,
        )
    except Exception as exc:
        raise _ai_http_err(exc) from exc

    base_record: dict[str, Any] = {
        "project_id": str(payload.project_id),
        "submission_id": str(payload.submission_id) if payload.submission_id else None,
        "milestone_id": str(payload.milestone_id) if payload.milestone_id else None,
        "client_user_id": str(current_user.id),
        "summary": out.summary[:2000],
        "requirement_checks": [r.model_dump() for r in out.requirement_checks[:30]],
        "missing_items": out.missing_items[:20],
        "manual_inspection_items": out.manual_inspection_items[:20],
        "provider_name": "gemini",
        "model_name": model_name,
        "ai_cannot_auto_approve": True,
    }
    extended_record = {
        **base_record,
        "verification_summary_status": out.overall_status,
        "inconsistencies": out.inconsistencies[:20],
        "recommendations": out.improvement_recommendations[:20],
        "evidence_sources": [{"filename": e["filename"], "mime_type": e["mime_type"]} for e in evidence_sources],
    }
    saved: dict[str, Any] = extended_record
    try:
        rows = await client.request(
            "POST",
            "deliverable_ai_reviews",
            bearer_token=token,
            json_body=extended_record,
            prefer="return=representation",
        )
        if isinstance(rows, list) and rows:
            saved = rows[0]
    except SupabaseRestError as exc:
        msg = str(exc).lower()
        if exc.status_code == 400 and ("verification_summary_status" in msg or "inconsistencies" in msg or "column" in msg):
            rows = await client.request(
                "POST",
                "deliverable_ai_reviews",
                bearer_token=token,
                json_body=base_record,
                prefer="return=representation",
            )
            if isinstance(rows, list) and rows:
                saved = {
                    **rows[0],
                    "verification_summary_status": out.overall_status,
                    "inconsistencies": out.inconsistencies[:20],
                    "recommendations": out.improvement_recommendations[:20],
                    "evidence_sources": extended_record["evidence_sources"],
                }
        else:
            raise _http_err(exc) from exc

    return {
        "review": saved,
        "verification": out.model_dump(),
        "evidence_sources": [{"filename": e["filename"], "mime_type": e["mime_type"]} for e in evidence_sources],
        "disclaimer": "AI verification is assistive only and never approves or rejects work. Manual client judgement is required.",
    }


@router.post("/ai/compare-submissions")
async def ai_compare_submissions(
    payload: SubmissionCompareInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    """Client-only revision diff comparing previous and latest submissions."""
    client = _rest(request)
    await _require(client, current_user, token, "client")
    try:
        proj_rows = await client.request(
            "GET",
            "client_projects",
            bearer_token=token,
            params={"id": f"eq.{payload.project_id}", "client_user_id": f"eq.{current_user.id}", "select": "id,approved_brief_snapshot,brief_snapshot"},
        )
        if not isinstance(proj_rows, list) or not proj_rows:
            raise HTTPException(status_code=404, detail="Project not found.")
        prev_rows = await client.request(
            "GET",
            "project_submissions",
            bearer_token=token,
            params={"id": f"eq.{payload.previous_submission_id}", "project_id": f"eq.{payload.project_id}", "select": "*"},
        )
        latest_rows = await client.request(
            "GET",
            "project_submissions",
            bearer_token=token,
            params={"id": f"eq.{payload.latest_submission_id}", "project_id": f"eq.{payload.project_id}", "select": "*"},
        )
        if not (isinstance(prev_rows, list) and prev_rows and isinstance(latest_rows, list) and latest_rows):
            raise HTTPException(status_code=404, detail="One or both submissions were not found for this project.")
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    try:
        out, model_name = await compare_submissions_ai(
            request.app.state.settings,
            approved_brief=proj_rows[0].get("approved_brief_snapshot") or proj_rows[0].get("brief_snapshot"),
            previous_submission=prev_rows[0],
            latest_submission=latest_rows[0],
        )
    except Exception as exc:
        raise _ai_http_err(exc) from exc
    return {
        "comparison": out.model_dump(),
        "model": model_name,
        "previous_submission": prev_rows[0],
        "latest_submission": latest_rows[0],
        "disclaimer": "Assistive comparison only — does not approve or reject either submission.",
    }


@router.post("/ai/enhance-portfolio")
async def ai_enhance_portfolio_item(
    payload: PortfolioEnhanceInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    """Phase 5E: One-click Gemini portfolio writing improvement (returns draft; never auto-saves)."""
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    try:
        out, model_name = await enhance_portfolio_content_ai(
            request.app.state.settings,
            title=payload.title,
            description=payload.description,
            skills=payload.skills,
            project_context=payload.project_context,
        )
    except Exception as exc:
        raise _ai_http_err(exc) from exc
    return {
        "suggestion": out.model_dump(),
        "model": model_name,
        "disclaimer": "Draft suggestion only — review and edit before saving. Never fabricates qualifications or experience.",
    }


# ── AI: Freelancer Project Understanding Assistant & Task Planner Suggest ────


@router.post("/ai/project-assistant")
async def freelancer_project_assistant(
    payload: ProjectAssistantInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    approved_brief = None
    milestones: list[dict[str, Any]] = []
    try:
        sel_rows = await client.request(
            "GET",
            "project_freelancer_selections",
            bearer_token=token,
            params={
                "project_id": f"eq.{payload.project_id}",
                "freelancer_user_id": f"eq.{current_user.id}",
                "select": "shared_approved_brief,shared_project_title,shared_project_summary,shared_required_skills",
            },
        )
        if isinstance(sel_rows, list) and sel_rows:
            s = sel_rows[0]
            approved_brief = s.get("shared_approved_brief") or {
                "project_title": s.get("shared_project_title"),
                "project_summary": s.get("shared_project_summary"),
                "required_skills": s.get("shared_required_skills") or [],
            }
            ms_rows = await client.request(
                "GET",
                "project_milestones",
                bearer_token=token,
                params={"project_id": f"eq.{payload.project_id}", "select": "title,description,expected_deliverables,due_date,status"},
            )
            milestones = ms_rows if isinstance(ms_rows, list) else []
        else:
            opp_rows = await client.request(
                "GET",
                "open_project_opportunities",
                bearer_token=token,
                params={"project_id": f"eq.{payload.project_id}", "select": "title,summary,required_skills,deliverable_titles,brief_approved,approved_brief_snapshot"},
            )
            if not isinstance(opp_rows, list) or not opp_rows:
                raise HTTPException(status_code=404, detail="Authorized project or approved brief not found.")
            op = opp_rows[0]
            approved_brief = op.get("approved_brief_snapshot") if op.get("brief_approved") else {
                "project_title": op.get("title"),
                "project_summary": op.get("summary"),
                "required_skills": op.get("required_skills") or [],
                "deliverables": op.get("deliverable_titles") or [],
            }
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    try:
        out, model_name = await answer_project_question(
            request.app.state.settings,
            approved_brief=approved_brief,
            milestones=milestones,
            question=payload.question,
        )
    except Exception as exc:
        raise _ai_http_err(exc) from exc
    return {
        "response": out.model_dump(),
        "model": model_name,
        "read_only_notice": "Explains only client-approved brief data. Cannot create or modify client briefs.",
    }


@router.post("/ai/suggest-tasks")
async def freelancer_suggest_tasks(
    payload: TaskSuggestInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    try:
        sel_rows = await client.request(
            "GET",
            "project_freelancer_selections",
            bearer_token=token,
            params={
                "id": f"eq.{payload.selection_id}",
                "freelancer_user_id": f"eq.{current_user.id}",
                "select": "id,project_id,shared_project_title,shared_approved_brief",
            },
        )
        if not isinstance(sel_rows, list) or not sel_rows:
            raise HTTPException(status_code=404, detail="Assigned project not found.")
        sel = sel_rows[0]
        ms_rows = await client.request(
            "GET",
            "project_milestones",
            bearer_token=token,
            params={"project_id": f"eq.{sel['project_id']}", "select": "title,description,due_date,status"},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    try:
        out, model_name = await suggest_planner_tasks(
            request.app.state.settings,
            project_title=sel.get("shared_project_title") or "",
            approved_brief=sel.get("shared_approved_brief"),
            milestones=ms_rows if isinstance(ms_rows, list) else [],
            focus_note=payload.focus_note,
        )
    except Exception as exc:
        raise _ai_http_err(exc) from exc
    return {"suggestion": out.model_dump(), "model": model_name}


# ── Client AI Freelancer Recommendations ─────────────────────────────────────


@router.get("/client/projects/{project_id}/recommendations")
async def recommend_freelancers_for_project(
    project_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "client")
    try:
        proj_rows = await client.request(
            "GET",
            "client_projects",
            bearer_token=token,
            params={"id": f"eq.{project_id}", "client_user_id": f"eq.{current_user.id}", "select": "*"},
        )
        if not isinstance(proj_rows, list) or not proj_rows:
            raise HTTPException(status_code=404, detail="Project not found.")
        proj = proj_rows[0]
        profiles = await client.request(
            "GET",
            "freelancer_profiles",
            bearer_token=token,
            params={"is_public": "eq.true", "select": "user_id,display_name,headline,specialization,years_experience,skills,education,experience,portfolio_items,availability_status,hourly_rate_note,location,identity_verification_badge", "limit": "100"},
        )
        badges = await client.request(
            "GET",
            "certificate_public_badges",
            bearer_token=token,
            params={"select": "freelancer_user_id,title,issuing_organization,verification_status"},
        )
        reviews = await client.request(
            "GET",
            "project_reviews",
            bearer_token=token,
            params={"reviewer_role": "eq.client", "select": "reviewee_user_id,rating"},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    badges_map: dict[str, list[dict[str, Any]]] = {}
    for b in badges if isinstance(badges, list) else []:
        badges_map.setdefault(str(b.get("freelancer_user_id")), []).append(b)
    ratings_map: dict[str, list[int]] = {}
    for r in reviews if isinstance(reviews, list) else []:
        ratings_map.setdefault(str(r.get("reviewee_user_id")), []).append(int(r.get("rating") or 0))

    recs: list[dict[str, Any]] = []
    for p in profiles if isinstance(profiles, list) else []:
        uid = str(p.get("user_id"))
        rlist = ratings_map.get(uid, [])
        avg_r = round(sum(rlist) / len(rlist), 2) if rlist else None
        score_info = score_freelancer_match(proj, p, badges_map.get(uid, []), len(rlist), avg_r)
        recs.append({**p, "certificates": badges_map.get(uid, []), **score_info})

    recs.sort(key=lambda item: item["compatibility_score"], reverse=True)
    return {"project_id": str(project_id), "recommendations": recs}


# ── Milestones ───────────────────────────────────────────────────────────────


@router.get("/projects/{project_id}/milestones")
async def list_project_milestones(
    project_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    try:
        rows = await client.request(
            "GET",
            "project_milestones",
            bearer_token=token,
            params={"project_id": f"eq.{project_id}", "select": "*", "order": "sort_order.asc,created_at.asc"},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"milestones": rows if isinstance(rows, list) else []}


@router.post("/client/projects/{project_id}/milestones", status_code=status.HTTP_201_CREATED)
async def create_milestone(
    project_id: UUID,
    payload: MilestoneInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "client")
    body = {
        "project_id": str(project_id),
        "client_user_id": str(current_user.id),
        "selection_id": str(payload.selection_id) if payload.selection_id else None,
        "assigned_freelancer_id": str(payload.assigned_freelancer_id) if payload.assigned_freelancer_id else None,
        "title": payload.title.strip(),
        "description": payload.description.strip(),
        "expected_deliverables": payload.expected_deliverables,
        "client_instructions": payload.client_instructions.strip(),
        "start_date": payload.start_date.isoformat() if payload.start_date else None,
        "due_date": payload.due_date.isoformat() if payload.due_date else None,
        "sort_order": payload.sort_order,
    }
    try:
        rows = await client.request("POST", "project_milestones", bearer_token=token, json_body=body, prefer="return=representation")
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"milestone": rows[0] if isinstance(rows, list) and rows else body}


@router.patch("/client/milestones/{milestone_id}")
async def update_milestone_client(
    milestone_id: UUID,
    payload: MilestoneClientUpdateInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "client")
    updates = payload.model_dump(mode="json", exclude_none=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update.")
    try:
        rows = await client.request(
            "PATCH",
            "project_milestones",
            bearer_token=token,
            params={"id": f"eq.{milestone_id}", "client_user_id": f"eq.{current_user.id}"},
            json_body=updates,
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=404, detail="Milestone not found.")
    return {"milestone": rows[0]}


@router.post("/client/milestones/{milestone_id}/review")
async def review_milestone_client(
    milestone_id: UUID,
    payload: MilestoneReviewInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "client")
    if payload.decision == "REVISION_REQUESTED" and not payload.client_feedback.strip():
        raise HTTPException(status_code=400, detail="Feedback is required when requesting revisions.")
    try:
        rows = await client.request(
            "PATCH",
            "project_milestones",
            bearer_token=token,
            params={"id": f"eq.{milestone_id}", "client_user_id": f"eq.{current_user.id}"},
            json_body={"status": payload.decision, "client_feedback": payload.client_feedback.strip()},
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=404, detail="Milestone not found.")
    return {"milestone": rows[0]}


@router.delete("/client/milestones/{milestone_id}")
async def delete_milestone_client(
    milestone_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "client")
    try:
        await client.request(
            "DELETE",
            "project_milestones",
            bearer_token=token,
            params={"id": f"eq.{milestone_id}", "client_user_id": f"eq.{current_user.id}"},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"deleted": True}


@router.patch("/freelancer/milestones/{milestone_id}")
async def update_milestone_freelancer(
    milestone_id: UUID,
    payload: MilestoneFreelancerUpdateInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    body: dict[str, Any] = {
        "status": payload.status,
        "estimated_progress": 100 if payload.status == "SUBMITTED_FOR_REVIEW" else min(99, payload.estimated_progress),
    }
    if payload.submission_summary.strip():
        body["submission_summary"] = payload.submission_summary.strip()
    if payload.submission_url is not None:
        body["submission_url"] = payload.submission_url
    try:
        rows = await client.request(
            "PATCH",
            "project_milestones",
            bearer_token=token,
            params={"id": f"eq.{milestone_id}", "assigned_freelancer_id": f"eq.{current_user.id}"},
            json_body=body,
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=404, detail="Assigned milestone not found.")
    return {"milestone": rows[0]}


# ── Freelancer Smart Project Matching & Saved Projects ───────────────────────


@router.get("/freelancer/smart-matches")
async def get_smart_project_matches(
    request: Request,
    skill: str = Query(default="", max_length=60),
    category: str = Query(default="", max_length=80),
    complexity: str = Query(default="", max_length=20),
    budget_min: float | None = Query(default=None, ge=0),
    max_duration_days: int | None = Query(default=None, ge=1, le=730),
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    try:
        opps = await client.request("GET", "open_project_opportunities", bearer_token=token, params={"select": "*", "order": "updated_at.desc", "limit": "100"})
        fp_rows = await client.request("GET", "freelancer_profiles", bearer_token=token, params={"user_id": f"eq.{current_user.id}", "select": "*"})
        certs = await client.request("GET", "certificates", bearer_token=token, params={"freelancer_user_id": f"eq.{current_user.id}", "select": "verification_status"})
        saved = await client.request("GET", "freelancer_saved_projects", bearer_token=token, params={"freelancer_user_id": f"eq.{current_user.id}", "select": "project_id"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    fp = fp_rows[0] if isinstance(fp_rows, list) and fp_rows else {}
    verified_certs = sum(1 for c in (certs if isinstance(certs, list) else []) if c.get("verification_status") == "VERIFIED")
    saved_ids = {str(x.get("project_id")) for x in (saved if isinstance(saved, list) else [])}

    skill_low = skill.strip().lower()
    cat_low = category.strip().lower()
    comp_up = complexity.strip().upper()
    out: list[dict[str, Any]] = []
    for op in opps if isinstance(opps, list) else []:
        if comp_up and str(op.get("complexity") or "").upper() != comp_up:
            continue
        if cat_low and cat_low not in str(op.get("category") or "").lower():
            continue
        if skill_low and not any(skill_low in str(s).lower() for s in (op.get("required_skills") or [])):
            continue
        if budget_min is not None and (op.get("budget_max") is None or float(op["budget_max"]) < budget_min):
            continue
        if max_duration_days is not None and (op.get("estimated_duration_days") is None or int(op["estimated_duration_days"]) > max_duration_days):
            continue
        score_info = score_opportunity_match(op, fp, verified_certs)
        out.append({**op, **score_info, "is_saved": str(op.get("project_id")) in saved_ids})

    out.sort(key=lambda item: item["match_percent"], reverse=True)
    return {"matches": out}


@router.get("/freelancer/saved-projects")
async def list_saved_projects(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    try:
        rows = await client.request("GET", "freelancer_saved_projects", bearer_token=token, params={"freelancer_user_id": f"eq.{current_user.id}", "select": "project_id,created_at"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"saved": rows if isinstance(rows, list) else []}


@router.post("/freelancer/saved-projects/{project_id}", status_code=status.HTTP_201_CREATED)
async def save_project_opportunity(
    project_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    try:
        # freelancer_saved_projects intentionally has INSERT-only (no UPDATE) privileges; use ignore-duplicates.
        rows = await client.request(
            "POST",
            "freelancer_saved_projects",
            bearer_token=token,
            params={"on_conflict": "freelancer_user_id,project_id"},
            json_body={"freelancer_user_id": str(current_user.id), "project_id": str(project_id)},
            prefer="resolution=ignore-duplicates,return=representation",
        )
        if not (isinstance(rows, list) and rows):
            rows = await client.request(
                "GET",
                "freelancer_saved_projects",
                bearer_token=token,
                params={
                    "freelancer_user_id": f"eq.{current_user.id}",
                    "project_id": f"eq.{project_id}",
                    "select": "*",
                },
            )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"saved": rows[0] if isinstance(rows, list) and rows else {"project_id": str(project_id)}}


@router.delete("/freelancer/saved-projects/{project_id}")
async def unsave_project_opportunity(
    project_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    try:
        await client.request(
            "DELETE",
            "freelancer_saved_projects",
            bearer_token=token,
            params={"freelancer_user_id": f"eq.{current_user.id}", "project_id": f"eq.{project_id}"},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"deleted": True}


# ── Freelancer Personal Work Planner ─────────────────────────────────────────


@router.get("/freelancer/tasks")
async def list_freelancer_tasks(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    try:
        rows = await client.request("GET", "freelancer_tasks", bearer_token=token, params={"freelancer_user_id": f"eq.{current_user.id}", "select": "*", "order": "due_date.asc.nullslast,created_at.desc"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"tasks": rows if isinstance(rows, list) else []}


@router.post("/freelancer/tasks", status_code=status.HTTP_201_CREATED)
async def create_freelancer_task(
    payload: FreelancerTaskInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    body = {
        "freelancer_user_id": str(current_user.id),
        "selection_id": str(payload.selection_id) if payload.selection_id else None,
        "milestone_id": str(payload.milestone_id) if payload.milestone_id else None,
        "title": payload.title.strip(),
        "notes": payload.notes.strip(),
        "priority": payload.priority,
        "status": "TODO",
        "due_date": payload.due_date.isoformat() if payload.due_date else None,
        "estimated_hours": payload.estimated_hours,
        "ai_suggested": payload.ai_suggested,
    }
    try:
        rows = await client.request("POST", "freelancer_tasks", bearer_token=token, json_body=body, prefer="return=representation")
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"task": rows[0] if isinstance(rows, list) and rows else body}


@router.patch("/freelancer/tasks/{task_id}")
async def update_freelancer_task(
    task_id: UUID,
    payload: FreelancerTaskUpdateInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    updates = payload.model_dump(mode="json", exclude_none=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update.")
    if updates.get("status") == "DONE":
        updates["completed_at"] = datetime.now(timezone.utc).isoformat()
    elif "status" in updates:
        updates["completed_at"] = None
    try:
        rows = await client.request(
            "PATCH",
            "freelancer_tasks",
            bearer_token=token,
            params={"id": f"eq.{task_id}", "freelancer_user_id": f"eq.{current_user.id}"},
            json_body=updates,
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=404, detail="Task not found.")
    return {"task": rows[0]}


@router.delete("/freelancer/tasks/{task_id}")
async def delete_freelancer_task(
    task_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    try:
        await client.request(
            "DELETE",
            "freelancer_tasks",
            bearer_token=token,
            params={"id": f"eq.{task_id}", "freelancer_user_id": f"eq.{current_user.id}"},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"deleted": True}


# ── Portfolio Builder & Client Permission Requests ───────────────────────────


@router.get("/freelancer/portfolio")
async def list_portfolio_items(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    try:
        rows = await client.request("GET", "portfolio_showcase_items", bearer_token=token, params={"freelancer_user_id": f"eq.{current_user.id}", "select": "*", "order": "created_at.desc"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"items": rows if isinstance(rows, list) else []}


@router.post("/freelancer/portfolio", status_code=status.HTTP_201_CREATED)
async def create_portfolio_item(
    payload: PortfolioShowcaseInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    body = {
        "freelancer_user_id": str(current_user.id),
        "title": payload.title.strip(),
        "description": payload.description.strip(),
        "external_url": payload.external_url,
        "skills": payload.skills,
        "visibility": "PRIVATE" if payload.source_project_id else payload.visibility,
        "source_project_id": str(payload.source_project_id) if payload.source_project_id else None,
        "source_submission_id": str(payload.source_submission_id) if payload.source_submission_id else None,
        "client_permission_status": "PENDING" if payload.source_project_id else "NOT_REQUIRED",
    }
    try:
        rows = await client.request("POST", "portfolio_showcase_items", bearer_token=token, json_body=body, prefer="return=representation")
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"item": rows[0] if isinstance(rows, list) and rows else body}


@router.patch("/freelancer/portfolio/{item_id}")
async def update_portfolio_item(
    item_id: UUID,
    payload: PortfolioShowcaseUpdateInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    updates = payload.model_dump(mode="json", exclude_none=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update.")
    try:
        rows = await client.request(
            "PATCH",
            "portfolio_showcase_items",
            bearer_token=token,
            params={"id": f"eq.{item_id}", "freelancer_user_id": f"eq.{current_user.id}"},
            json_body=updates,
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=404, detail="Portfolio item not found.")
    return {"item": rows[0]}


@router.delete("/freelancer/portfolio/{item_id}")
async def delete_portfolio_item(
    item_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    try:
        await client.request(
            "DELETE",
            "portfolio_showcase_items",
            bearer_token=token,
            params={"id": f"eq.{item_id}", "freelancer_user_id": f"eq.{current_user.id}"},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"deleted": True}


@router.get("/client/portfolio-requests")
async def list_client_portfolio_requests(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "client")
    try:
        rows = await client.request("GET", "portfolio_showcase_items", bearer_token=token, params={"client_user_id": f"eq.{current_user.id}", "select": "*", "order": "created_at.desc"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"requests": rows if isinstance(rows, list) else []}


@router.patch("/client/portfolio-requests/{item_id}")
async def decide_portfolio_permission(
    item_id: UUID,
    payload: PortfolioPermissionInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "client")
    try:
        rows = await client.request(
            "PATCH",
            "portfolio_showcase_items",
            bearer_token=token,
            params={"id": f"eq.{item_id}", "client_user_id": f"eq.{current_user.id}"},
            json_body={"client_permission_status": payload.status, "client_permission_note": payload.note.strip()},
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=404, detail="Portfolio permission request not found.")
    return {"item": rows[0]}


# ── Certificate Expiry Reminders & Freelancer Performance ────────────────────


@router.get("/freelancer/certificate-reminders")
async def get_certificate_reminders(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    try:
        certs = await client.request(
            "GET",
            "certificates",
            bearer_token=token,
            params={"freelancer_user_id": f"eq.{current_user.id}", "select": "id,title,issuing_organization,issue_date,expiry_date,verification_status,expiry_reminder_days"},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    today = date.today()
    reminders: list[dict[str, Any]] = []
    for c in certs if isinstance(certs, list) else []:
        raw_exp = c.get("expiry_date")
        if not raw_exp:
            continue
        try:
            exp = date.fromisoformat(str(raw_exp)[:10])
        except ValueError:
            continue
        days_left = (exp - today).days
        window = int(c.get("expiry_reminder_days") or 30)
        if days_left < 0:
            reminders.append({**c, "reminder_state": "EXPIRED", "days_remaining": days_left})
        elif days_left <= window:
            reminders.append({**c, "reminder_state": "EXPIRING_SOON", "days_remaining": days_left})
        else:
            reminders.append({**c, "reminder_state": "VALID", "days_remaining": days_left})
    return {"reminders": reminders}


@router.patch("/freelancer/certificates/{cert_id}/reminder")
async def update_certificate_reminder(
    cert_id: UUID,
    payload: CertificateReminderUpdateInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    try:
        rows = await client.request(
            "PATCH",
            "certificates",
            bearer_token=token,
            params={"id": f"eq.{cert_id}", "freelancer_user_id": f"eq.{current_user.id}"},
            json_body={"expiry_reminder_days": payload.expiry_reminder_days},
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=404, detail="Certificate not found.")
    return {"certificate": rows[0]}


@router.get("/freelancer/performance")
async def get_freelancer_performance(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    """Transparent performance metrics computed strictly from real DB records."""
    client = _rest(request)
    await _require(client, current_user, token, "freelancer")
    try:
        sels = await client.request("GET", "project_freelancer_selections", bearer_token=token, params={"freelancer_user_id": f"eq.{current_user.id}", "select": "id,workflow_status"})
        milestones = await client.request("GET", "project_milestones", bearer_token=token, params={"assigned_freelancer_id": f"eq.{current_user.id}", "select": "status,due_date,approved_at"})
        subs = await client.request("GET", "project_submissions", bearer_token=token, params={"freelancer_user_id": f"eq.{current_user.id}", "select": "status"})
        reviews = await client.request("GET", "project_reviews", bearer_token=token, params={"reviewee_user_id": f"eq.{current_user.id}", "reviewer_role": "eq.client", "select": "rating,comment,created_at"})
        certs = await client.request("GET", "certificates", bearer_token=token, params={"freelancer_user_id": f"eq.{current_user.id}", "select": "verification_status"})
        portfolio = await client.request("GET", "portfolio_showcase_items", bearer_token=token, params={"freelancer_user_id": f"eq.{current_user.id}", "select": "visibility"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    s_list = sels if isinstance(sels, list) else []
    m_list = milestones if isinstance(milestones, list) else []
    sub_list = subs if isinstance(subs, list) else []
    r_list = reviews if isinstance(reviews, list) else []
    c_list = certs if isinstance(certs, list) else []
    p_list = portfolio if isinstance(portfolio, list) else []

    approved_ms = [m for m in m_list if m.get("status") == "APPROVED"]
    with_due = [m for m in approved_ms if m.get("due_date") and m.get("approved_at")]
    on_time = sum(1 for m in with_due if str(m["approved_at"])[:10] <= str(m["due_date"])[:10])
    avg_rating = round(sum(int(r["rating"]) for r in r_list) / len(r_list), 2) if len(r_list) >= 1 else None

    return {
        "metrics": {
            "completed_projects": sum(1 for s in s_list if s.get("workflow_status") == "COMPLETED"),
            "active_projects": sum(1 for s in s_list if s.get("workflow_status") in ("ACCEPTED", "WORK_IN_PROGRESS", "SUBMITTED_FOR_REVIEW", "REVISION_REQUESTED")),
            "pending_invitations": sum(1 for s in s_list if s.get("workflow_status") == "INVITED"),
            "approved_milestones": len(approved_ms),
            "on_time_milestone_percent": round(100 * on_time / len(with_due)) if with_due else None,
            "revision_requests": sum(1 for s in sub_list if s.get("status") == "REVISION_REQUESTED"),
            "verified_certificates": sum(1 for c in c_list if c.get("verification_status") == "VERIFIED"),
            "total_certificates": len(c_list),
            "public_portfolio_items": sum(1 for p in p_list if p.get("visibility") == "PUBLIC"),
            "review_count": len(r_list),
            "average_rating": avg_rating,
            "reviews": r_list,
        },
        "explanations": {
            "on_time_milestone_percent": "Calculated only from approved milestones that have a due_date (approved_at <= due_date).",
            "average_rating": "Mean of verified client reviews on completed projects. Shown as unavailable when no reviews exist.",
        },
    }


# ── Shared: Conversations, Read Receipts & Private File Attachments ──────────


@router.get("/conversations")
async def list_conversations(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    try:
        sels = await client.request("GET", "project_freelancer_selections", bearer_token=token, params={"select": "id,project_id,client_user_id,freelancer_user_id,shared_project_title,shared_organization_name,workflow_status,updated_at", "order": "updated_at.desc"})
        msgs = await client.request("GET", "project_messages", bearer_token=token, params={"select": "id,selection_id,sender_user_id,sender_role,body,read_at,created_at", "order": "created_at.desc", "limit": "500"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    latest_by_sel: dict[str, dict[str, Any]] = {}
    unread_by_sel: dict[str, int] = {}
    for m in msgs if isinstance(msgs, list) else []:
        sid = str(m.get("selection_id"))
        if sid not in latest_by_sel:
            latest_by_sel[sid] = m
        if str(m.get("sender_user_id")) != str(current_user.id) and not m.get("read_at"):
            unread_by_sel[sid] = unread_by_sel.get(sid, 0) + 1

    convos = [
        {**s, "latest_message": latest_by_sel.get(str(s["id"])), "unread_count": unread_by_sel.get(str(s["id"]), 0)}
        for s in (sels if isinstance(sels, list) else [])
    ]
    return {"role": role, "conversations": convos}


@router.post("/selections/{selection_id}/messages/read")
async def mark_messages_read(
    selection_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    try:
        await client.request(
            "PATCH",
            "project_messages",
            bearer_token=token,
            params={"selection_id": f"eq.{selection_id}", "sender_user_id": f"neq.{current_user.id}", "read_at": "is.null"},
            json_body={"read_at": datetime.now(timezone.utc).isoformat()},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"marked_read": True}


@router.get("/selections/{selection_id}/attachments")
async def list_selection_attachments(
    selection_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    try:
        rows = await client.request(
            "GET",
            "project_attachments",
            bearer_token=token,
            params={"selection_id": f"eq.{selection_id}", "select": "id,project_id,selection_id,uploader_role,original_filename,mime_type,file_size_bytes,created_at", "order": "created_at.desc"},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"attachments": rows if isinstance(rows, list) else []}


@router.post("/selections/{selection_id}/attachments", status_code=status.HTTP_201_CREATED)
async def upload_selection_attachment(
    selection_id: UUID,
    request: Request,
    file: UploadFile = File(...),
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    data = await file.read(MAX_ATTACHMENT_BYTES + 1)
    if not data:
        raise HTTPException(status_code=400, detail="File is empty.")
    if len(data) > MAX_ATTACHMENT_BYTES:
        raise HTTPException(status_code=413, detail="Attachment exceeds 10 MB limit.")
    safe_name = sanitize_filename(file.filename or "attachment")
    mime_type, ext = _detect_attachment_mime(data, safe_name)
    if not mime_type or not ext:
        raise HTTPException(status_code=400, detail="Allowed types: PDF, PNG, JPEG, WEBP, TXT, MD, CSV, ZIP.")
    try:
        sel_rows = await client.request("GET", "project_freelancer_selections", bearer_token=token, params={"id": f"eq.{selection_id}", "select": "id,project_id"})
        if not isinstance(sel_rows, list) or not sel_rows:
            raise HTTPException(status_code=404, detail="Project collaboration not found.")
        proj_id = sel_rows[0]["project_id"]
        att_id = uuid4()
        storage_path = f"{selection_id}/{att_id}.{ext}"
        await client.upload_storage_object(
            bucket="project-attachments",
            storage_path=storage_path,
            content=data,
            content_type=mime_type,
            bearer_token=token,
        )
        rows = await client.request(
            "POST",
            "project_attachments",
            bearer_token=token,
            json_body={
                "id": str(att_id),
                "project_id": proj_id,
                "selection_id": str(selection_id),
                "uploader_user_id": str(current_user.id),
                "uploader_role": role,
                "storage_path": storage_path,
                "original_filename": safe_name,
                "mime_type": mime_type,
                "file_size_bytes": len(data),
                "sha256_hash": hashlib.sha256(data).hexdigest(),
            },
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"attachment": rows[0] if isinstance(rows, list) and rows else {}}


@router.get("/attachments/{attachment_id}/download")
async def download_selection_attachment(
    attachment_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    try:
        rows = await client.request("GET", "project_attachments", bearer_token=token, params={"id": f"eq.{attachment_id}", "select": "storage_path,original_filename"})
        if not isinstance(rows, list) or not rows:
            raise HTTPException(status_code=404, detail="Attachment not found.")
        signed = await client.create_signed_download_url(
            bucket="project-attachments",
            storage_path=rows[0]["storage_path"],
            bearer_token=token,
            expires_in_seconds=60,
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"signed_url": signed, "expires_in_seconds": 60, "filename": rows[0]["original_filename"]}


# ── Timeline, Notifications, Meetings, Reviews, Disputes, History, Health ────


@router.get("/projects/{project_id}/timeline")
async def get_project_timeline(
    project_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    try:
        rows = await client.request("GET", "project_activity_logs", bearer_token=token, params={"project_id": f"eq.{project_id}", "select": "*", "order": "created_at.desc", "limit": "100"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"events": rows if isinstance(rows, list) else []}


@router.get("/notifications")
async def list_notifications(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    try:
        rows = await client.request("GET", "notifications", bearer_token=token, params={"user_id": f"eq.{current_user.id}", "select": "*", "order": "created_at.desc", "limit": "100"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    items = rows if isinstance(rows, list) else []
    return {"notifications": items, "unread_count": sum(1 for n in items if not n.get("is_read"))}


@router.post("/notifications/{notif_id}/read")
async def mark_notification_read(
    notif_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    try:
        await client.request("PATCH", "notifications", bearer_token=token, params={"id": f"eq.{notif_id}", "user_id": f"eq.{current_user.id}"}, json_body={"is_read": True, "read_at": datetime.now(timezone.utc).isoformat()})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"read": True}


@router.post("/notifications/read-all")
async def mark_all_notifications_read(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    try:
        await client.request("PATCH", "notifications", bearer_token=token, params={"user_id": f"eq.{current_user.id}", "is_read": "eq.false"}, json_body={"is_read": True, "read_at": datetime.now(timezone.utc).isoformat()})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"marked_all_read": True}


@router.get("/meetings")
async def list_meetings(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    try:
        rows = await client.request("GET", "project_meetings", bearer_token=token, params={"select": "*", "order": "start_at.asc", "limit": "100"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"meetings": rows if isinstance(rows, list) else []}


@router.post("/selections/{selection_id}/meetings", status_code=status.HTTP_201_CREATED)
async def propose_meeting(
    selection_id: UUID,
    payload: MeetingInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    if payload.end_at <= payload.start_at:
        raise HTTPException(status_code=400, detail="End time must be after start time.")
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    try:
        sel_rows = await client.request("GET", "project_freelancer_selections", bearer_token=token, params={"id": f"eq.{selection_id}", "select": "id,project_id"})
        if not isinstance(sel_rows, list) or not sel_rows:
            raise HTTPException(status_code=404, detail="Project collaboration not found.")
        body = {
            "project_id": sel_rows[0]["project_id"],
            "selection_id": str(selection_id),
            "proposed_by_user_id": str(current_user.id),
            "proposed_by_role": role,
            "title": payload.title.strip(),
            "agenda": payload.agenda.strip(),
            "start_at": payload.start_at.isoformat(),
            "end_at": payload.end_at.isoformat(),
            "timezone": payload.timezone,
            "meeting_url": payload.meeting_url,
            "location": payload.location.strip(),
        }
        rows = await client.request("POST", "project_meetings", bearer_token=token, json_body=body, prefer="return=representation")
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"meeting": rows[0] if isinstance(rows, list) and rows else body}


@router.patch("/meetings/{meeting_id}")
async def update_meeting(
    meeting_id: UUID,
    payload: MeetingUpdateInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    updates = payload.model_dump(mode="json", exclude_none=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update.")
    try:
        rows = await client.request("PATCH", "project_meetings", bearer_token=token, params={"id": f"eq.{meeting_id}"}, json_body=updates, prefer="return=representation")
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=404, detail="Meeting not found.")
    return {"meeting": rows[0]}


@router.get("/reviews")
async def list_reviews(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    try:
        rows = await client.request("GET", "project_reviews", bearer_token=token, params={"select": "*", "order": "created_at.desc", "limit": "100"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"reviews": rows if isinstance(rows, list) else []}


@router.post("/selections/{selection_id}/reviews", status_code=status.HTTP_201_CREATED)
async def submit_project_review(
    selection_id: UUID,
    payload: ProjectReviewInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    try:
        sel_rows = await client.request("GET", "project_freelancer_selections", bearer_token=token, params={"id": f"eq.{selection_id}", "select": "id,project_id,client_user_id,freelancer_user_id,workflow_status"})
        if not isinstance(sel_rows, list) or not sel_rows:
            raise HTTPException(status_code=404, detail="Project collaboration not found.")
        sel = sel_rows[0]
        if sel.get("workflow_status") != "COMPLETED":
            raise HTTPException(status_code=400, detail="Reviews are only allowed after project completion.")
        reviewee_id = sel["freelancer_user_id"] if role == "client" else sel["client_user_id"]
        rows = await client.request(
            "POST",
            "project_reviews",
            bearer_token=token,
            json_body={
                "project_id": sel["project_id"],
                "selection_id": sel["id"],
                "reviewer_user_id": str(current_user.id),
                "reviewee_user_id": reviewee_id,
                "reviewer_role": role,
                "rating": payload.rating,
                "category_ratings": payload.category_ratings,
                "comment": payload.comment.strip(),
            },
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"review": rows[0] if isinstance(rows, list) and rows else {}}


@router.get("/disputes")
async def list_disputes(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    try:
        rows = await client.request("GET", "project_disputes", bearer_token=token, params={"select": "*", "order": "created_at.desc"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {
        "disputes": rows if isinstance(rows, list) else [],
        "resolution_notice": "Disputes cannot be resolved unilaterally by clients or freelancers; an authorized platform reviewer is required.",
    }


@router.post("/selections/{selection_id}/disputes", status_code=status.HTTP_201_CREATED)
async def create_dispute(
    selection_id: UUID,
    payload: DisputeInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    try:
        sel_rows = await client.request("GET", "project_freelancer_selections", bearer_token=token, params={"id": f"eq.{selection_id}", "select": "id,project_id"})
        if not isinstance(sel_rows, list) or not sel_rows:
            raise HTTPException(status_code=404, detail="Project collaboration not found.")
        rows = await client.request(
            "POST",
            "project_disputes",
            bearer_token=token,
            json_body={
                "project_id": sel_rows[0]["project_id"],
                "selection_id": str(selection_id),
                "milestone_id": str(payload.milestone_id) if payload.milestone_id else None,
                "opened_by_user_id": str(current_user.id),
                "opened_by_role": role,
                "category": payload.category,
                "description": payload.description.strip(),
                "evidence_links": payload.evidence_links,
            },
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"dispute": rows[0] if isinstance(rows, list) and rows else {}}


@router.get("/disputes/{dispute_id}/messages")
async def list_dispute_messages(
    dispute_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    try:
        rows = await client.request("GET", "dispute_messages", bearer_token=token, params={"dispute_id": f"eq.{dispute_id}", "select": "*", "order": "created_at.asc"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"messages": rows if isinstance(rows, list) else []}


@router.post("/disputes/{dispute_id}/messages", status_code=status.HTTP_201_CREATED)
async def add_dispute_message(
    dispute_id: UUID,
    payload: DisputeMessageInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    try:
        rows = await client.request(
            "POST",
            "dispute_messages",
            bearer_token=token,
            json_body={
                "dispute_id": str(dispute_id),
                "sender_user_id": str(current_user.id),
                "sender_role": role,
                "body": payload.body.strip(),
                "evidence_url": payload.evidence_url,
            },
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"message": rows[0] if isinstance(rows, list) and rows else {}}


@router.get("/history")
async def get_project_history(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    try:
        sels = await client.request("GET", "project_freelancer_selections", bearer_token=token, params={"select": "*", "order": "updated_at.desc"})
        reviews = await client.request("GET", "project_reviews", bearer_token=token, params={"select": "*"})
        projects = (
            await client.request("GET", "client_projects", bearer_token=token, params={"client_user_id": f"eq.{current_user.id}", "status": "in.(COMPLETED,ARCHIVED)", "select": "*", "order": "updated_at.desc"})
            if role == "client"
            else []
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    historical_sels = [s for s in (sels if isinstance(sels, list) else []) if s.get("workflow_status") in ("COMPLETED", "DECLINED")]
    return {"role": role, "archived_projects": projects if isinstance(projects, list) else [], "collaborations": historical_sels, "reviews": reviews if isinstance(reviews, list) else []}


@router.get("/health-overview")
async def get_health_overview(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    try:
        if role == "client":
            projects = await client.request("GET", "client_projects", bearer_token=token, params={"client_user_id": f"eq.{current_user.id}", "select": "id,title,status,deadline,progress_percent,approved_brief_snapshot", "order": "updated_at.desc", "limit": "20"})
        else:
            sels = await client.request("GET", "project_freelancer_selections", bearer_token=token, params={"freelancer_user_id": f"eq.{current_user.id}", "select": "id,project_id,shared_project_title,workflow_status,shared_deadline,progress_percent,shared_approved_brief", "order": "updated_at.desc", "limit": "20"})
            projects = [
                {"id": s["project_id"], "selection_id": s["id"], "title": s["shared_project_title"], "status": s["workflow_status"], "deadline": s.get("shared_deadline"), "progress_percent": s.get("progress_percent", 0), "approved_brief_snapshot": s.get("shared_approved_brief")}
                for s in (sels if isinstance(sels, list) else [])
                if s.get("workflow_status") != "DECLINED"
            ]
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    reports: list[dict[str, Any]] = []
    for p in projects if isinstance(projects, list) else []:
        pid = p["id"]
        try:
            ms = await client.request("GET", "project_milestones", bearer_token=token, params={"project_id": f"eq.{pid}", "select": "status,due_date,estimated_progress"})
            subs = await client.request("GET", "project_submissions", bearer_token=token, params={"project_id": f"eq.{pid}", "select": "status"})
            logs = await client.request("GET", "project_activity_logs", bearer_token=token, params={"project_id": f"eq.{pid}", "select": "created_at", "order": "created_at.desc", "limit": "1"})
        except SupabaseRestError:
            ms, subs, logs = [], [], []
        health = compute_project_health(
            project=p,
            milestones=ms if isinstance(ms, list) else [],
            submissions=subs if isinstance(subs, list) else [],
            activity_logs=logs if isinstance(logs, list) else [],
        )
        reports.append({"project_id": pid, "title": p["title"], "status": p["status"], "progress_percent": p.get("progress_percent", 0), **health})
    return {"role": role, "projects": reports}


@router.get("/projects/{project_id}/health")
async def get_single_project_health(
    project_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    try:
        if role == "client":
            p_rows = await client.request("GET", "client_projects", bearer_token=token, params={"id": f"eq.{project_id}", "client_user_id": f"eq.{current_user.id}", "select": "*"})
            if not isinstance(p_rows, list) or not p_rows:
                raise HTTPException(status_code=404, detail="Project not found.")
            proj = p_rows[0]
            sel_id = None
        else:
            s_rows = await client.request("GET", "project_freelancer_selections", bearer_token=token, params={"project_id": f"eq.{project_id}", "freelancer_user_id": f"eq.{current_user.id}", "select": "*"})
            if not isinstance(s_rows, list) or not s_rows:
                raise HTTPException(status_code=404, detail="Assigned project not found.")
            s = s_rows[0]
            sel_id = s["id"]
            proj = {"id": s["project_id"], "title": s["shared_project_title"], "status": s["workflow_status"], "deadline": s.get("shared_deadline"), "approved_brief_snapshot": s.get("shared_approved_brief")}
        ms = await client.request("GET", "project_milestones", bearer_token=token, params={"project_id": f"eq.{project_id}", "select": "*"})
        subs = await client.request("GET", "project_submissions", bearer_token=token, params={"project_id": f"eq.{project_id}", "select": "*"})
        logs = await client.request("GET", "project_activity_logs", bearer_token=token, params={"project_id": f"eq.{project_id}", "select": "created_at", "order": "created_at.desc", "limit": "5"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    health = compute_project_health(
        project=proj,
        milestones=ms if isinstance(ms, list) else [],
        submissions=subs if isinstance(subs, list) else [],
        activity_logs=logs if isinstance(logs, list) else [],
    )
    try:
        await client.request(
            "POST",
            "project_health_snapshots",
            bearer_token=token,
            json_body={
                "project_id": str(project_id),
                "selection_id": sel_id,
                "health_status": health["health_status"],
                "score": health["score"],
                "evidence": health["evidence"],
                "risk_factors": health["risk_factors"],
                "client_actions": health["client_actions"],
                "freelancer_actions": health["freelancer_actions"],
                "ai_explanation": health["ai_explanation"],
            },
        )
    except SupabaseRestError:
        pass
    return {"project_id": str(project_id), "title": proj["title"], **health}
