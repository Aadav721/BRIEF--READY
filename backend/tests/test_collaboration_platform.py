"""Tests for collaboration routes, matching, health monitor, RBAC & AI disclaimers."""

from __future__ import annotations

from datetime import date, timedelta
from unittest.mock import AsyncMock, patch
from uuid import UUID, uuid4

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import Settings
from app.main import create_app
from app.services.ai.platform_ai import (
    compute_project_health,
    score_freelancer_match,
    score_opportunity_match,
)


def _settings() -> Settings:
    return Settings(
        app_env="test",
        supabase_url="https://example.supabase.co",
        supabase_publishable_key="unit-test-publishable-key-not-a-real-secret",
        gemini_api_key=None,
        gemini_model="gemini-3.1-flash-lite",
    )


def test_all_new_collab_endpoints_require_auth() -> None:
    app = create_app(_settings())
    tc = TestClient(app)
    uid = uuid4()
    checks = [
        ("POST", "/api/v1/collab/ai/estimate-cost"),
        ("GET", "/api/v1/collab/ai/cost-estimates"),
        ("POST", "/api/v1/collab/ai/check-deliverable"),
        ("POST", "/api/v1/collab/ai/project-assistant"),
        ("POST", "/api/v1/collab/ai/suggest-tasks"),
        ("GET", f"/api/v1/collab/client/projects/{uid}/recommendations"),
        ("GET", "/api/v1/collab/freelancer/smart-matches"),
        ("GET", "/api/v1/collab/freelancer/tasks"),
        ("GET", "/api/v1/collab/freelancer/portfolio"),
        ("GET", "/api/v1/collab/freelancer/certificate-reminders"),
        ("GET", "/api/v1/collab/freelancer/performance"),
        ("GET", "/api/v1/collab/conversations"),
        ("GET", "/api/v1/collab/notifications"),
        ("GET", "/api/v1/collab/meetings"),
        ("GET", "/api/v1/collab/reviews"),
        ("GET", "/api/v1/collab/history"),
        ("GET", "/api/v1/collab/health-overview"),
    ]
    for method, path in checks:
        resp = tc.request(method, path)
        assert resp.status_code == 401, f"{method} {path} returned {resp.status_code}"


def test_removed_milestone_and_dispute_endpoints_return_404_or_405() -> None:
    app = create_app(_settings())
    tc = TestClient(app)
    uid = uuid4()
    removed = [
        ("GET", f"/api/v1/collab/projects/{uid}/milestones"),
        ("POST", f"/api/v1/collab/client/projects/{uid}/milestones"),
        ("PATCH", f"/api/v1/collab/client/milestones/{uid}"),
        ("POST", f"/api/v1/collab/client/milestones/{uid}/review"),
        ("DELETE", f"/api/v1/collab/client/milestones/{uid}"),
        ("PATCH", f"/api/v1/collab/freelancer/milestones/{uid}"),
        ("GET", "/api/v1/collab/disputes"),
        ("POST", f"/api/v1/collab/selections/{uid}/disputes"),
        ("GET", f"/api/v1/collab/disputes/{uid}/messages"),
        ("POST", f"/api/v1/collab/disputes/{uid}/messages"),
        ("GET", "/api/v1/admin/disputes"),
        ("GET", f"/api/v1/admin/disputes/{uid}"),
        ("PATCH", f"/api/v1/admin/disputes/{uid}"),
        ("POST", f"/api/v1/admin/disputes/{uid}/notes"),
    ]
    for method, path in removed:
        resp = tc.request(method, path)
        assert resp.status_code in (404, 405), f"Expected 404/405 for removed {method} {path}, got {resp.status_code}"


