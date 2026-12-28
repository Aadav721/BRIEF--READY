"""Freelancer Team Formation, Group Project Collaboration & Private Chat API.

Security guarantees:
- Verified JWT identity on every endpoint (`get_current_user` + `token`).
- Zero reliance on SUPABASE_SERVICE_ROLE_KEY: all privileged cross-user workflows
  execute through least-privilege SECURITY DEFINER RPCs under the caller JWT.
- Strict Client Privacy Separation: clients receive 403/404 on internal team
  chat, internal attachments, internal tasks, and team audit logs at BOTH the
  API layer AND PostgreSQL/Storage RLS layer.
"""

from __future__ import annotations

import logging
import re
from typing import Any
from uuid import UUID, uuid4

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    UploadFile,
    status,
)
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.auth import AuthenticatedUser, get_current_user
from app.schemas.teams import (
    DecisionInput,
    LeadershipTransferRequestInput,
    MemberRemoveInput,
    TeamArchiveInput,
    TeamClientMessageInput,
    TeamCreateInput,
    TeamDeliverableCreateInput,
    TeamDeliverableReviewInput,
    TeamInviteInput,
    TeamMessageInput,
    TeamProjectOfferInput,
    TeamRosterProposalInput,
    TeamTaskCreateInput,
    TeamTaskUpdateInput,
    TeamUpdateInput,
)
from app.db.supabase_rest import SupabaseRestClient, SupabaseRestError

logger = logging.getLogger("briefready.api.teams")
router = APIRouter(prefix="/api/v1/teams", tags=["teams"])
_bearer_scheme = HTTPBearer(auto_error=False)

_TEAM_INTERNAL_BUCKET = "team-internal-files"
_MAX_TEAM_FILE_BYTES = 10 * 1024 * 1024
_ALLOWED_TEAM_MIME = {
    "application/pdf",
    "image/png",
    "image/jpeg",
    "image/webp",
    "text/plain",
    "text/markdown",
    "text/csv",
    "application/zip",
}
_SAFE_NAME_RE = re.compile(r"[^a-zA-Z0-9._-]+")


def _bearer(creds: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme)) -> str:
    if not creds or not creds.credentials:
        raise HTTPException(status_code=401, detail="Authentication required.")
    return creds.credentials


def _rest(request: Request) -> SupabaseRestClient:
    return SupabaseRestClient(request.app.state.settings)


def _http_err(exc: SupabaseRestError) -> HTTPException:
    msg = str(exc)
    low = msg.lower()
    if exc.status_code == 401:
        return HTTPException(status_code=401, detail="Session expired or invalid.")
    if exc.status_code == 403 or "only the current team leader" in low or "only freelancers" in low or "only the invited" in low or "only the selected" in low or "only active team members" in low:
        return HTTPException(status_code=403, detail=msg[:300])
    if "not found" in low or exc.status_code == 404:
        return HTTPException(status_code=404, detail=msg[:300])
    if "already exists" in low or "already an active" in low or "duplicate" in low or exc.status_code == 409:
        return HTTPException(status_code=409, detail=msg[:300])
    if any(k in low for k in ("cannot remove", "transfer leadership", "active client projects", "at least 2", "already been processed", "already pending", "roster is not", "only while")):
        return HTTPException(status_code=409, detail=msg[:300])
    if exc.status_code in (400, 422) or "must be" in low or "expired" in low:
        return HTTPException(status_code=400, detail=msg[:300])
    logger.warning("Teams Supabase error (status=%s)", exc.status_code)
    return HTTPException(status_code=502, detail="Database request failed safely.")


async def _get_role(client: SupabaseRestClient, user: AuthenticatedUser, token: str) -> str:
    rows = await client.request(
        "GET",
        "profiles",
        bearer_token=token,
        params={"id": f"eq.{user.id}", "select": "account_role,display_name"},
    )
    if isinstance(rows, list) and rows:
        return str(rows[0].get("account_role") or "")
    return ""


async def _get_display_name(client: SupabaseRestClient, user: AuthenticatedUser, token: str, role: str) -> str:
    table = "freelancer_profiles" if role == "freelancer" else "client_profiles"
    col = "display_name" if role == "freelancer" else "contact_name"
    try:
        rows = await client.request(
            "GET", table, bearer_token=token, params={"user_id": f"eq.{user.id}", "select": col}
        )
        if isinstance(rows, list) and rows and rows[0].get(col):
            return str(rows[0][col]).strip()[:120]
    except SupabaseRestError:
        pass
    return "Member" if role == "freelancer" else "Client"


