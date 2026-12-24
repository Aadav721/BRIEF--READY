"""Round 3 tests: Execution Intelligence, Deliverable Verification, Trust, Admin, Calendar, Security."""

from __future__ import annotations

from datetime import date, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.api.routes.calendar import _safe_ics_escape, _sign_state, _verify_state
from app.api.routes.collaboration import _extract_attachment_text
from app.api.routes.execution import _compute_progress, _detect_dependency_warnings
from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import Settings
from app.db.supabase_rest import SupabaseRestError
from app.main import create_app
from app.schemas.round3 import (
    DeliverableVerificationAIOutput,
    DeliverableVerificationRow,
    ExecutionMilestoneAIItem,
    ExecutionPlanAIOutput,
    ExecutionTaskAIItem,
    PortfolioEnhanceAIOutput,
)
from app.services.certificates.verifier import analyze_certificate_bytes


def _make_settings(*, with_service_role: bool = False) -> Settings:
    return Settings(
        app_env="test",
        gemini_api_key="DUMMY-GEMINI-ROUND3-TEST-KEY",
        gemini_model="gemini-3.1-flash-lite",
        ai_provider="gemini",
        supabase_url="https://example.supabase.co",
        supabase_publishable_key="DUMMY-PUB-KEY",
        supabase_service_role_key="DUMMY-SVC-KEY" if with_service_role else None,
        calendar_token_encryption_key="DUMMY-CAL-ENC-KEY-32BYTES-LONG!!",
    )


def _client_with_user(settings: Settings, role_user_id: str) -> TestClient:
    app = create_app(settings=settings)
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        id=role_user_id, email="dummy@example.test", role="authenticated"
    )
    return TestClient(app)


def _auth_headers() -> dict[str, str]:
    return {"Authorization": "Bearer dummy-test-jwt"}


def test_role_escalation_to_admin_blocked_by_schema() -> None:
    uid = str(uuid4())
    tc = _client_with_user(_make_settings(), uid)
    resp = tc.post("/api/v1/platform/role", headers=_auth_headers(), json={"account_role": "admin"})
    assert resp.status_code == 422


def test_round3_unauthenticated_endpoints_return_401() -> None:
    app = create_app(settings=_make_settings())
    tc = TestClient(app)
    fake_id = str(uuid4())
    for method, path in [
        ("GET", f"/api/v1/execution/projects/{fake_id}/plan"),
        ("POST", f"/api/v1/execution/projects/{fake_id}/generate-plan"),
        ("GET", "/api/v1/execution/freelancer/my-tasks"),
        ("POST", "/api/v1/collab/ai/verify-deliverable"),
        ("POST", "/api/v1/collab/ai/compare-submissions"),
        ("POST", "/api/v1/collab/ai/enhance-portfolio"),
        ("GET", "/api/v1/trust/me"),
        ("GET", f"/api/v1/trust/freelancers/{fake_id}"),
        ("GET", "/api/v1/admin/overview"),
        ("GET", "/api/v1/admin/disputes"),
        ("GET", "/api/v1/admin/certificates"),
        ("GET", "/api/v1/admin/audit-logs"),
        ("GET", "/api/v1/calendar/status"),
        ("GET", f"/api/v1/calendar/meetings/{fake_id}.ics"),
    ]:
        r = tc.request(method, path)
        assert r.status_code == 401, f"Expected 401 for {method} {path}, got {r.status_code}"


def test_execution_helpers_progress_and_dependency_warnings() -> None:
    tasks = [
        {"task_key": "T-1", "status": "NOT_STARTED", "dependencies": []},
        {"task_key": "T-2", "status": "IN_PROGRESS", "dependencies": ["T-1"]},
        {"task_key": "T-3", "status": "COMPLETED", "dependencies": ["T-99"]},
    ]
    prog = _compute_progress(tasks)
    assert prog["total"] == 3
    assert prog["counts"]["COMPLETED"] == 1
    assert prog["percent_completed"] == 33
    warnings = _detect_dependency_warnings(tasks)
    assert any("T-2" in w and "T-1" in w for w in warnings)
    assert any("T-99" in w for w in warnings)