def test_collab_role_separation_rejects_cross_role_access() -> None:
    app = create_app(_settings())
    free_id = UUID("11111111-1111-4111-8111-111111111111")
    client_id = UUID("22222222-2222-4222-8222-222222222222")
    proj_id = uuid4()

    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=free_id)
    with patch("app.api.routes.collaboration.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = [{"id": str(free_id), "account_role": "freelancer"}]
        tc = TestClient(app)
        assert tc.post(
            "/api/v1/collab/ai/estimate-cost",
            json={"title": "Test", "description": "Valid description text."},
            headers={"Authorization": "Bearer fake-token"},
        ).status_code == 403
        assert tc.get(
            f"/api/v1/collab/client/projects/{proj_id}/recommendations",
            headers={"Authorization": "Bearer fake-token"},
        ).status_code == 403

    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=client_id)
    with patch("app.api.routes.collaboration.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = [{"id": str(client_id), "account_role": "client"}]
        tc = TestClient(app)
        assert tc.get(
            "/api/v1/collab/freelancer/smart-matches",
            headers={"Authorization": "Bearer fake-token"},
        ).status_code == 403
        assert tc.post(
            "/api/v1/collab/ai/project-assistant",
            json={"project_id": str(proj_id), "question": "What should I build?"},
            headers={"Authorization": "Bearer fake-token"},
        ).status_code == 403
        assert tc.get(
            "/api/v1/collab/freelancer/tasks",
            headers={"Authorization": "Bearer fake-token"},
        ).status_code == 403


def test_deterministic_matching_and_recommendations_are_explainable() -> None:
    proj = {"required_skills": ["Next.js", "FastAPI", "PostgreSQL"], "category": "Web Development"}
    fp = {
        "skills": ["Next.js", "FastAPI", "Docker"],
        "specialization": "Web Development",
        "preferred_categories": ["Web Development"],
        "years_experience": 4,
        "portfolio_items": [{"id": "1"}],
        "availability_status": "AVAILABLE",
    }
    rec = score_freelancer_match(proj, fp, [{"verification_status": "VERIFIED"}], 2, 4.5)
    assert 60 <= rec["compatibility_score"] <= 100
    assert rec["skills_match_percent"] == 67
    assert rec["verified_certificates"] == 1
    assert "assistive" in rec["disclaimer"].lower()
    assert rec["reasons"]

    opp_match = score_opportunity_match(proj, fp, 1)
    assert opp_match["match_percent"] >= 70
    assert "fastapi" in opp_match["matching_skills"]
    assert "postgresql" in opp_match["missing_skills"]


def test_project_health_monitor_classifies_on_track_at_risk_and_delayed() -> None:
    today = date.today()
    on_track = compute_project_health(
        project={"status": "WORK_IN_PROGRESS", "deadline": (today + timedelta(days=30)).isoformat()},
        submissions=[],
        activity_logs=[],
    )
    assert on_track["health_status"] == "ON_TRACK"

    at_risk = compute_project_health(
        project={"status": "WORK_IN_PROGRESS", "deadline": (today + timedelta(days=10)).isoformat()},
        submissions=[{"status": "SUBMITTED"}],
        activity_logs=[],
    )
    assert at_risk["health_status"] == "AT_RISK"
    assert any("review" in a.lower() for a in at_risk["client_actions"])

    delayed = compute_project_health(
        project={"status": "WORK_IN_PROGRESS", "deadline": (today - timedelta(days=2)).isoformat()},
        submissions=[],
        activity_logs=[],
    )
    assert delayed["health_status"] == "DELAYED"
    assert any("passed" in e.lower() for e in delayed["evidence"])


def test_notifications_filter_out_milestone_and_dispute_items() -> None:
    app = create_app(_settings())
    cid = UUID("44444444-4444-4444-8444-444444444444")
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=cid)
    rows = [
        {"id": str(uuid4()), "category": "MILESTONE", "title": "Milestone updated", "link_path": "/client/milestones", "is_read": False},
        {"id": str(uuid4()), "category": "DISPUTE", "title": "Dispute opened", "link_path": "/client/disputes", "is_read": False},
        {"id": str(uuid4()), "category": "MESSAGE", "title": "New message", "link_path": "/client/messages", "is_read": False},
        {"id": str(uuid4()), "category": "MEETING", "title": "Meeting scheduled", "link_path": "/client/meetings", "is_read": True},
    ]
    with patch("app.api.routes.collaboration.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = rows
        resp = TestClient(app).get("/api/v1/collab/notifications", headers={"Authorization": "Bearer fake-token"})
        assert resp.status_code == 200
        body = resp.json()
        assert len(body["notifications"]) == 2
        assert body["unread_count"] == 1
        assert {n["category"] for n in body["notifications"]} == {"MESSAGE", "MEETING"}


def test_meeting_validation_rules() -> None:
    app = create_app(_settings())
    cid = UUID("33333333-3333-4333-8333-333333333333")
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=cid)
    with patch("app.api.routes.collaboration.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = [{"id": str(cid), "account_role": "client"}]
        # Invalid meeting end_at <= start_at rejected with 400
        bad_mtg = TestClient(app).post(
            f"/api/v1/collab/selections/{uuid4()}/meetings",
            json={
                "title": "Bad time",
                "start_at": "2026-12-30T12:00:00Z",
                "end_at": "2026-12-30T11:00:00Z",
            },
            headers={"Authorization": "Bearer fake-token"},
        )
        assert bad_mtg.status_code == 400
        # Non-HTTPS meeting URL rejected with 422
        bad_url = TestClient(app).post(
            f"/api/v1/collab/selections/{uuid4()}/meetings",
            json={
                "title": "Bad url",
                "start_at": "2026-12-30T12:00:00Z",
                "end_at": "2026-12-30T13:00:00Z",
                "meeting_url": "http://insecure.example/room",
            },
            headers={"Authorization": "Bearer fake-token"},
        )
        assert bad_url.status_code == 422


def test_conversations_separate_multiple_accepted_projects_with_files_and_names() -> None:
    app = create_app(_settings())
    free_id = uuid4()
    client_a = uuid4()
    client_b = uuid4()
    sel_a = uuid4()
    sel_b = uuid4()
    sel_inv = uuid4()
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=free_id)

    with patch("app.api.routes.collaboration.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(free_id), "account_role": "freelancer"}],
            [
                {"id": str(sel_inv), "project_id": str(uuid4()), "client_user_id": str(client_a), "freelancer_user_id": str(free_id), "shared_project_title": "Pending Invite", "shared_organization_name": "Org A", "workflow_status": "INVITED", "updated_at": "2026-12-28T15:00:00Z"},
                {"id": str(sel_a), "project_id": str(uuid4()), "client_user_id": str(client_a), "freelancer_user_id": str(free_id), "shared_project_title": "Bakery Website", "shared_organization_name": "GreenLeaf", "workflow_status": "ACCEPTED", "updated_at": "2026-12-28T12:00:00Z"},
                {"id": str(sel_b), "project_id": str(uuid4()), "client_user_id": str(client_b), "freelancer_user_id": str(free_id), "shared_project_title": "Clinic Portal", "shared_organization_name": "CarePlus", "workflow_status": "WORK_IN_PROGRESS", "updated_at": "2026-12-28T13:00:00Z"},
            ],
            [
                {"id": "m-b", "selection_id": str(sel_b), "sender_user_id": str(client_b), "sender_role": "client", "body": "Please review updated wireframes.", "read_at": None, "created_at": "2026-12-28T14:00:00Z"},
                {"id": "m-a", "selection_id": str(sel_a), "sender_user_id": str(client_a), "sender_role": "client", "body": "Welcome aboard!", "read_at": "2026-12-28T12:30:00Z", "created_at": "2026-12-28T12:05:00Z"},
            ],
            [
                {"id": "att-1", "selection_id": str(sel_a), "uploader_role": "client", "original_filename": "menu.pdf", "file_size_bytes": 24000, "created_at": "2026-12-28T12:10:00Z"},
                {"id": "att-2", "selection_id": str(sel_a), "uploader_role": "client", "original_filename": "logo.png", "file_size_bytes": 12000, "created_at": "2026-12-28T12:12:00Z"},
            ],
            [
                {"user_id": str(client_a), "display_name": "Aadav K"},
                {"user_id": str(client_b), "display_name": "Maya R"},
            ],
        ]
        resp = TestClient(app).get("/api/v1/collab/conversations", headers={"Authorization": "Bearer fake-token"})
        assert resp.status_code == 200
        convos = resp.json()["conversations"]
        assert len(convos) == 3
        # Accepted projects come before INVITED, ordered by latest activity
        assert [c["shared_project_title"] for c in convos] == ["Clinic Portal", "Bakery Website", "Pending Invite"]
        assert convos[0]["counterparty_name"] == "Maya R"
        assert convos[0]["unread_count"] == 1
        assert convos[0]["attachment_count"] == 0
        assert convos[0]["is_accepted"] is True
        assert convos[1]["counterparty_name"] == "Aadav K"
        assert convos[1]["unread_count"] == 0
        assert convos[1]["attachment_count"] == 2
        assert convos[1]["is_accepted"] is True
        assert convos[2]["is_accepted"] is False
        # Ensure partner lookup ran via JWT RPC (no service role) and zero emails leaked
        rpc_call = mock_req.call_args_list[4]
        assert rpc_call.args == ("POST", "rpc/get_conversation_partner_names")
        assert rpc_call.kwargs.get("use_service_role", False) is False
        for c in convos:
            assert "email" not in c

    # Empty state returns empty list cleanly
    with patch("app.api.routes.collaboration.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(free_id), "account_role": "freelancer"}],
            [],
            [],
            [],
        ]
        empty_resp = TestClient(app).get("/api/v1/collab/conversations", headers={"Authorization": "Bearer fake-token"})
        assert empty_resp.status_code == 200
        assert empty_resp.json()["conversations"] == []


