"""Tests for AI brief suggestions and freelancer technical proposal lifecycle."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch
from uuid import UUID, uuid4

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import Settings
from app.main import create_app
from app.schemas.brief import BriefSuggestionAIOutput


def _settings() -> Settings:
    return Settings(
        app_env="test",
        supabase_url="https://example.supabase.co",
        supabase_publishable_key="test-publishable-key",
        gemini_api_key="AIzaTestDummyNotReal",
        gemini_model="gemini-3.1-flash-lite",
        cors_origins="http://localhost:3000",
    )


def test_ai_suggestion_endpoint_client_only_and_advisory() -> None:
    app = create_app(_settings())
    client_id = UUID("11111111-1111-1111-1111-111111111111")
    freelancer_id = UUID("22222222-2222-2222-2222-222222222222")

    payload = {
        "project_title": "Event Portal",
        "original_request": "Build an event website with registration and payments soon.",
        "category": "missing",
        "field_key": "budget",
        "item_label": "Payment functionality",
    }

    # Unauthenticated -> 401
    assert TestClient(app).post("/api/v1/analysis/suggest", json=payload).status_code == 401

    # Freelancer -> 403
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=freelancer_id)
    with patch("app.api.routes.analysis.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = [{"id": str(freelancer_id), "account_role": "freelancer"}]
        r = TestClient(app).post(
            "/api/v1/analysis/suggest",
            json=payload,
            headers={"Authorization": "Bearer tok"},
        )
        assert r.status_code == 403

    # Client -> 200 advisory only
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=client_id)
    mock_out = BriefSuggestionAIOutput(
        suggestion="Clarify whether payments run on-site or via an external provider.",
        suggested_question="Should customers pay directly on the website or via an external service?",
        rationale="Impacts security and integration scope.",
    )
    with (
        patch("app.api.routes.analysis.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req,
        patch(
            "app.api.routes.analysis.generate_brief_suggestion_ai",
            new_callable=AsyncMock,
            return_value=(mock_out, "gemini-3.1-flash-lite"),
        ),
    ):
        mock_req.return_value = [{"id": str(client_id), "account_role": "client"}]
        r = TestClient(app).post(
            "/api/v1/analysis/suggest",
            json=payload,
            headers={"Authorization": "Bearer tok"},
        )
        assert r.status_code == 200
        body = r.json()
        assert body["status_label"] == "AI SUGGESTED"
        assert body["advisory_only"] is True
        assert "pay directly" in body["suggested_question"]


def test_technical_proposal_role_separation_and_mutual_agreement() -> None:
    app = create_app(_settings())
    client_id = UUID("33333333-3333-3333-3333-333333333333")
    freelancer_id = UUID("44444444-4444-4444-4444-444444444444")
    project_id = uuid4()
    selection_id = uuid4()

    stored_messages: list[dict] = []
    project_record = {
        "id": str(project_id),
        "title": "Portal",
        "description": "Event portal brief",
        "deliverables": [],
        "approved_brief_snapshot": {
            "project_title": "Portal",
            "confirmed_requirements": [{"requirement": "Registration", "source_excerpt": "registration"}],
        },
    }

    async def fake_rest(method, path, bearer_token=None, params=None, json_body=None, prefer=None):
        if path == "profiles":
            uid = params["id"].replace("eq.", "")
            role = "freelancer" if uid == str(freelancer_id) else "client"
            return [{"id": uid, "account_role": role}]
        if path == "project_freelancer_selections":
            if "freelancer_user_id" in (params or {}):
                return [
                    {
                        "id": str(selection_id),
                        "project_id": str(project_id),
                        "client_user_id": str(client_id),
                        "freelancer_user_id": str(freelancer_id),
                        "workflow_status": fake_rest.wf_status,
                    }
                ]
            return [
                {
                    "id": str(selection_id),
                    "project_id": str(project_id),
                    "client_user_id": str(client_id),
                    "freelancer_user_id": str(freelancer_id),
                }
            ]
        if path == "project_messages" and method == "POST":
            rec = {"id": str(uuid4()), "created_at": "2026-12-28T06:00:00Z", **json_body}
            stored_messages.append(rec)
            return [rec]
        if path == "project_messages" and method == "GET":
            return list(stored_messages)
        if path == "client_projects" and method == "GET":
            return [dict(project_record)]
        if path == "client_projects" and method == "PATCH":
            project_record["approved_brief_snapshot"] = json_body["approved_brief_snapshot"]
            return [dict(project_record)]
        return []

    fake_rest.wf_status = "INVITED"

    with patch("app.api.routes.platform.SupabaseRestClient.request", side_effect=fake_rest):
        # 1. Freelancer cannot propose while still INVITED -> 400
        app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=freelancer_id)
        r_inv = TestClient(app).post(
            f"/api/v1/platform/selections/{selection_id}/technical-proposals",
            json={
                "field_key": "dependencies",
                "field_label": "Dependencies",
                "proposed_text": "Supabase Auth & Resend email key",
                "rationale": "Needed for notifications.",
            },
            headers={"Authorization": "Bearer f-tok"},
        )
        assert r_inv.status_code == 400

        # 2. After accepting, Freelancer submits proposal -> 201 FREELANCER_PROPOSED
        fake_rest.wf_status = "ACCEPTED"
        r_prop = TestClient(app).post(
            f"/api/v1/platform/selections/{selection_id}/technical-proposals",
            json={
                "field_key": "dependencies",
                "field_label": "Dependencies",
                "proposed_text": "Supabase Auth & Resend email key",
                "rationale": "Needed for notifications.",
            },
            headers={"Authorization": "Bearer f-tok"},
        )
        assert r_prop.status_code == 201
        pid = r_prop.json()["proposal"]["proposal_id"]
        assert r_prop.json()["proposal"]["status"] == "FREELANCER_PROPOSED"

        # 3. Regular chat GET /messages hides internal proposal envelopes
        r_msgs = TestClient(app).get(
            f"/api/v1/platform/selections/{selection_id}/messages",
            headers={"Authorization": "Bearer f-tok"},
        )
        assert r_msgs.status_code == 200
        assert r_msgs.json()["messages"] == []

        # 4. Freelancer attempting to approve own proposal -> 403
        r_self = TestClient(app).post(
            f"/api/v1/platform/selections/{selection_id}/technical-proposals/{pid}/review",
            json={"decision": "ACCEPT", "note": "Self approve"},
            headers={"Authorization": "Bearer f-tok"},
        )
        assert r_self.status_code == 403

        # 5. Client REQUEST_CHANGES without note -> 400
        app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=client_id)
        r_bad = TestClient(app).post(
            f"/api/v1/platform/selections/{selection_id}/technical-proposals/{pid}/review",
            json={"decision": "REQUEST_CHANGES", "note": ""},
            headers={"Authorization": "Bearer c-tok"},
        )
        assert r_bad.status_code == 400

        # 6. Client ACCEPT -> MUTUALLY_AGREED & original confirmed_requirements preserved!
        r_ok = TestClient(app).post(
            f"/api/v1/platform/selections/{selection_id}/technical-proposals/{pid}/review",
            json={"decision": "ACCEPT", "note": "Agreed."},
            headers={"Authorization": "Bearer c-tok"},
        )
        assert r_ok.status_code == 200
        assert r_ok.json()["status"] == "MUTUALLY_AGREED"
        snap = project_record["approved_brief_snapshot"]
        assert snap["confirmed_requirements"][0]["requirement"] == "Registration"
        assert snap["agreed_technical_details"][0]["status"] == "MUTUALLY_AGREED"
        assert snap["agreed_technical_details"][0]["proposal_id"] == pid

        # 7. GET technical-proposals returns folded status + full immutable revision history
        r_list = TestClient(app).get(
            f"/api/v1/platform/selections/{selection_id}/technical-proposals",
            headers={"Authorization": "Bearer c-tok"},
        )
        assert r_list.status_code == 200
        assert r_list.json()["proposals"][0]["status"] == "MUTUALLY_AGREED"
        assert len(r_list.json()["revision_history"]) == 2