def test_execution_plan_forbidden_for_freelancer_and_graceful_pre_migration() -> None:
    uid = str(uuid4())
    pid = str(uuid4())
    tc = _client_with_user(_make_settings(), uid)

    async def fake_fl_req(self, method, path, **kwargs):
        if path == "profiles":
            return [{"id": uid, "account_role": "freelancer"}]
        return []

    with patch("app.db.supabase_rest.SupabaseRestClient.request", new=fake_fl_req):
        r = tc.post(f"/api/v1/execution/projects/{pid}/generate-plan", headers=_auth_headers(), json={})
        assert r.status_code == 403

    async def fake_cl_req(self, method, path, **kwargs):
        if path == "profiles":
            return [{"id": uid, "account_role": "client"}]
        if path == "client_projects":
            return [{"id": pid, "client_user_id": uid, "title": "Test App", "description": "Build an app", "approved_brief_snapshot": {"confirmed_requirements": []}}]
        if path == "project_milestones":
            return []
        if path in ("execution_plans", "execution_tasks"):
            raise SupabaseRestError("relation \"public.execution_plans\" does not exist", status_code=404)
        return []

    fake_ai = ExecutionPlanAIOutput(
        summary="2-week plan",
        milestones=[ExecutionMilestoneAIItem(title="M1", description="Core", suggested_days_from_start=7, expected_deliverables=["API"], acceptance_criteria=["Tests pass"], dependencies=[])],
        tasks=[ExecutionTaskAIItem(task_key="T-1", title="Setup", description="Init repo", milestone_title="M1", priority="HIGH", estimated_hours=4, suggested_days_from_start=2, dependencies=[], acceptance_criteria=["CI green"])],
        missing_tasks=["Deployment checklist TBC"],
        risk_status="AT_RISK",
        risk_explanation="Deadline not specified yet.",
        risk_recommendations=["Confirm final deadline."],
    )
    with patch("app.db.supabase_rest.SupabaseRestClient.request", new=fake_cl_req), \
         patch("app.api.routes.execution.generate_execution_plan_ai", new=AsyncMock(return_value=(fake_ai, "gemini-3.1-flash-lite"))):
        r2 = tc.post(f"/api/v1/execution/projects/{pid}/generate-plan", headers=_auth_headers(), json={})
        assert r2.status_code == 201
        body = r2.json()
        assert body["persisted"] is False
        assert body["migration_required"] is True
        assert body["tasks"][0]["status"] == "NOT_STARTED"


def test_admin_endpoints_reject_client_and_freelancer() -> None:
    for role in ("client", "freelancer"):
        uid = str(uuid4())
        tc = _client_with_user(_make_settings(), uid)

        async def fake_req(self, method, path, **kwargs):
            if path == "profiles":
                return [{"id": uid, "display_name": "NonAdmin", "account_role": role}]
            return []

        with patch("app.db.supabase_rest.SupabaseRestClient.request", new=fake_req):
            assert tc.get("/api/v1/admin/overview", headers=_auth_headers()).status_code == 403
            assert tc.get("/api/v1/admin/disputes", headers=_auth_headers()).status_code == 403
            assert tc.get("/api/v1/admin/certificates", headers=_auth_headers()).status_code == 403
            assert tc.get("/api/v1/admin/audit-logs", headers=_auth_headers()).status_code == 403


def test_admin_dispute_resolution_and_cert_decision_guards() -> None:
    admin_id = str(uuid4())
    dispute_id = str(uuid4())
    cert_id = str(uuid4())
    tc = _client_with_user(_make_settings(with_service_role=False), admin_id)
    audit_calls: list[dict] = []

    async def fake_req(self, method, path, **kwargs):
        if path == "profiles":
            return [{"id": admin_id, "display_name": "Admin", "account_role": "admin"}]
        if path == "project_disputes" and method == "GET":
            return [{"id": dispute_id, "status": "OPEN", "resolution_decision": "", "resolution_note": ""}]
        if path == "project_disputes" and method == "PATCH":
            return [{"id": dispute_id, **kwargs["json_body"]}]
        if path == "admin_audit_logs" and method == "POST":
            audit_calls.append(kwargs["json_body"])
            return [kwargs["json_body"]]
        return []

    with patch("app.db.supabase_rest.SupabaseRestClient.request", new=fake_req):
        # Missing resolution_note on RESOLVED -> 400
        r_bad = tc.patch(f"/api/v1/admin/disputes/{dispute_id}", headers=_auth_headers(), json={"status": "RESOLVED", "resolution_note": ""})
        assert r_bad.status_code == 400

        # Valid resolution -> 200 + audit log created
        r_ok = tc.patch(
            f"/api/v1/admin/disputes/{dispute_id}",
            headers=_auth_headers(),
            json={"status": "RESOLVED", "resolution_decision": "Mutual revision", "resolution_note": "Both parties agreed."},
        )
        assert r_ok.status_code == 200
        assert len(audit_calls) == 1
        assert audit_calls[0]["action_type"] == "DISPUTE_STATUS_UPDATED"

        # Without service role, manual cert decision must fail honestly with 503
        r_cert = tc.post(
            f"/api/v1/admin/certificates/{cert_id}/decision",
            headers=_auth_headers(),
            json={"decision": "VERIFIED", "reviewer_notes": "Checked official issuer."},
        )
        assert r_cert.status_code == 503