async def _require_role(client: SupabaseRestClient, user: AuthenticatedUser, token: str, required: str) -> str:
    role = await _get_role(client, user, token)
    if role != required:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"This action requires a {required} account.",
        )
    return role


async def _require_active_member(
    client: SupabaseRestClient, team_id: UUID, user: AuthenticatedUser, token: str
) -> dict[str, Any]:
    rows = await client.request(
        "GET",
        "team_memberships",
        bearer_token=token,
        params={
            "team_id": f"eq.{team_id}",
            "user_id": f"eq.{user.id}",
            "status": "eq.ACTIVE",
            "select": "id,team_id,user_id,role,status",
        },
    )
    if not isinstance(rows, list) or not rows:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. Only active members of this team can access internal resources.",
        )
    return rows[0]


async def _require_leader(
    client: SupabaseRestClient, team_id: UUID, user: AuthenticatedUser, token: str
) -> dict[str, Any]:
    mem = await _require_active_member(client, team_id, user, token)
    if mem.get("role") != "LEADER":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the current team leader can perform this action.",
        )
    return mem


# ── Public Client Team Discovery ─────────────────────────────────────────────


@router.get("/directory")
async def list_public_teams(
    request: Request,
    q: str = Query(default="", max_length=120),
    skill: str = Query(default="", max_length=80),
    category: str = Query(default="", max_length=80),
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    """Return active public teams (>= 2 accepted members) with ZERO private member data."""
    client = _rest(request)
    try:
        rows = await client.request(
            "POST",
            "rpc/get_public_teams_directory",
            bearer_token=token,
            json_body={"p_search": q, "p_skill": skill, "p_category": category},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"teams": rows if isinstance(rows, list) else []}


# ── Freelancer Team CRUD & Dashboard Listings ────────────────────────────────


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_team(
    payload: TeamCreateInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_role(client, current_user, token, "freelancer")
    try:
        team = await client.request(
            "POST",
            "rpc/create_freelancer_team",
            bearer_token=token,
            json_body={
                "p_name": payload.name,
                "p_description": payload.description,
                "p_public_intro": payload.public_intro,
                "p_logo_url": payload.logo_url,
                "p_primary_categories": payload.primary_categories,
                "p_specializations": payload.specializations,
                "p_skills": payload.skills,
                "p_expertise_areas": payload.expertise_areas,
                "p_preferred_project_categories": payload.preferred_project_categories,
                "p_is_public": payload.is_public,
            },
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"team": team}


@router.get("/my")
async def list_my_teams(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    """List teams where the authenticated freelancer is an ACTIVE member (or leader)."""
    client = _rest(request)
    await _require_role(client, current_user, token, "freelancer")
    try:
        mems = await client.request(
            "GET",
            "team_memberships",
            bearer_token=token,
            params={
                "user_id": f"eq.{current_user.id}",
                "status": "eq.ACTIVE",
                "select": "id,team_id,role,status,specialization_summary,joined_at",
            },
        )
        mem_list = mems if isinstance(mems, list) else []
        if not mem_list:
            return {"teams": []}
        ids_csv = ",".join(str(m["team_id"]) for m in mem_list)
        teams = await client.request(
            "GET",
            "freelancer_teams",
            bearer_token=token,
            params={"id": f"in.({ids_csv})", "select": "*", "order": "updated_at.desc"},
        )
        role_by_team = {str(m["team_id"]): m for m in mem_list}
        out = []
        for t in (teams if isinstance(teams, list) else []):
            m = role_by_team.get(str(t["id"]), {})
            out.append({**t, "my_role": m.get("role", "MEMBER"), "my_membership_id": m.get("id")})
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"teams": out}


@router.get("/invitations/incoming")
async def list_incoming_invitations(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_role(client, current_user, token, "freelancer")
    try:
        invs = await client.request(
            "GET",
            "team_invitations",
            bearer_token=token,
            params={
                "invited_user_id": f"eq.{current_user.id}",
                "status": "eq.PENDING",
                "select": "*",
                "order": "created_at.desc",
            },
        )
        inv_list = invs if isinstance(invs, list) else []
        if not inv_list:
            return {"invitations": []}
        team_ids = ",".join({str(i["team_id"]) for i in inv_list})
        teams = await client.request(
            "GET",
            "freelancer_teams",
            bearer_token=token,
            params={"id": f"in.({team_ids})", "select": "id,name,description,skills,active_member_count,specializations"},
        )
        tmap = {str(t["id"]): t for t in (teams if isinstance(teams, list) else [])}
        return {
            "invitations": [{**i, "team": tmap.get(str(i["team_id"]))} for i in inv_list]
        }
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc


@router.get("/leadership-transfers/incoming")
async def list_incoming_leadership_transfers(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_role(client, current_user, token, "freelancer")
    try:
        rows = await client.request(
            "GET",
            "team_leadership_transfers",
            bearer_token=token,
            params={
                "to_user_id": f"eq.{current_user.id}",
                "status": "eq.PENDING",
                "select": "*",
                "order": "created_at.desc",
            },
        )
        items = rows if isinstance(rows, list) else []
        if not items:
            return {"transfers": []}
        tids = ",".join({str(r["team_id"]) for r in items})
        teams = await client.request(
            "GET",
            "freelancer_teams",
            bearer_token=token,
            params={"id": f"in.({tids})", "select": "id,name"},
        )
        tmap = {str(t["id"]): t.get("name", "") for t in (teams if isinstance(teams, list) else [])}
        return {"transfers": [{**r, "team_name": tmap.get(str(r["team_id"]), "")} for r in items]}
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc


@router.get("/assignments/client")
async def list_client_team_assignments(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_role(client, current_user, token, "client")
    try:
        rows = await client.request(
            "GET",
            "team_project_assignments",
            bearer_token=token,
            params={
                "client_user_id": f"eq.{current_user.id}",
                "select": "*",
                "order": "created_at.desc",
            },
        )
        assigns = rows if isinstance(rows, list) else []
        if not assigns:
            return {"assignments": []}
        aids = ",".join(str(a["id"]) for a in assigns)
        parts = await client.request(
            "GET",
            "team_project_participants",
            bearer_token=token,
            params={
                "assignment_id": f"in.({aids})",
                "consent_status": "eq.ACCEPTED",
                "select": "id,assignment_id,user_id,member_name_snapshot,role_label,skills_snapshot,consent_status",
            },
        )
        pmap: dict[str, list[dict[str, Any]]] = {}
        for p in (parts if isinstance(parts, list) else []):
            pmap.setdefault(str(p["assignment_id"]), []).append(p)
        return {
            "assignments": [
                {**a, "confirmed_participants": pmap.get(str(a["id"]), [])}
                for a in assigns
            ]
        }
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc


@router.get("/assignments/my")
async def list_freelancer_team_assignments(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_role(client, current_user, token, "freelancer")
    try:
        rows = await client.request(
            "GET",
            "team_project_assignments",
            bearer_token=token,
            params={"select": "*", "order": "created_at.desc", "limit": "50"},
        )
        assigns = rows if isinstance(rows, list) else []
        if not assigns:
            return {"assignments": []}
        aids = ",".join(str(a["id"]) for a in assigns)
        parts = await client.request(
            "GET",
            "team_project_participants",
            bearer_token=token,
            params={"assignment_id": f"in.({aids})", "select": "*"},
        )
        pmap: dict[str, list[dict[str, Any]]] = {}
        for p in (parts if isinstance(parts, list) else []):
            pmap.setdefault(str(p["assignment_id"]), []).append(p)
        return {
            "assignments": [
                {
                    **a,
                    "participants": pmap.get(str(a["id"]), []),
                    "is_leader": str(a.get("team_leader_user_id")) == str(current_user.id),
                }
                for a in assigns
            ]
        }
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc


@router.get("/{team_id}/workspace")
async def get_team_workspace(
    team_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    """Private team workspace (ACTIVE members only; 403 for clients/outsiders/removed)."""
    client = _rest(request)
    mem = await _require_active_member(client, team_id, current_user, token)
    try:
        t_rows = await client.request(
            "GET", "freelancer_teams", bearer_token=token, params={"id": f"eq.{team_id}", "select": "*"}
        )
        if not isinstance(t_rows, list) or not t_rows:
            raise HTTPException(status_code=404, detail="Team not found.")
        members = await client.request(
            "GET",
            "team_memberships",
            bearer_token=token,
            params={
                "team_id": f"eq.{team_id}",
                "status": "eq.ACTIVE",
                "select": "id,team_id,user_id,role,status,specialization_summary,joined_at",
            },
        )
        mem_list = members if isinstance(members, list) else []
        uids = ",".join(str(m["user_id"]) for m in mem_list) if mem_list else ""
        profs_map: dict[str, dict[str, Any]] = {}
        if uids:
            profs = await client.request(
                "GET",
                "freelancer_profiles",
                bearer_token=token,
                params={
                    "user_id": f"in.({uids})",
                    "select": "user_id,display_name,headline,specialization,skills,years_experience,availability_status",
                },
            )
            for pr in (profs if isinstance(profs, list) else []):
                profs_map[str(pr["user_id"])] = pr

        enriched_members = [
            {
                **m,
                "display_name": profs_map.get(str(m["user_id"]), {}).get("display_name") or "Member",
                "headline": profs_map.get(str(m["user_id"]), {}).get("headline") or "",
                "skills": profs_map.get(str(m["user_id"]), {}).get("skills") or [],
                "years_experience": profs_map.get(str(m["user_id"]), {}).get("years_experience") or 0,
                "availability_status": profs_map.get(str(m["user_id"]), {}).get("availability_status") or "AVAILABLE",
            }
            for m in mem_list
        ]
        pending_invites: list[dict[str, Any]] = []
        pending_transfers: list[dict[str, Any]] = []
        if mem["role"] == "LEADER":
            invs = await client.request(
                "GET",
                "team_invitations",
                bearer_token=token,
                params={"team_id": f"eq.{team_id}", "status": "eq.PENDING", "select": "*", "order": "created_at.desc"},
            )
            pending_invites = invs if isinstance(invs, list) else []
            trs = await client.request(
                "GET",
                "team_leadership_transfers",
                bearer_token=token,
                params={"team_id": f"eq.{team_id}", "status": "eq.PENDING", "select": "*"},
            )
            pending_transfers = trs if isinstance(trs, list) else []

        assigns = await client.request(
            "GET",
            "team_project_assignments",
            bearer_token=token,
            params={"team_id": f"eq.{team_id}", "select": "*", "order": "created_at.desc"},
        )
        audits = await client.request(
            "GET",
            "team_audit_logs",
            bearer_token=token,
            params={"team_id": f"eq.{team_id}", "select": "*", "order": "created_at.desc", "limit": "30"},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc

    return {
        "team": t_rows[0],
        "my_role": mem["role"],
        "members": enriched_members,
        "pending_invitations": pending_invites,
        "pending_transfers": pending_transfers,
        "assignments": assigns if isinstance(assigns, list) else [],
        "audit_logs": audits if isinstance(audits, list) else [],
    }


@router.patch("/{team_id}")
async def update_team(
    team_id: UUID,
    payload: TeamUpdateInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_leader(client, team_id, current_user, token)
    updates = payload.model_dump(mode="json", exclude_none=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update.")
    try:
        rows = await client.request(
            "PATCH",
            "freelancer_teams",
            bearer_token=token,
            params={"id": f"eq.{team_id}"},
            json_body=updates,
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=404, detail="Team not found.")
    return {"team": rows[0]}


@router.post("/{team_id}/archive")
async def archive_or_delete_team(
    team_id: UUID,
    payload: TeamArchiveInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_leader(client, team_id, current_user, token)
    try:
        team = await client.request(
            "POST",
            "rpc/archive_or_delete_team",
            bearer_token=token,
            json_body={"p_team_id": str(team_id), "p_action": payload.action},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"team": team}


# ── Invitations, Membership & Leadership Transfer ────────────────────────────


@router.get("/{team_id}/invitable")
async def search_invitable(
    team_id: UUID,
    request: Request,
    q: str = Query(default="", max_length=120),
    skill: str = Query(default="", max_length=80),
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_leader(client, team_id, current_user, token)
    try:
        rows = await client.request(
            "POST",
            "rpc/search_invitable_freelancers",
            bearer_token=token,
            json_body={"p_team_id": str(team_id), "p_search": q, "p_skill": skill},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"freelancers": rows if isinstance(rows, list) else []}


@router.post("/{team_id}/invitations", status_code=status.HTTP_201_CREATED)
async def invite_freelancer(
    team_id: UUID,
    payload: TeamInviteInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_leader(client, team_id, current_user, token)
    try:
        inv = await client.request(
            "POST",
            "rpc/invite_freelancer_to_team",
            bearer_token=token,
            json_body={
                "p_team_id": str(team_id),
                "p_invited_user_id": str(payload.invited_user_id),
                "p_message": payload.message,
            },
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"invitation": inv}


@router.post("/invitations/{invitation_id}/respond")
async def respond_invitation(
    invitation_id: UUID,
    payload: DecisionInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_role(client, current_user, token, "freelancer")
    try:
        inv = await client.request(
            "POST",
            "rpc/respond_team_invitation",
            bearer_token=token,
            json_body={"p_invitation_id": str(invitation_id), "p_decision": payload.decision},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"invitation": inv}


@router.delete("/{team_id}/invitations/{invitation_id}")
async def cancel_invitation(
    team_id: UUID,
    invitation_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_leader(client, team_id, current_user, token)
    try:
        rows = await client.request(
            "PATCH",
            "team_invitations",
            bearer_token=token,
            params={"id": f"eq.{invitation_id}", "team_id": f"eq.{team_id}", "status": "eq.PENDING"},
            json_body={"status": "CANCELLED"},
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=404, detail="Pending invitation not found.")
    return {"invitation": rows[0]}


@router.post("/{team_id}/leave")
async def leave_team(
    team_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_active_member(client, team_id, current_user, token)
    try:
        res = await client.request(
            "POST",
            "rpc/leave_or_remove_team_member",
            bearer_token=token,
            json_body={
                "p_team_id": str(team_id),
                "p_target_user_id": str(current_user.id),
                "p_reason": "",
            },
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return res if isinstance(res, dict) else {"removed": True}


@router.post("/{team_id}/members/{member_user_id}/remove")
async def remove_member(
    team_id: UUID,
    member_user_id: UUID,
    payload: MemberRemoveInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_leader(client, team_id, current_user, token)
    try:
        res = await client.request(
            "POST",
            "rpc/leave_or_remove_team_member",
            bearer_token=token,
            json_body={
                "p_team_id": str(team_id),
                "p_target_user_id": str(member_user_id),
                "p_reason": payload.reason,
            },
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return res if isinstance(res, dict) else {"removed": True}


@router.post("/{team_id}/leadership-transfer", status_code=status.HTTP_201_CREATED)
async def request_leadership_transfer(
    team_id: UUID,
    payload: LeadershipTransferRequestInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_leader(client, team_id, current_user, token)
    try:
        tr = await client.request(
            "POST",
            "rpc/request_team_leadership_transfer",
            bearer_token=token,
            json_body={
                "p_team_id": str(team_id),
                "p_to_user_id": str(payload.to_user_id),
                "p_note": payload.note,
            },
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"transfer": tr}


@router.post("/leadership-transfers/{transfer_id}/respond")
async def respond_leadership_transfer(
    transfer_id: UUID,
    payload: DecisionInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_role(client, current_user, token, "freelancer")
    try:
        tr = await client.request(
            "POST",
            "rpc/respond_team_leadership_transfer",
            bearer_token=token,
            json_body={"p_transfer_id": str(transfer_id), "p_decision": payload.decision},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"transfer": tr}


@router.delete("/{team_id}/leadership-transfer/{transfer_id}")
async def cancel_leadership_transfer(
    team_id: UUID,
    transfer_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_leader(client, team_id, current_user, token)
    try:
        rows = await client.request(
            "PATCH",
            "team_leadership_transfers",
            bearer_token=token,
            params={
                "id": f"eq.{transfer_id}",
                "team_id": f"eq.{team_id}",
                "from_user_id": f"eq.{current_user.id}",
                "status": "eq.PENDING",
            },
            json_body={"status": "CANCELLED"},
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=404, detail="Pending transfer not found.")
    return {"transfer": rows[0]}


# ── Client Project Offer & Explicit Member Participation Consent ─────────────


@router.post("/projects/{project_id}/offer", status_code=status.HTTP_201_CREATED)
async def offer_project_to_team(
    project_id: UUID,
    payload: TeamProjectOfferInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_role(client, current_user, token, "client")
    try:
        assign = await client.request(
            "POST",
            "rpc/offer_project_to_team",
            bearer_token=token,
            json_body={
                "p_project_id": str(project_id),
                "p_team_id": str(payload.team_id),
                "p_note": payload.note,
            },
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"assignment": assign}


@router.post("/assignments/{assignment_id}/roster")
async def propose_roster(
    assignment_id: UUID,
    payload: TeamRosterProposalInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_role(client, current_user, token, "freelancer")
    try:
        assign = await client.request(
            "POST",
            "rpc/propose_team_project_roster",
            bearer_token=token,
            json_body={
                "p_assignment_id": str(assignment_id),
                "p_decision": payload.decision,
                "p_member_ids": [str(m) for m in payload.member_ids],
                "p_role_labels": payload.role_labels,
                "p_note": payload.note,
            },
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"assignment": assign}


@router.post("/assignments/{assignment_id}/participate")
async def respond_participation(
    assignment_id: UUID,
    payload: DecisionInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_role(client, current_user, token, "freelancer")
    try:
        part = await client.request(
            "POST",
            "rpc/respond_team_project_participation",
            bearer_token=token,
            json_body={
                "p_assignment_id": str(assignment_id),
                "p_decision": payload.decision,
                "p_note": payload.note,
            },
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"participant": part}


@router.post("/assignments/{assignment_id}/confirm")
async def confirm_roster(
    assignment_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_role(client, current_user, token, "freelancer")
    try:
        assign = await client.request(
            "POST",
            "rpc/confirm_team_project_roster",
            bearer_token=token,
            json_body={"p_assignment_id": str(assignment_id)},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"assignment": assign}


# ── Internal Team Tasks (Leader + Confirmed Participants ONLY; 403 for Client) ─


async def _load_assignment_for_team(
    client: SupabaseRestClient, assignment_id: UUID, token: str
) -> dict[str, Any]:
    rows = await client.request(
        "GET",
        "team_project_assignments",
        bearer_token=token,
        params={"id": f"eq.{assignment_id}", "select": "*"},
    )
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=404, detail="Team project assignment not found.")
    return rows[0]


@router.get("/assignments/{assignment_id}/tasks")
async def list_team_tasks(
    assignment_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    if role == "client":
        raise HTTPException(status_code=403, detail="Internal team tasks are private to the team.")
    assign = await _load_assignment_for_team(client, assignment_id, token)
    await _require_active_member(client, UUID(assign["team_id"]), current_user, token)
    try:
        rows = await client.request(
            "GET",
            "team_project_tasks",
            bearer_token=token,
            params={"assignment_id": f"eq.{assignment_id}", "select": "*", "order": "created_at.asc"},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"tasks": rows if isinstance(rows, list) else []}


@router.post("/assignments/{assignment_id}/tasks", status_code=status.HTTP_201_CREATED)
async def create_team_task(
    assignment_id: UUID,
    payload: TeamTaskCreateInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    assign = await _load_assignment_for_team(client, assignment_id, token)
    await _require_leader(client, UUID(assign["team_id"]), current_user, token)
    body = {
        "assignment_id": str(assignment_id),
        "team_id": str(assign["team_id"]),
        "assigned_to_user_id": str(payload.assigned_to_user_id) if payload.assigned_to_user_id else None,
        "created_by_user_id": str(current_user.id),
        "title": payload.title.strip(),
        "description": payload.description.strip(),
        "priority": payload.priority,
        "due_date": payload.due_date or None,
    }
    try:
        rows = await client.request(
            "POST", "team_project_tasks", bearer_token=token, json_body=body, prefer="return=representation"
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"task": rows[0] if isinstance(rows, list) and rows else body}


@router.patch("/tasks/{task_id}")
async def update_team_task(
    task_id: UUID,
    payload: TeamTaskUpdateInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    if role == "client":
        raise HTTPException(status_code=403, detail="Clients cannot modify internal team tasks.")
    updates = payload.model_dump(mode="json", exclude_none=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update.")
    try:
        rows = await client.request(
            "PATCH",
            "team_project_tasks",
            bearer_token=token,
            params={"id": f"eq.{task_id}"},
            json_body=updates,
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=404, detail="Task not found or access denied.")
    return {"task": rows[0]}


@router.delete("/tasks/{task_id}")
async def delete_team_task(
    task_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    if role == "client":
        raise HTTPException(status_code=403, detail="Forbidden.")
    try:
        await client.request(
            "DELETE", "team_project_tasks", bearer_token=token, params={"id": f"eq.{task_id}"}
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"deleted": True}


# ── STRICTLY PRIVATE Internal Team Chat & Attachments (403 FOR CLIENTS!) ─────


@router.get("/{team_id}/internal-messages")
async def list_internal_messages(
    team_id: UUID,
    request: Request,
    assignment_id: UUID | None = Query(default=None),
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    if role == "client":
        raise HTTPException(
            status_code=403,
            detail="Internal team chat is strictly private and never accessible to clients.",
        )
    await _require_active_member(client, team_id, current_user, token)
    params: dict[str, str] = {
        "team_id": f"eq.{team_id}",
        "select": "*",
        "order": "created_at.asc",
        "limit": "200",
    }
    if assignment_id:
        params["assignment_id"] = f"eq.{assignment_id}"
    try:
        rows = await client.request("GET", "team_internal_messages", bearer_token=token, params=params)
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"messages": rows if isinstance(rows, list) else []}


@router.post("/{team_id}/internal-messages", status_code=status.HTTP_201_CREATED)
async def send_internal_message(
    team_id: UUID,
    payload: TeamMessageInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    if role == "client":
        raise HTTPException(status_code=403, detail="Internal team chat is strictly private.")
    await _require_active_member(client, team_id, current_user, token)
    sender_name = await _get_display_name(client, current_user, token, "freelancer")
    body = {
        "team_id": str(team_id),
        "assignment_id": str(payload.assignment_id) if payload.assignment_id else None,
        "sender_user_id": str(current_user.id),
        "sender_name": sender_name,
        "body": payload.body,
        "read_by": [str(current_user.id)],
    }
    try:
        rows = await client.request(
            "POST",
            "team_internal_messages",
            bearer_token=token,
            json_body=body,
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"message": rows[0] if isinstance(rows, list) and rows else body}


@router.post("/{team_id}/internal-messages/read")
async def mark_internal_read(
    team_id: UUID,
    request: Request,
    assignment_id: UUID | None = Query(default=None),
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    if role == "client":
        raise HTTPException(status_code=403, detail="Internal team chat is strictly private.")
    await _require_active_member(client, team_id, current_user, token)
    try:
        cnt = await client.request(
            "POST",
            "rpc/mark_team_messages_read",
            bearer_token=token,
            json_body={
                "p_team_id": str(team_id),
                "p_assignment_id": str(assignment_id) if assignment_id else None,
            },
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"updated": cnt if isinstance(cnt, int) else 0}


@router.get("/{team_id}/internal-attachments")
async def list_internal_attachments(
    team_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    if role == "client":
        raise HTTPException(status_code=403, detail="Internal team files are strictly private.")
    await _require_active_member(client, team_id, current_user, token)
    try:
        rows = await client.request(
            "GET",
            "team_internal_attachments",
            bearer_token=token,
            params={"team_id": f"eq.{team_id}", "select": "*", "order": "created_at.desc"},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"attachments": rows if isinstance(rows, list) else []}


@router.post("/{team_id}/internal-attachments", status_code=status.HTTP_201_CREATED)
async def upload_internal_attachment(
    team_id: UUID,
    request: Request,
    file: UploadFile = File(...),
    assignment_id: str | None = Form(default=None),
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    if role == "client":
        raise HTTPException(status_code=403, detail="Internal team files are strictly private.")
    await _require_active_member(client, team_id, current_user, token)
    mime = (file.content_type or "application/octet-stream").lower().split(";", 1)[0].strip()
    if mime not in _ALLOWED_TEAM_MIME:
        raise HTTPException(status_code=400, detail="Unsupported file type for internal team sharing.")
    data = await file.read(_MAX_TEAM_FILE_BYTES + 1)
    if not data or len(data) > _MAX_TEAM_FILE_BYTES:
        raise HTTPException(status_code=400, detail="File must be between 1 byte and 10 MB.")
    raw_name = (file.filename or "file").split("/")[-1].split("\\")[-1]
    safe_name = _SAFE_NAME_RE.sub("_", raw_name)[:120] or "file"
    storage_path = f"{team_id}/{uuid4().hex}-{safe_name}"
    try:
        await client.upload_storage_object(
            bucket=_TEAM_INTERNAL_BUCKET,
            storage_path=storage_path,
            content=data,
            content_type=mime,
            bearer_token=token,
        )
        rows = await client.request(
            "POST",
            "team_internal_attachments",
            bearer_token=token,
            json_body={
                "team_id": str(team_id),
                "assignment_id": assignment_id if assignment_id else None,
                "uploaded_by_user_id": str(current_user.id),
                "original_filename": safe_name,
                "mime_type": mime,
                "size_bytes": len(data),
                "storage_path": storage_path,
            },
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"attachment": rows[0] if isinstance(rows, list) and rows else {}}


@router.get("/internal-attachments/{attachment_id}/download")
async def download_internal_attachment(
    attachment_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    if role == "client":
        raise HTTPException(status_code=403, detail="Internal team files are strictly private.")
    try:
        rows = await client.request(
            "GET",
            "team_internal_attachments",
            bearer_token=token,
            params={"id": f"eq.{attachment_id}", "select": "id,team_id,storage_path,original_filename"},
        )
        if not isinstance(rows, list) or not rows:
            raise HTTPException(status_code=404, detail="Internal attachment not found.")
        att = rows[0]
        await _require_active_member(client, UUID(att["team_id"]), current_user, token)
        signed = await client.create_signed_download_url(
            bucket=_TEAM_INTERNAL_BUCKET,
            storage_path=att["storage_path"],
            expires_in_seconds=120,
            bearer_token=token,
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"url": signed, "filename": att["original_filename"], "expires_in": 120}


# ── SEPARATE Client <-> Team Leader Communication Thread ─────────────────────


@router.get("/assignments/{assignment_id}/client-messages")
async def list_client_leader_messages(
    assignment_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    assign = await _load_assignment_for_team(client, assignment_id, token)
    is_client = str(assign["client_user_id"]) == str(current_user.id)
    is_leader = str(assign["team_leader_user_id"]) == str(current_user.id)
    if not is_client and not is_leader:
        raise HTTPException(status_code=403, detail="Only the client and team leader can access this thread.")
    try:
        rows = await client.request(
            "GET",
            "team_client_messages",
            bearer_token=token,
            params={"assignment_id": f"eq.{assignment_id}", "select": "*", "order": "created_at.asc", "limit": "200"},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"messages": rows if isinstance(rows, list) else []}


@router.post("/assignments/{assignment_id}/client-messages", status_code=status.HTTP_201_CREATED)
async def send_client_leader_message(
    assignment_id: UUID,
    payload: TeamClientMessageInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    assign = await _load_assignment_for_team(client, assignment_id, token)
    is_client = str(assign["client_user_id"]) == str(current_user.id)
    is_leader = str(assign["team_leader_user_id"]) == str(current_user.id)
    if not is_client and not is_leader:
        raise HTTPException(status_code=403, detail="Only the client and team leader can message here.")
    wf_status = str(assign.get("workflow_status") or "").upper()
    if wf_status in {"OFFERED", "ROSTER_PENDING", "DECLINED", "CANCELLED"}:
        raise HTTPException(
            status_code=403,
            detail="Client-team chat becomes active once the team roster is confirmed.",
        )
    sender_role = "client" if is_client else "team_leader"
    sender_name = await _get_display_name(
        client, current_user, token, "client" if is_client else "freelancer"
    )
    body = {
        "assignment_id": str(assignment_id),
        "team_id": str(assign["team_id"]),
        "sender_user_id": str(current_user.id),
        "sender_role": sender_role,
        "sender_name": sender_name,
        "body": payload.body,
    }
    try:
        rows = await client.request(
            "POST",
            "team_client_messages",
            bearer_token=token,
            json_body=body,
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"message": rows[0] if isinstance(rows, list) and rows else body}


# ── Team-Approved Client-Facing Deliverables ─────────────────────────────────


@router.get("/assignments/{assignment_id}/deliverables")
async def list_team_deliverables(
    assignment_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    try:
        rows = await client.request(
            "GET",
            "team_deliverables",
            bearer_token=token,
            params={"assignment_id": f"eq.{assignment_id}", "select": "*", "order": "created_at.desc"},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"deliverables": rows if isinstance(rows, list) else []}


@router.post("/assignments/{assignment_id}/deliverables", status_code=status.HTTP_201_CREATED)
async def submit_team_deliverable(
    assignment_id: UUID,
    payload: TeamDeliverableCreateInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    assign = await _load_assignment_for_team(client, assignment_id, token)
    await _require_leader(client, UUID(assign["team_id"]), current_user, token)
    body = {
        "assignment_id": str(assignment_id),
        "team_id": str(assign["team_id"]),
        "submitted_by_user_id": str(current_user.id),
        "title": payload.title.strip(),
        "summary": payload.summary.strip(),
        "delivery_url": payload.delivery_url,
        "status": "SUBMITTED",
    }
    try:
        rows = await client.request(
            "POST", "team_deliverables", bearer_token=token, json_body=body, prefer="return=representation"
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"deliverable": rows[0] if isinstance(rows, list) and rows else body}


@router.patch("/deliverables/{deliverable_id}")
async def review_team_deliverable(
    deliverable_id: UUID,
    payload: TeamDeliverableReviewInput,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    await _require_role(client, current_user, token, "client")
    try:
        rows = await client.request(
            "PATCH",
            "team_deliverables",
            bearer_token=token,
            params={"id": f"eq.{deliverable_id}"},
            json_body={"status": payload.status, "client_feedback": payload.client_feedback.strip()},
            prefer="return=representation",
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=404, detail="Deliverable not found or unauthorized.")
    return {"deliverable": rows[0]}


# ── Audit Logs (STRICTLY ACTIVE TEAM MEMBERS ONLY) ───────────────────────────


@router.get("/{team_id}/audit-logs")
async def list_team_audit_logs(
    team_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    token: str = Depends(_bearer),
) -> dict[str, Any]:
    client = _rest(request)
    role = await _get_role(client, current_user, token)
    if role == "client":
        raise HTTPException(status_code=403, detail="Team audit logs are strictly private.")
    await _require_active_member(client, team_id, current_user, token)
    try:
        rows = await client.request(
            "GET",
            "team_audit_logs",
            bearer_token=token,
            params={"team_id": f"eq.{team_id}", "select": "*", "order": "created_at.desc", "limit": "50"},
        )
    except SupabaseRestError as exc:
        raise _http_err(exc) from exc
    return {"audit_logs": rows if isinstance(rows, list) else []}
