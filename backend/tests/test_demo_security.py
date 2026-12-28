"""Security tests for shared public demo identity restrictions."""

from __future__ import annotations

from uuid import UUID, uuid4

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user, is_demo_user
from app.core.config import Settings
from app.main import create_app

DEMO_CLIENT_ID = UUID("d5dd6c27-b913-41f9-aa7f-9df65457118b")
DEMO_FREELANCER_ID = UUID("e606cc45-9ce1-4726-b2d1-802437eeeea5")
AUTH_HDR = {"Authorization": "Bearer fake-test-jwt"}


def _settings() -> Settings:
    return Settings(
        app_env="test",
        supabase_url="https://example.supabase.co",
        supabase_publishable_key="test-publishable-key-not-real",
        gemini_api_key="test-gemini-key-not-real",
        gemini_model="gemini-3.1-flash-lite",
    )


def test_is_demo_user_matches_strictly_designated_uuids() -> None:
    assert is_demo_user(DEMO_CLIENT_ID) is True
    assert is_demo_user(str(DEMO_FREELANCER_ID)) is True
    assert is_demo_user(uuid4()) is False
    assert is_demo_user(None) is False
    assert is_demo_user("not-a-uuid") is False


def test_demo_accounts_blocked_from_admin_and_external_calendar_oauth() -> None:
    for uid in (DEMO_CLIENT_ID, DEMO_FREELANCER_ID):
        app = create_app(_settings())
        app.dependency_overrides[get_current_user] = lambda u=uid: AuthenticatedUser(id=u)
        tc = TestClient(app)

        assert tc.get("/api/v1/admin/overview", headers=AUTH_HDR).status_code == 403
        assert tc.get("/api/v1/admin/certificates", headers=AUTH_HDR).status_code == 403
        assert tc.get("/api/v1/calendar/google/connect", headers=AUTH_HDR).status_code == 403