def test_extract_attachment_text_and_deliverable_verification_and_portfolio_ai() -> None:
    assert "Hello world" in _extract_attachment_text(b"Hello world", "text/plain")
    assert _extract_attachment_text(b"\x00\x01\x02binary", "text/plain") == ""
    assert _extract_attachment_text(b"\x89PNG\r\n\x1a\n", "image/png") == ""

    uid = str(uuid4())
    pid = str(uuid4())
    tc_cl = _client_with_user(_make_settings(), uid)

    async def fake_cl(self, method, path, **kwargs):
        if path == "profiles":
            return [{"id": uid, "account_role": "client"}]
        if path == "client_projects":
            return [{"id": pid, "title": "P", "description": "D", "approved_brief_snapshot": {}}]
        if path == "deliverable_ai_reviews" and method == "POST":
            return [kwargs["json_body"]]
        return []

    ver_out = DeliverableVerificationAIOutput(
        overall_status="INCOMPLETE",
        summary="Missing docs",
        requirement_checks=[
            DeliverableVerificationRow(
                requirement="Auth",
                status="PASS",
                expected_result="Login",
                submitted_evidence="Quoted login module",
                ai_review="Described in text",
                potential_issue="Runtime untested",
                suggested_action="Verify live",
            )
        ],
        missing_items=["Deployment docs"],
        inconsistencies=[],
        improvement_recommendations=["Attach README"],
        manual_inspection_items=["Test login live"],
    )
    with patch("app.db.supabase_rest.SupabaseRestClient.request", new=fake_cl), \
         patch("app.api.routes.collaboration.verify_deliverable_comprehensive_ai", new=AsyncMock(return_value=(ver_out, "gemini-3.1-flash-lite"))):
        r = tc_cl.post(
            "/api/v1/collab/ai/verify-deliverable",
            headers=_auth_headers(),
            json={"project_id": pid, "submission_title": "v1", "submission_summary": "Login module completed and tested locally."},
        )
        assert r.status_code == 201
        assert r.json()["verification"]["overall_status"] == "INCOMPLETE"
        assert r.json()["review"]["ai_cannot_auto_approve"] is True

    # Portfolio enhance requires freelancer role
    tc_fl = _client_with_user(_make_settings(), uid)

    async def fake_fl(self, method, path, **kwargs):
        if path == "profiles":
            return [{"id": uid, "account_role": "freelancer"}]
        return []

    enh_out = PortfolioEnhanceAIOutput(
        improved_description="Built a clean REST API using FastAPI.",
        project_summary="REST API backend",
        skill_explanations=["FastAPI: structured REST endpoints"],
        grammar_notes=["Fixed capitalization"],
    )
    with patch("app.db.supabase_rest.SupabaseRestClient.request", new=fake_fl), \
         patch("app.api.routes.collaboration.enhance_portfolio_content_ai", new=AsyncMock(return_value=(enh_out, "gemini-3.1-flash-lite"))):
        r_enh = tc_fl.post(
            "/api/v1/collab/ai/enhance-portfolio",
            headers=_auth_headers(),
            json={"title": "API", "description": "built api in fastapi", "skills": ["FastAPI"]},
        )
        assert r_enh.status_code == 200
        assert r_enh.json()["suggestion"]["improved_description"].startswith("Built")