def test_chat_and_attachments_blocked_before_acceptance_and_hide_tech_protocol_msgs() -> None:
    app = create_app(_settings())
    client_id = uuid4()
    sel_invited = uuid4()
    sel_declined = uuid4()
    sel_accepted = uuid4()
    proj_id = uuid4()
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=client_id)
    tc = TestClient(app)

    # Pre-acceptance messaging returns 403
    with patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(client_id), "account_role": "client"}],
            [{"id": str(sel_invited), "project_id": str(proj_id), "client_user_id": str(client_id), "freelancer_user_id": str(uuid4()), "workflow_status": "INVITED"}],
        ]
        r_inv = tc.post(
            f"/api/v1/platform/selections/{sel_invited}/messages",
            json={"body": "Can we start early?"},
            headers={"Authorization": "Bearer fake-token"},
        )
        assert r_inv.status_code == 403

    # Declined selection attachment upload returns 403
    with patch("app.api.routes.collaboration.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(client_id), "account_role": "client"}],
            [{"id": str(sel_declined), "project_id": str(proj_id), "workflow_status": "DECLINED"}],
        ]
        r_att = tc.post(
            f"/api/v1/collab/selections/{sel_declined}/attachments",
            files={"file": ("spec.txt", b"hello project", "text/plain")},
            headers={"Authorization": "Bearer fake-token"},
        )
        assert r_att.status_code == 403

    # Tech proposal protocol JSON messages are hidden from conversation previews and unread counts
    with patch("app.api.routes.collaboration.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(client_id), "account_role": "client"}],
            [{"id": str(sel_accepted), "project_id": str(proj_id), "client_user_id": str(client_id), "freelancer_user_id": str(uuid4()), "shared_project_title": "App Build", "shared_organization_name": "Org", "workflow_status": "ACCEPTED", "updated_at": "2026-12-28T12:00:00Z"}],
            [
                {"id": "proto", "selection_id": str(sel_accepted), "sender_user_id": str(uuid4()), "sender_role": "freelancer", "body": "[BRIEFREADY_TECH_PROPOSAL_V1] {\"stack\":\"Next.js\"}", "read_at": None, "created_at": "2026-12-28T14:00:00Z"},
                {"id": "real", "selection_id": str(sel_accepted), "sender_user_id": str(uuid4()), "sender_role": "freelancer", "body": "Ready for kickoff!", "read_at": None, "created_at": "2026-12-28T13:00:00Z"},
            ],
            [],
            [],
        ]
        resp = tc.get("/api/v1/collab/conversations", headers={"Authorization": "Bearer fake-token"})
        assert resp.status_code == 200
        convo = resp.json()["conversations"][0]
        assert convo["latest_message"]["body"] == "Ready for kickoff!"
        assert convo["unread_count"] == 1

    # Team client-leader chat blocked while OFFERED/ROSTER_PENDING/DECLINED/CANCELLED
    assign_id = uuid4()
    with patch("app.db.supabase_rest.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = [{"id": str(assign_id), "team_id": str(uuid4()), "client_user_id": str(client_id), "team_leader_user_id": str(uuid4()), "workflow_status": "OFFERED"}]
        r_team = tc.post(
            f"/api/v1/teams/assignments/{assign_id}/client-messages",
            json={"body": "Hello team"},
            headers={"Authorization": "Bearer fake-token"},
        )
        assert r_team.status_code == 403


def test_meeting_proposal_and_reminder_for_both_client_and_freelancer() -> None:
    from app.db.supabase_rest import SupabaseRestError

    app = create_app(_settings())
    client_id = uuid4()
    freelancer_id = uuid4()
    proj_id = uuid4()
    sel_id = uuid4()
    mtg_id = uuid4()

    # 1. Unauthenticated remind -> 401
    assert TestClient(app).post(f"/api/v1/collab/meetings/{mtg_id}/remind", json={}).status_code == 401

    # 2. Freelancer sends reminder via JWT-scoped RPC (no service role needed)
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=freelancer_id)
    with patch("app.api.routes.collaboration.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(freelancer_id), "account_role": "freelancer"}],
            {"reminded": True, "recipient_role": "client", "already_sent_recently": False},
        ]
        res = TestClient(app).post(
            f"/api/v1/collab/meetings/{mtg_id}/remind",
            json={"note": "Sharing agenda in 5 mins"},
            headers={"Authorization": "Bearer real-free-jwt"},
        )
        assert res.status_code == 200
        assert res.json() == {"reminded": True, "recipient_role": "client", "already_sent_recently": False}
        rpc_call = mock_req.call_args_list[1]
        assert rpc_call.args == ("POST", "rpc/send_meeting_reminder")
        assert rpc_call.kwargs["bearer_token"] == "real-free-jwt"
        assert rpc_call.kwargs.get("use_service_role", False) is False
        assert rpc_call.kwargs["json_body"] == {
            "p_meeting_id": str(mtg_id),
            "p_note": "Sharing agenda in 5 mins",
        }

    # 3. Client sends reminder; duplicate within 1-minute bucket returns already_sent_recently=True
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=client_id)
    with patch("app.api.routes.collaboration.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(client_id), "account_role": "client"}],
            {"reminded": True, "recipient_role": "freelancer", "already_sent_recently": True},
        ]
        res2 = TestClient(app).post(
            f"/api/v1/collab/meetings/{mtg_id}/remind",
            json={},
            headers={"Authorization": "Bearer fake-token"},
        )
        assert res2.status_code == 200
        assert res2.json() == {"reminded": True, "recipient_role": "freelancer", "already_sent_recently": True}

    # 4. Proposing meeting on DECLINED selection -> 409
    with patch("app.api.routes.collaboration.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(client_id), "account_role": "client"}],
            [{"id": str(sel_id), "project_id": str(proj_id), "workflow_status": "DECLINED"}],
        ]
        bad = TestClient(app).post(
            f"/api/v1/collab/selections/{sel_id}/meetings",
            json={"title": "Too Late", "start_at": "2026-12-30T10:00:00Z", "end_at": "2026-12-30T11:00:00Z"},
            headers={"Authorization": "Bearer fake-token"},
        )
        assert bad.status_code == 409

    # 5. Reminder on COMPLETED meeting -> 409
    with patch("app.api.routes.collaboration.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(client_id), "account_role": "client"}],
            SupabaseRestError("Reminders can only be sent for proposed, rescheduled, or accepted meetings.", status_code=409),
        ]
        bad_rem = TestClient(app).post(
            f"/api/v1/collab/meetings/{mtg_id}/remind",
            json={},
            headers={"Authorization": "Bearer fake-token"},
        )
        assert bad_rem.status_code == 409
