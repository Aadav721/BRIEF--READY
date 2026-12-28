"""Comprehensive security, authorization & workflow tests for Freelancer Teams."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import Settings
from app.db.supabase_rest import SupabaseRestError
from app.main import create_app


def _settings() -> Settings:
    return Settings(
        app_env="test",
        supabase_url="https://example.supabase.co",
        supabase_publishable_key="test-publishable-key-not-real",
        gemini_api_key="test-gemini-key-not-real",
        gemini_model="gemini-3.1-flash-lite",
    )


def _client_with_user(user_id: str, email: str = "u@example.test") -> tuple[TestClient, object]:
    app = create_app(_settings())
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        id=user_id, email=email, role="authenticated"
    )
    return TestClient(app), app


AUTH_HDR = {"Authorization": "Bearer fake-test-jwt"}


def test_team_endpoints_require_authentication_401() -> None:
    tc = TestClient(create_app(_settings()))
    tid = uuid4()
    aid = uuid4()
    assert tc.get("/api/v1/teams/directory").status_code == 401
    assert tc.get("/api/v1/teams/my").status_code == 401
    assert tc.post("/api/v1/teams", json={"name": "Alpha"}).status_code == 401
    assert tc.get(f"/api/v1/teams/{tid}/internal-messages").status_code == 401
    assert tc.post(f"/api/v1/teams/{tid}/internal-messages", json={"body": "hi"}).status_code == 401
    assert tc.get(f"/api/v1/teams/{tid}/internal-attachments").status_code == 401
    assert tc.get(f"/api/v1/teams/{tid}/audit-logs").status_code == 401
    assert tc.get(f"/api/v1/teams/assignments/{aid}/tasks").status_code == 401


def test_team_schema_rejects_extra_fields_and_insecure_urls() -> None:
    fid = str(uuid4())
    tc, _ = _client_with_user(fid)
    assert tc.post(
        "/api/v1/teams",
        headers=AUTH_HDR,
        json={"name": "Code Warriors", "logo_url": "http://insecure.example/logo.png"},
    ).status_code == 422
    assert tc.post(
        "/api/v1/teams",
        headers=AUTH_HDR,
        json={"name": "Code Warriors", "is_admin": True},
    ).status_code == 422
    assert tc.post(
        "/api/v1/teams",
        headers=AUTH_HDR,
        json={"name": "A"},
    ).status_code == 422


def test_client_strictly_blocked_from_internal_team_chat_files_tasks_and_audit() -> None:
    client_a = str(uuid4())
    team_a = str(uuid4())
    assign_id = str(uuid4())
    att_id = str(uuid4())
    task_id = str(uuid4())
    tc, _ = _client_with_user(client_a, "clientA@test.local")

    async def fake_request(self, method, path, *, bearer_token="", params=None, json_body=None, prefer=None):
        if path == "profiles":
            return [{"account_role": "client", "display_name": "Client A"}]
        raise AssertionError(f"Client should be blocked before querying {path}")

    with patch("app.db.supabase_rest.SupabaseRestClient.request", new=fake_request):
        assert tc.get(f"/api/v1/teams/{team_a}/internal-messages", headers=AUTH_HDR).status_code == 403
        assert tc.post(f"/api/v1/teams/{team_a}/internal-messages", headers=AUTH_HDR, json={"body": "peek"}).status_code == 403
        assert tc.post(f"/api/v1/teams/{team_a}/internal-messages/read", headers=AUTH_HDR).status_code == 403
        assert tc.get(f"/api/v1/teams/{team_a}/internal-attachments", headers=AUTH_HDR).status_code == 403
        assert tc.get(f"/api/v1/teams/internal-attachments/{att_id}/download", headers=AUTH_HDR).status_code == 403
        assert tc.get(f"/api/v1/teams/{team_a}/audit-logs", headers=AUTH_HDR).status_code == 403
        assert tc.get(f"/api/v1/teams/assignments/{assign_id}/tasks", headers=AUTH_HDR).status_code == 403
        assert tc.patch(f"/api/v1/teams/tasks/{task_id}", headers=AUTH_HDR, json={"status": "APPROVED"}).status_code == 403
        assert tc.delete(f"/api/v1/teams/tasks/{task_id}", headers=AUTH_HDR).status_code == 403
        assert tc.post("/api/v1/teams", headers=AUTH_HDR, json={"name": "Fake Team"}).status_code == 403


def test_cross_team_and_member_permission_isolation() -> None:
    member_b = str(uuid4())
    outsider_c = str(uuid4())
    team_a = str(uuid4())

    # Regular MEMBER cannot invite, remove, transfer leadership, update, or archive team A
    tc_mem, _ = _client_with_user(member_b, "memberB@test.local")

    async def mem_request(self, method, path, *, bearer_token="", params=None, json_body=None, prefer=None):
        if path == "team_memberships":
            return [{"id": str(uuid4()), "team_id": team_a, "user_id": member_b, "role": "MEMBER", "status": "ACTIVE"}]
        raise AssertionError(f"Member should not reach {path}")

    with patch("app.db.supabase_rest.SupabaseRestClient.request", new=mem_request):
        assert tc_mem.post(f"/api/v1/teams/{team_a}/invitations", headers=AUTH_HDR, json={"invited_user_id": outsider_c}).status_code == 403
        assert tc_mem.post(f"/api/v1/teams/{team_a}/members/{outsider_c}/remove", headers=AUTH_HDR, json={}).status_code == 403
        assert tc_mem.post(f"/api/v1/teams/{team_a}/leadership-transfer", headers=AUTH_HDR, json={"to_user_id": outsider_c}).status_code == 403
        assert tc_mem.patch(f"/api/v1/teams/{team_a}", headers=AUTH_HDR, json={"name": "Hijacked"}).status_code == 403
        assert tc_mem.post(f"/api/v1/teams/{team_a}/archive", headers=AUTH_HDR, json={"action": "DELETE"}).status_code == 403

    # Unrelated freelancer C (or removed member) is blocked from team A workspace & internal chat
    tc_out, _ = _client_with_user(outsider_c, "outsiderC@test.local")

    async def outsider_request(self, method, path, *, bearer_token="", params=None, json_body=None, prefer=None):
        if path == "profiles":
            return [{"account_role": "freelancer", "display_name": "Outsider C"}]
        if path == "team_memberships":
            return []
        raise AssertionError(f"Outsider should not reach {path}")

    with patch("app.db.supabase_rest.SupabaseRestClient.request", new=outsider_request):
        assert tc_out.get(f"/api/v1/teams/{team_a}/workspace", headers=AUTH_HDR).status_code == 403
        assert tc_out.get(f"/api/v1/teams/{team_a}/internal-messages", headers=AUTH_HDR).status_code == 403
        assert tc_out.post(f"/api/v1/teams/{team_a}/internal-messages", headers=AUTH_HDR, json={"body": "sneak"}).status_code == 403
        assert tc_out.get(f"/api/v1/teams/{team_a}/audit-logs", headers=AUTH_HDR).status_code == 403


def test_team_lifecycle_conflicts_and_archive_safeguards() -> None:
    leader_a = str(uuid4())
    member_b = str(uuid4())
    team_a = str(uuid4())
    assign_id = str(uuid4())
    tc, _ = _client_with_user(leader_a, "leaderA@test.local")

    async def leader_request(self, method, path, *, bearer_token="", params=None, json_body=None, prefer=None):
        if path == "profiles":
            return [{"account_role": "freelancer", "display_name": "Leader A"}]
        if path == "team_memberships":
            return [{"id": str(uuid4()), "team_id": team_a, "user_id": leader_a, "role": "LEADER", "status": "ACTIVE"}]
        if path == "rpc/create_freelancer_team":
            return {"id": team_a, "name": json_body["p_name"], "leader_user_id": leader_a, "active_member_count": 1, "status": "ACTIVE"}
        if path == "rpc/archive_or_delete_team":
            raise SupabaseRestError("This team has active client projects. Complete them, arrange reassignment, or transfer leadership before archiving or deleting.", status_code=400)
        if path == "rpc/confirm_team_project_roster":
            raise SupabaseRestError("At least 2 confirmed participants (leader plus at least 1 accepted member) are required to confirm a team project.", status_code=400)
        if path == "rpc/request_team_leadership_transfer":
            return {"id": str(uuid4()), "team_id": team_a, "from_user_id": leader_a, "to_user_id": member_b, "status": "PENDING"}
        if path == "team_project_assignments":
            return [{"id": assign_id, "team_id": team_a, "client_user_id": str(uuid4()), "team_leader_user_id": leader_a}]
        if path == "team_client_messages":
            return [{"id": str(uuid4()), "body": "Weekly update", "sender_role": "team_leader"}]
        return []

    with patch("app.db.supabase_rest.SupabaseRestClient.request", new=leader_request):
        r_create = tc.post("/api/v1/teams", headers=AUTH_HDR, json={"name": "Code Warriors", "skills": ["React", "FastAPI"]})
        assert r_create.status_code == 201
        assert r_create.json()["team"]["leader_user_id"] == leader_a

        # Active project blocks deletion cleanly with 409
        assert tc.post(f"/api/v1/teams/{team_a}/archive", headers=AUTH_HDR, json={"action": "DELETE"}).status_code == 409
        # Confirming roster with <2 accepted members returns 409
        assert tc.post(f"/api/v1/teams/assignments/{assign_id}/confirm", headers=AUTH_HDR).status_code == 409
        # Transfer leadership succeeds as PENDING
        r_tr = tc.post(f"/api/v1/teams/{team_a}/leadership-transfer", headers=AUTH_HDR, json={"to_user_id": member_b})
        assert r_tr.status_code == 201 and r_tr.json()["transfer"]["status"] == "PENDING"
        # Separate client<->leader channel works for leader
        assert tc.get(f"/api/v1/teams/assignments/{assign_id}/client-messages", headers=AUTH_HDR).status_code == 200


def test_client_leader_channel_blocks_regular_member_and_unrelated_users() -> None:
    member_b = str(uuid4())
    client_a = str(uuid4())
    leader_a = str(uuid4())
    assign_id = str(uuid4())
    team_a = str(uuid4())

    tc_mem, _ = _client_with_user(member_b)
    with patch(
        "app.db.supabase_rest.SupabaseRestClient.request",
        new=AsyncMock(return_value=[{"id": assign_id, "team_id": team_a, "client_user_id": client_a, "team_leader_user_id": leader_a}]),
    ):
        assert tc_mem.get(f"/api/v1/teams/assignments/{assign_id}/client-messages", headers=AUTH_HDR).status_code == 403
        assert tc_mem.post(f"/api/v1/teams/assignments/{assign_id}/client-messages", headers=AUTH_HDR, json={"body": "hi"}).status_code == 403


def test_public_teams_directory_returns_no_private_email_fields() -> None:
    client_a = str(uuid4())
    tc, _ = _client_with_user(client_a)
    mock_dir = [
        {
            "id": str(uuid4()),
            "name": "Code Warriors",
            "active_member_count": 4,
            "members": [{"user_id": str(uuid4()), "display_name": "Member 1", "role": "LEADER", "skills": ["React"]}],
        }
    ]
    with patch("app.db.supabase_rest.SupabaseRestClient.request", new=AsyncMock(return_value=mock_dir)):
        r = tc.get("/api/v1/teams/directory?q=Code", headers=AUTH_HDR)
    assert r.status_code == 200
    body = r.text.lower()
    assert "email" not in body
    assert r.json()["teams"][0]["name"] == "Code Warriors"