def test_certificate_expired_status_and_trust_separation() -> None:
    import io
    from PIL import Image

    past = date.today() - timedelta(days=10)
    buf = io.BytesIO()
    Image.new("RGB", (400, 300), color="white").save(buf, format="PNG")
    report = analyze_certificate_bytes(
        file_bytes=buf.getvalue(),
        filename="expired-cert.png",
        profile_display_name="Test User",
        claimed_title="Cloud Cert",
        claimed_issuer="Test Issuer",
        claimed_expiry_date=past,
    )
    assert report.status_decision == "EXPIRED"

    uid = str(uuid4())
    tc = _client_with_user(_make_settings(), uid)

    async def fake_req(self, method, path, **kwargs):
        if path == "profiles":
            return [{"id": uid, "account_role": "freelancer"}]
        if path == "freelancer_profiles":
            return [{"user_id": uid, "display_name": "Dev", "headline": "Eng", "skills": ["FastAPI"], "portfolio_items": [{"title": "FastAPI App", "description": "API"}], "identity_verification_badge": "UNVERIFIED", "is_public": True}]
        if path == "certificates":
            return [{"id": str(uuid4()), "title": "FastAPI Cert", "issuing_organization": "Org", "expiry_date": past.isoformat(), "verification_status": "PENDING"}]
        if path == "portfolio_showcase_items":
            return []
        if path == "project_reviews":
            return []
        if path == "project_freelancer_selections":
            return []
        return []

    with patch("app.db.supabase_rest.SupabaseRestClient.request", new=fake_req):
        r = tc.get("/api/v1/trust/me", headers=_auth_headers())
        assert r.status_code == 200
        data = r.json()
        assert data["certificate_verification"]["counts"]["EXPIRED"] == 1
        assert data["identity_verification"]["status"] == "UNVERIFIED"
        assert data["skill_assessment"]["skills"][0]["is_official_certification"] is False


def test_calendar_ics_and_oauth_state_security() -> None:
    settings = _make_settings()
    state = _sign_state(settings, "u-123", "/client/meetings")
    verified = _verify_state(settings, state)
    assert verified["uid"] == "u-123"
    assert _safe_ics_escape("Hello, world;\nNext") == "Hello\\, world\\;\\nNext"

    uid = str(uuid4())
    mid = str(uuid4())
    tc = _client_with_user(settings, uid)

    async def fake_req(self, method, path, **kwargs):
        if path == "project_meetings":
            return [{
                "id": mid,
                "title": "Kickoff, Sync",
                "agenda": "Review scope",
                "start_at": "2026-12-30T10:00:00+00:00",
                "end_at": "2026-12-30T10:30:00+00:00",
                "timezone": "UTC",
                "meeting_url": "https://meet.example.org/room",
                "location": "",
                "status": "ACCEPTED",
            }]
        return []

    with patch("app.db.supabase_rest.SupabaseRestClient.request", new=fake_req):
        r_ics = tc.get(f"/api/v1/calendar/meetings/{mid}.ics", headers=_auth_headers())
        assert r_ics.status_code == 200
        assert "BEGIN:VCALENDAR" in r_ics.text
        assert "Kickoff\\, Sync" in r_ics.text
        assert tc.get("/api/v1/calendar/google/connect", headers=_auth_headers()).status_code == 503


def test_client_profile_upsert_avoids_merge_duplicates() -> None:
    uid = str(uuid4())
    tc = _client_with_user(_make_settings(), uid)
    prefers: list[str | None] = []

    async def fake_req(self, method, path, **kwargs):
        prefers.append(kwargs.get("prefer"))
        if path == "profiles":
            return [{"id": uid, "account_role": "client"}]
        if path == "client_profiles" and method == "GET":
            return [{"user_id": uid}]
        if path == "client_profiles" and method == "PATCH":
            return [{"user_id": uid, **kwargs["json_body"]}]
        return []

    with patch("app.db.supabase_rest.SupabaseRestClient.request", new=fake_req):
        r = tc.put("/api/v1/platform/client/profile", headers=_auth_headers(), json={"organization_name": "Acme"})
        assert r.status_code == 200
        assert all("merge-duplicates" not in (p or "") for p in prefers)
