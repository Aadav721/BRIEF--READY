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
