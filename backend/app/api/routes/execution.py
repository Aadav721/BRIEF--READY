"""Improvement 1: AI-Powered End-to-End Project Execution Intelligence routes."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status

from app.core.auth import AuthenticatedUser, get_current_user
from app.db.supabase_rest import SupabaseRestClient, SupabaseRestError
from app.schemas.round3 import (
    ApproveExecutionPlanInput,
    ExecutionPlanGenerateInput,
    ExecutionTaskCreateInput,
    ExecutionTaskUpdateInput,
)
from app.services.ai.base import (
    AIProviderAuthError,
    AIProviderInvalidResponseError,
    AIProviderNotConfiguredError,
    AIProviderRateLimitError,
    AIProviderTimeoutError,
    AIProviderUnavailableError,
)
from app.services.ai.platform_ai import compute_project_health
from app.services.ai.round3_ai import analyze_execution_risk_ai, generate_execution_plan_ai

router = APIRouter(prefix="/api/v1/execution", tags=["execution"])

_MIGRATION_HINT = (
    "Round 3 database schema migration (docs/migrations/20261224_round3_platform_upgrades.sql) "
    "must be applied in Supabase before persisting execution plans and tasks."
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
        or "relation " in msg
    )


def _http_err(exc: SupabaseRestError) -> HTTPException:
    if _is_missing_relation(exc):
        return HTTPException(status_code=503, detail=_MIGRATION_HINT)
    return HTTPException(status_code=exc.status_code, detail=str(exc))


def _ai_err(exc: Exception) -> HTTPException:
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
    return HTTPException(status_code=502, detail="AI execution request failed safely.")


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
    if role not in ("client", "freelancer", "admin"):
        raise HTTPException(status_code=403, detail="Complete role setup first.")
    return role


def _compute_progress(tasks: list[dict[str, Any]]) -> dict[str, Any]:
    total = len(tasks)
    counts = {"NOT_STARTED": 0, "IN_PROGRESS": 0, "BLOCKED": 0, "COMPLETED": 0}
    for t in tasks:
        st = str(t.get("status") or "NOT_STARTED").upper()
        if st in counts:
            counts[st] += 1
    pct = round(100 * counts["COMPLETED"] / total) if total > 0 else 0
    return {"total": total, "counts": counts, "percent_completed": pct}


def _detect_dependency_warnings(tasks: list[dict[str, Any]]) -> list[str]:
    by_key = {str(t.get("task_key")): t for t in tasks}
    warnings: list[str] = []
    for t in tasks:
        deps = t.get("dependencies") or []
        if not isinstance(deps, list):
            continue
        t_status = str(t.get("status") or "NOT_STARTED")
        for dep_key in deps:
            dep = by_key.get(str(dep_key))
            if not dep:
                warnings.append(f"Task '{t.get('task_key')}' references unknown dependency '{dep_key}'.")
            elif t_status in ("IN_PROGRESS", "COMPLETED") and dep.get("status") != "COMPLETED":
                warnings.append(
                    f"Task '{t.get('task_key')}' is {t_status} while prerequisite '{dep_key}' is {dep.get('status')}."
                )
    return warnings


@router.post("/projects/{project_id}/generate-plan", status_code=status.HTTP_201_CREATED)
async def generate_execution_plan(
    project_id: UUID,
    payload: ExecutionPlanGenerateInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    """Client-only: convert approved brief into structured milestones, tasks, dependencies & risks."""
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    if role != "client":
        raise HTTPException(status_code=403, detail="Execution plan generation is restricted to clients.")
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
        ms_rows = await client.request(
            "GET",
            "project_milestones",
            bearer_token=token,
            params={"project_id": f"eq.{project_id}", "select": "*", "order": "sort_order.asc"},
        )
        existing_ms = ms_rows if isinstance(ms_rows, list) else []
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    existing_tasks: list[dict[str, Any]] = []
    migration_ready = True
    next_version = 1
    try:
        plan_rows = await client.request(
            "GET",
            "execution_plans",
            bearer_token=token,
            params={"project_id": f"eq.{project_id}", "select": "version", "order": "version.desc", "limit": "1"},
        )
        if isinstance(plan_rows, list) and plan_rows:
            next_version = int(plan_rows[0].get("version") or 0) + 1
        task_rows = await client.request(
            "GET",
            "execution_tasks",
            bearer_token=token,
            params={"project_id": f"eq.{project_id}", "select": "task_key,title,status"},
        )
        existing_tasks = task_rows if isinstance(task_rows, list) else []
    except SupabaseRestError as exc:
        if _is_missing_relation(exc):
            migration_ready = False
        else:
            raise _http_err(exc) from exc

    try:
        ai_out, model_name = await generate_execution_plan_ai(
            request.app.state.settings,
            project=proj,
            existing_milestones=existing_ms,
            existing_tasks=existing_tasks,
            planning_notes=payload.planning_notes,
        )
    except Exception as exc:
        raise _ai_err(exc) from exc

    base_day = date.today()
    milestones_json = []
    for idx, m in enumerate(ai_out.milestones[:15]):
        offset = max(1, min(730, int(m.suggested_days_from_start or (idx + 1) * 7)))
        milestones_json.append(
            {
                "title": m.title[:200],
                "description": m.description[:2000],
                "suggested_due_date": (base_day + timedelta(days=offset)).isoformat(),
                "expected_deliverables": [str(x)[:200] for x in m.expected_deliverables[:15]],
                "acceptance_criteria": [str(x)[:250] for x in m.acceptance_criteria[:15]],
                "dependencies": [str(x)[:100] for x in m.dependencies[:10]],
            }
        )

    plan_payload = {
        "project_id": str(project_id),
        "client_user_id": str(current_user.id),
        "version": next_version,
        "summary": ai_out.summary[:4000],
        "suggested_milestones": milestones_json,
        "missing_tasks": [str(x)[:300] for x in ai_out.missing_tasks[:20]],
        "risk_status": ai_out.risk_status,
        "risk_explanation": ai_out.risk_explanation[:4000],
        "risk_recommendations": [str(x)[:300] for x in ai_out.risk_recommendations[:20]],
        "provider_name": "gemini",
        "model_name": model_name,
    }

    if not migration_ready:
        return {
            "persisted": False,
            "migration_required": True,
            "notice": _MIGRATION_HINT,
            "plan": {**plan_payload, "client_approved": False},
            "tasks": [
                {
                    "task_key": t.task_key[:40],
                    "title": t.title[:200],
                    "description": t.description[:2000],
                    "milestone_title": t.milestone_title[:200],
                    "priority": t.priority,
                    "status": "NOT_STARTED",
                    "estimated_hours": max(0.5, min(500.0, float(t.estimated_hours or 2.0))),
                    "suggested_due_date": (base_day + timedelta(days=max(1, min(730, int(t.suggested_days_from_start or 7))))).isoformat(),
                    "dependencies": [str(x)[:40] for x in t.dependencies[:10]],
                    "acceptance_criteria": [str(x)[:250] for x in t.acceptance_criteria[:10]],
                    "ai_generated": True,
                }
                for t in ai_out.tasks[:40]
            ],
            "disclaimer": "AI-generated draft execution plan — client review and approval required. Deadlines are suggestions only.",
        }

    try:
        sel_rows = await client.request(
            "GET",
            "project_freelancer_selections",
            bearer_token=token,
            params={
                "project_id": f"eq.{project_id}",
                "workflow_status": "in.(ACCEPTED,WORK_IN_PROGRESS,SUBMITTED_FOR_REVIEW,REVISION_REQUESTED)",
                "select": "freelancer_user_id",
                "limit": "1",
            },
        )
        assigned_fl = sel_rows[0]["freelancer_user_id"] if isinstance(sel_rows, list) and sel_rows else None

        saved_plans = await client.request(
            "POST",
            "execution_plans",
            bearer_token=token,
            json_body=plan_payload,
            prefer="return=representation",
        )
        saved_plan = saved_plans[0] if isinstance(saved_plans, list) and saved_plans else plan_payload
        plan_id = saved_plan.get("id")

        existing_keys = {str(t.get("task_key")) for t in existing_tasks}
        created_tasks: list[dict[str, Any]] = []
        for idx, t in enumerate(ai_out.tasks[:40]):
            raw_key = "".join(ch for ch in (t.task_key or f"T-{idx + 1}") if ch.isalnum() or ch in "-_")[:32] or f"T-{idx + 1}"
            key = raw_key
            suffix = 1
            while key in existing_keys:
                key = f"{raw_key}-v{next_version}-{suffix}"[:40]
                suffix += 1
            existing_keys.add(key)

            offset = max(1, min(730, int(t.suggested_days_from_start or 7)))
            task_body = {
                "plan_id": plan_id,
                "project_id": str(project_id),
                "client_user_id": str(current_user.id),
                "assigned_freelancer_id": assigned_fl,
                "task_key": key,
                "title": t.title[:200],
                "description": t.description[:3000],
                "acceptance_criteria": [str(x)[:250] for x in t.acceptance_criteria[:15]],
                "dependencies": [str(x)[:40] for x in t.dependencies[:15]],
                "priority": t.priority,
                "status": "NOT_STARTED",
                "estimated_hours": max(0.5, min(500.0, float(t.estimated_hours or 2.0))),
                "suggested_due_date": (base_day + timedelta(days=offset)).isoformat(),
                "ai_generated": True,
                "sort_order": idx,
            }
            res_t = await client.request(
                "POST",
                "execution_tasks",
                bearer_token=token,
                json_body=task_body,
                prefer="return=representation",
            )
            if isinstance(res_t, list) and res_t:
                created_tasks.append(res_t[0])
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    return {
        "persisted": True,
        "migration_required": False,
        "plan": saved_plan,
        "tasks": created_tasks,
        "disclaimer": "AI-generated draft execution plan — review and approve before treating as agreed scope. No existing deadlines were changed.",
    }


@router.get("/projects/{project_id}/plan")
async def get_project_execution_plan(
    project_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    """Party-scoped read of latest execution plan, tasks, progress & dependency warnings."""
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    try:
        plans = await client.request(
            "GET",
            "execution_plans",
            bearer_token=token,
            params={"project_id": f"eq.{project_id}", "select": "*", "order": "version.desc", "limit": "5"},
        )
        tasks = await client.request(
            "GET",
            "execution_tasks",
            bearer_token=token,
            params={"project_id": f"eq.{project_id}", "select": "*", "order": "sort_order.asc,created_at.asc"},
        )
    except SupabaseRestError as exc:
        if _is_missing_relation(exc):
            return {
                "migration_required": True,
                "notice": _MIGRATION_HINT,
                "role": role,
                "latest_plan": None,
                "plans": [],
                "tasks": [],
                "progress": _compute_progress([]),
                "dependency_warnings": [],
            }
        raise _http_err(exc) from exc

    p_list = plans if isinstance(plans, list) else []
    t_list = tasks if isinstance(tasks, list) else []
    return {
        "migration_required": False,
        "role": role,
        "latest_plan": p_list[0] if p_list else None,
        "plans": p_list,
        "tasks": t_list,
        "progress": _compute_progress(t_list),
        "dependency_warnings": _detect_dependency_warnings(t_list),
    }


@router.patch("/plans/{plan_id}/approve")
async def approve_execution_plan(
    plan_id: UUID,
    payload: ApproveExecutionPlanInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    """Client-only: review & approve execution plan; optionally create suggested milestones."""
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    if role != "client":
        raise HTTPException(status_code=403, detail="Only clients can approve execution plans.")
    try:
        rows = await client.request(
            "PATCH",
            "execution_plans",
            bearer_token=token,
            params={"id": f"eq.{plan_id}", "client_user_id": f"eq.{current_user.id}"},
            json_body={
                "client_approved": True,
                "approved_at": datetime.now(timezone.utc).isoformat(),
            },
            prefer="return=representation",
        )
        if not isinstance(rows, list) or not rows:
            raise HTTPException(status_code=404, detail="Execution plan not found.")
        plan = rows[0]

        imported_milestones: list[dict[str, Any]] = []
        if payload.import_milestones and isinstance(plan.get("suggested_milestones"), list):
            sel_rows = await client.request(
                "GET",
                "project_freelancer_selections",
                bearer_token=token,
                params={
                    "project_id": f"eq.{plan['project_id']}",
                    "workflow_status": "neq.DECLINED",
                    "select": "id,freelancer_user_id",
                    "limit": "1",
                },
            )
            sel = sel_rows[0] if isinstance(sel_rows, list) and sel_rows else None
            assigned_id = str(payload.assign_freelancer_id) if payload.assign_freelancer_id else (sel.get("freelancer_user_id") if sel else None)
            existing_ms = await client.request(
                "GET",
                "project_milestones",
                bearer_token=token,
                params={"project_id": f"eq.{plan['project_id']}", "select": "title"},
            )
            existing_titles = {str(m.get("title") or "").strip().lower() for m in (existing_ms if isinstance(existing_ms, list) else [])}
            for idx, m in enumerate(plan["suggested_milestones"][:15]):
                title = str(m.get("title") or "").strip()[:200]
                if not title or title.lower() in existing_titles:
                    continue
                ms_body = {
                    "project_id": plan["project_id"],
                    "client_user_id": str(current_user.id),
                    "selection_id": sel.get("id") if sel else None,
                    "assigned_freelancer_id": assigned_id,
                    "title": title,
                    "description": str(m.get("description") or "")[:4000],
                    "expected_deliverables": m.get("expected_deliverables") or [],
                    "due_date": m.get("suggested_due_date"),
                    "sort_order": len(existing_titles) + idx,
                }
                created = await client.request(
                    "POST",
                    "project_milestones",
                    bearer_token=token,
                    json_body=ms_body,
                    prefer="return=representation",
                )
                if isinstance(created, list) and created:
                    imported_milestones.append(created[0])
                    existing_titles.add(title.lower())
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    return {"plan": plan, "imported_milestones": imported_milestones}


@router.get("/freelancer/my-tasks")
async def list_my_execution_tasks(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    """Freelancer personal execution task dashboard across assigned projects."""
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    if role != "freelancer":
        raise HTTPException(status_code=403, detail="This endpoint requires a freelancer account.")
    try:
        tasks = await client.request(
            "GET",
            "execution_tasks",
            bearer_token=token,
            params={
                "assigned_freelancer_id": f"eq.{current_user.id}",
                "select": "*",
                "order": "suggested_due_date.asc.nullslast,sort_order.asc",
            },
        )
    except SupabaseRestError as exc:
        if _is_missing_relation(exc):
            return {
                "migration_required": True,
                "notice": _MIGRATION_HINT,
                "tasks": [],
                "progress": _compute_progress([]),
                "dependency_warnings": [],
            }
        raise _http_err(exc) from exc
    t_list = tasks if isinstance(tasks, list) else []
    return {
        "migration_required": False,
        "tasks": t_list,
        "progress": _compute_progress(t_list),
        "dependency_warnings": _detect_dependency_warnings(t_list),
    }


@router.post("/projects/{project_id}/tasks", status_code=status.HTTP_201_CREATED)
async def create_execution_task(
    project_id: UUID,
    payload: ExecutionTaskCreateInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    if role != "client":
        raise HTTPException(status_code=403, detail="Only clients can add project execution tasks.")
    body = {
        "project_id": str(project_id),
        "client_user_id": str(current_user.id),
        "milestone_id": str(payload.milestone_id) if payload.milestone_id else None,
        "assigned_freelancer_id": str(payload.assigned_freelancer_id) if payload.assigned_freelancer_id else None,
        "task_key": payload.task_key.strip(),
        "title": payload.title.strip(),
        "description": payload.description.strip(),
        "acceptance_criteria": payload.acceptance_criteria,
        "dependencies": payload.dependencies,
        "priority": payload.priority,
        "status": "NOT_STARTED",
        "estimated_hours": payload.estimated_hours,
        "suggested_due_date": payload.suggested_due_date.isoformat() if payload.suggested_due_date else None,
        "ai_generated": False,
    }
    try:
        rows = await client.request("POST", "execution_tasks", bearer_token=token, json_body=body, prefer="return=representation")
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"task": rows[0] if isinstance(rows, list) and rows else body}


@router.patch("/tasks/{task_id}")
async def update_execution_task(
    task_id: UUID,
    payload: ExecutionTaskUpdateInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    updates = payload.model_dump(mode="json", exclude_none=True)
    if role == "freelancer":
        # Freelancers may update ONLY execution status & blocked_reason (DB trigger also enforces).
        allowed = {"status", "blocked_reason"}
        updates = {k: v for k, v in updates.items() if k in allowed}
    if not updates:
        raise HTTPException(status_code=400, detail="No authorized fields to update.")
    if updates.get("status") == "COMPLETED":
        updates["completed_at"] = datetime.now(timezone.utc).isoformat()
    elif "status" in updates:
        updates["completed_at"] = None
    try:
        rows = await client.request(
            "PATCH",
            "execution_tasks",
            bearer_token=token,
            params={"id": f"eq.{task_id}"},
            json_body=updates,
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=404, detail="Execution task not found or access denied.")
    return {"task": rows[0]}


@router.post("/projects/{project_id}/analyze-risk")
async def analyze_project_execution_risk(
    project_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    """Evidence-based Gemini risk classification & delay resolution advisor (Client & assigned Freelancer)."""
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    try:
        if role == "client":
            p_rows = await client.request("GET", "client_projects", bearer_token=token, params={"id": f"eq.{project_id}", "client_user_id": f"eq.{current_user.id}", "select": "*"})
            if not isinstance(p_rows, list) or not p_rows:
                raise HTTPException(status_code=404, detail="Project not found.")
            proj = p_rows[0]
        else:
            s_rows = await client.request("GET", "project_freelancer_selections", bearer_token=token, params={"project_id": f"eq.{project_id}", "freelancer_user_id": f"eq.{current_user.id}", "select": "*"})
            if not isinstance(s_rows, list) or not s_rows:
                raise HTTPException(status_code=404, detail="Assigned project not found.")
            s = s_rows[0]
            proj = {"id": s["project_id"], "title": s["shared_project_title"], "status": s["workflow_status"], "deadline": s.get("shared_deadline"), "approved_brief_snapshot": s.get("shared_approved_brief")}
        ms = await client.request("GET", "project_milestones", bearer_token=token, params={"project_id": f"eq.{project_id}", "select": "*"})
        subs = await client.request("GET", "project_submissions", bearer_token=token, params={"project_id": f"eq.{project_id}", "select": "*"})
        logs = await client.request("GET", "project_activity_logs", bearer_token=token, params={"project_id": f"eq.{project_id}", "select": "created_at", "order": "created_at.desc", "limit": "5"})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    tasks: list[dict[str, Any]] = []
    try:
        t_rows = await client.request("GET", "execution_tasks", bearer_token=token, params={"project_id": f"eq.{project_id}", "select": "*"})
        tasks = t_rows if isinstance(t_rows, list) else []
    except SupabaseRestError:
        pass

    baseline = compute_project_health(
        project=proj,
        milestones=ms if isinstance(ms, list) else [],
        submissions=subs if isinstance(subs, list) else [],
        activity_logs=logs if isinstance(logs, list) else [],
    )
    try:
        ai_out, model_name = await analyze_execution_risk_ai(
            request.app.state.settings,
            project=proj,
            milestones=ms if isinstance(ms, list) else [],
            tasks=tasks,
            submissions=subs if isinstance(subs, list) else [],
            baseline_health=baseline,
        )
    except Exception as exc:
        raise _ai_err(exc) from exc

    return {
        "project_id": str(project_id),
        "baseline_health": baseline,
        "risk_analysis": ai_out.model_dump(),
        "model": model_name,
        "disclaimer": "Advisory evidence-based assessment only. Never modifies deadlines or penalizes users automatically.",
    }
