"""Comprehensive Phase 3 tests for AI analysis, validation, retries, and error handling."""

from __future__ import annotations

from types import SimpleNamespace

import httpx2
import openai
import pytest
from fastapi.testclient import TestClient

from uuid import UUID

from app.api.routes.analysis import get_analysis_provider, require_client_user
from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import Settings
from app.main import create_app
from app.schemas.brief import (
    AIAnalysisDraft,
    ClarificationPriority,
    ClarificationQuestionDraft,
    ConfirmedRequirementDraft,
    DeliverableDraft,
    ImportanceLevel,
    MissingRequirementDraft,
    ProjectBriefDraft,
    ProjectRequestInput,
    UnclearRequirementDraft,
)
from app.services.ai.base import (
    AIProviderAuthError,
    AIProviderInvalidResponseError,
    AIProviderRateLimitError,
    AIProviderTimeoutError,
    AIProviderUnavailableError,
    RequirementAnalysisProvider,
)
from app.services.ai.factory import get_ai_provider
from app.services.ai.openai_provider import OpenAIAnalysisProvider
from app.services.ai.validator import is_exact_substring, validate_analysis_excerpts

SAMPLE_REQUEST = "Build a modern website quickly with login and payment features."


def make_valid_draft(
    *,
    confirmed_excerpt: str = "with login",
    unclear_excerpt: str = "quickly",
    missing_excerpt: str | None = None,
) -> AIAnalysisDraft:
    return AIAnalysisDraft(
        project_title="Modern Website with Login and Payments",
        project_summary="Client requests a modern website with login and payment features; timeline and scope need clarification.",
        confirmed_requirements=[
            ConfirmedRequirementDraft(
                requirement="User login capability",
                source_excerpt=confirmed_excerpt,
                importance=ImportanceLevel.HIGH,
            ),
            ConfirmedRequirementDraft(
                requirement="Payment features",
                source_excerpt="payment features",
                importance=ImportanceLevel.HIGH,
            ),
        ],
        unclear_requirements=[
            UnclearRequirementDraft(
                requirement="Timeline expectation",
                source_excerpt=unclear_excerpt,
                issue="No target launch date or milestone schedule is specified.",
                importance=ImportanceLevel.HIGH,
            )
        ],
        missing_requirements=[
            MissingRequirementDraft(
                requirement="Target delivery deadline",
                source_excerpt=missing_excerpt,
                reason="Required to plan schedule and MVP scope.",
                importance=ImportanceLevel.HIGH,
            )
        ],
        deliverables=[
            DeliverableDraft(
                title="Login flow",
                description="Authentication flow once method and roles are confirmed.",
                status="pending",
            )
        ],
        clarification_questions=[
            ClarificationQuestionDraft(
                question="What is the expected delivery deadline?",
                priority=ClarificationPriority.HIGH,
                related_requirement="Target delivery deadline",
            )
        ],
        project_brief=ProjectBriefDraft(
            objective="To Be Confirmed",
            target_audience="To Be Confirmed",
            scope=[],
            features=["Login", "Payment features"],
            content_requirements=[],
            deadline="To Be Confirmed",
            acceptance_criteria=[],
            constraints="To Be Confirmed",
            responsibilities="To Be Confirmed",
        ),
    )


class FakeProvider(RequirementAnalysisProvider):
    provider_name = "mock-openai"
    model_name = "mock-model"

    def __init__(self, outcomes: list[AIAnalysisDraft | Exception]) -> None:
        self._outcomes = list(outcomes)
        self.calls: list[str | None] = []

    @property
    def is_configured(self) -> bool:
        return True

    async def analyze_request(
        self,
        payload: ProjectRequestInput,
        correction_feedback: str | None = None,
    ) -> AIAnalysisDraft:
        self.calls.append(correction_feedback)
        outcome = self._outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


def make_app(settings: Settings | None = None, provider: RequirementAnalysisProvider | None = None):
    active = settings or Settings(
        app_env="test",
        ai_provider="unconfigured",
        gemini_api_key=None,
        gemini_model="",
        openai_api_key=None,
        openai_model="",
        ai_api_key=None,
    )
    app = create_app(settings=active)
    test_user = AuthenticatedUser(
        id=UUID("00000000-0000-4000-8000-000000000001"),
        email="tester@example.com",
    )
    app.dependency_overrides[get_current_user] = lambda: test_user
    app.dependency_overrides[require_client_user] = lambda: test_user
    if provider is not None:
        app.dependency_overrides[get_analysis_provider] = lambda: provider
    return app


def test_empty_and_short_and_oversized_requests_rejected() -> None:
    app = make_app(provider=FakeProvider([]))
    with TestClient(app) as client:
        for bad in ("", "   ", "too short"):
            resp = client.post(
                "/api/v1/analysis",
                json={"project_title": "Valid Title", "original_request": bad},
            )
            assert resp.status_code == 422
            assert "detail" in resp.json()

        too_long = "a" * 20001
        resp_long = client.post(
            "/api/v1/analysis",
            json={"project_title": "Valid Title", "original_request": too_long},
        )
        assert resp_long.status_code == 422

        # Mandatory project_title validation (missing, empty, whitespace-only, too short, too long)
        missing_title = client.post("/api/v1/analysis", json={"original_request": SAMPLE_REQUEST})
        assert missing_title.status_code == 422
        for bad_title in ("", "   ", "A", "T" * 201):
            bad_t_resp = client.post(
                "/api/v1/analysis",
                json={"project_title": bad_title, "original_request": SAMPLE_REQUEST},
            )
            assert bad_t_resp.status_code == 422
            assert "detail" in bad_t_resp.json()


def test_missing_api_key_returns_503_no_fake_results() -> None:
    settings = Settings(
        app_env="test",
        ai_provider="openai",
        gemini_api_key=None,
        gemini_model="",
        openai_api_key=None,
        openai_model="gpt-4o-mini",
        ai_api_key=None,
    )
    app = make_app(settings=settings)
    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/analysis",
            json={"project_title": "  Modern Website  ", "original_request": SAMPLE_REQUEST},
        )
        assert resp.status_code == 503
        assert "OPENAI_API_KEY" in resp.json()["detail"]
        assert "confirmed_requirements" not in resp.json()


def test_missing_openai_model_returns_503() -> None:
    settings = Settings(
        app_env="test",
        ai_provider="openai",
        openai_api_key="sk-test-valid-looking-key",
        openai_model="",
        ai_api_key=None,
    )
    provider = get_ai_provider(settings)
    assert provider.is_configured is False


def test_valid_analysis_success_response_contract() -> None:
    fake = FakeProvider([make_valid_draft()])
    app = make_app(provider=fake)
    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/analysis",
            json={"project_title": "  Modern Website  ", "original_request": SAMPLE_REQUEST},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["project_title"] == "Modern Website"
        assert body["original_request"] == SAMPLE_REQUEST
        assert body["metadata"]["provider"] == "mock-openai"
        assert body["metadata"]["excerpt_validation_passed"] is True
        assert body["metadata"]["regeneration_attempted"] is False
        assert body["confirmed_requirements"][0]["source_excerpt"] == "with login"
        assert body["unclear_requirements"][0]["source_excerpt"] == "quickly"
        assert body["missing_requirements"][0]["source_excerpt"] is None
        assert body["missing_requirements"][0]["status_label"] == "To Be Confirmed"
        assert body["project_brief"]["deadline"] == "To Be Confirmed"
        assert body["project_brief"]["target_audience"] == "To Be Confirmed"
        assert body["deliverables"][0]["origin"] == "ai"
        assert body["clarification_questions"][0]["origin"] == "ai"
        assert len(fake.calls) == 1


def test_exact_source_excerpt_validator_is_strict() -> None:
    assert is_exact_substring("with login", SAMPLE_REQUEST) is True
    assert is_exact_substring("With login", SAMPLE_REQUEST) is False  # wrong casing
    assert is_exact_substring("user login", SAMPLE_REQUEST) is False  # paraphrased
    assert is_exact_substring("   ", SAMPLE_REQUEST) is False

    bad_draft = make_valid_draft(
        confirmed_excerpt="user authentication system",  # assumed/paraphrased!
        unclear_excerpt="ASAP",  # invented quote!
        missing_excerpt="quickly",  # fabricated excerpt on MISSING item!
    )
    report = validate_analysis_excerpts(bad_draft, SAMPLE_REQUEST)
    assert report.is_valid is False
    assert len(report.issues) == 3
    buckets = {issue.bucket for issue in report.issues}
    assert buckets == {"confirmed_requirements", "unclear_requirements", "missing_requirements"}


def test_invalid_excerpt_triggers_one_controlled_retry_and_recovers() -> None:
    bad = make_valid_draft(confirmed_excerpt="user login system")  # paraphrased
    good = make_valid_draft(confirmed_excerpt="with login")
    fake = FakeProvider([bad, good])
    app = make_app(provider=fake)
    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/analysis",
            json={"project_title": "Modern Website", "original_request": SAMPLE_REQUEST},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["metadata"]["regeneration_attempted"] is True
        assert body["metadata"]["excerpt_validation_passed"] is True
        assert len(fake.calls) == 2
        assert fake.calls[0] is None
        assert "CORRECTION" not in (fake.calls[1] or "") and "source_excerpt" in (fake.calls[1] or "")


def test_invalid_excerpt_persisting_after_retry_returns_502() -> None:
    bad1 = make_valid_draft(confirmed_excerpt="invented feature")
    bad2 = make_valid_draft(confirmed_excerpt="still invented")
    fake = FakeProvider([bad1, bad2])
    app = make_app(provider=fake)
    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/analysis",
            json={"project_title": "Modern Website", "original_request": SAMPLE_REQUEST},
        )
        assert resp.status_code == 502
        assert "excerpt validation" in resp.json()["detail"].lower()
        assert len(fake.calls) == 2


def test_missing_requirement_with_fabricated_excerpt_fails_after_retry() -> None:
    bad = make_valid_draft(missing_excerpt="quickly")
    fake = FakeProvider([bad, bad])
    app = make_app(provider=fake)
    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/analysis",
            json={"project_title": "Modern Website", "original_request": SAMPLE_REQUEST},
        )
        assert resp.status_code == 502


def test_provider_timeout_rate_limit_auth_and_invalid_responses() -> None:
    cases = [
        (AIProviderTimeoutError("The AI analysis request timed out. Please try again."), 504),
        (AIProviderRateLimitError("Rate limit exceeded."), 429),
        (AIProviderAuthError("AI provider authentication failed."), 502),
        (AIProviderInvalidResponseError("Invalid structured response."), 502),
        (AIProviderUnavailableError("Provider unavailable."), 503),
    ]
    for exc, expected_status in cases:
        app = make_app(provider=FakeProvider([exc]))
        with TestClient(app) as client:
            resp = client.post(
                "/api/v1/analysis",
                json={"project_title": "Modern Website", "original_request": SAMPLE_REQUEST},
            )
            assert resp.status_code == expected_status
            assert "sk-" not in resp.text
            assert "Traceback" not in resp.text


@pytest.mark.anyio
async def test_openai_provider_adapter_success_and_error_mapping() -> None:
    req = httpx2.Request("POST", "https://api.openai.com/v1/chat/completions")
    payload = ProjectRequestInput(project_title="Modern Website", original_request=SAMPLE_REQUEST)
    valid_draft = make_valid_draft()

    class FakeCompletions:
        def __init__(self, handler):
            self._handler = handler

        async def parse(self, **kwargs):
            return self._handler(kwargs)

    def make_client(handler):
        return SimpleNamespace(chat=SimpleNamespace(completions=FakeCompletions(handler)))

    # 1. Success path
    provider = OpenAIAnalysisProvider(
        api_key="sk-secret-do-not-leak",
        model="gpt-4o-mini",
        client=make_client(
            lambda _kw: SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(refusal=None, parsed=valid_draft))]
            )
        ),
    )
    out = await provider.analyze_request(payload)
    assert out.project_title == valid_draft.project_title

    # 2. Refusal path
    refusal_provider = OpenAIAnalysisProvider(
        api_key="sk-secret-do-not-leak",
        model="gpt-4o-mini",
        client=make_client(
            lambda _kw: SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(refusal="Cannot comply", parsed=None))]
            )
        ),
    )
    with pytest.raises(AIProviderInvalidResponseError):
        await refusal_provider.analyze_request(payload)

    # 3. Timeout mapping
    def raise_timeout(_kw):
        raise openai.APITimeoutError(request=req)

    timeout_provider = OpenAIAnalysisProvider(
        api_key="sk-secret-do-not-leak",
        model="gpt-4o-mini",
        client=make_client(raise_timeout),
    )
    with pytest.raises(AIProviderTimeoutError):
        await timeout_provider.analyze_request(payload)

    # 4. Authentication error mapping (never leaks API key)
    def raise_auth(_kw):
        resp = httpx2.Response(401, request=req, json={"error": {"message": "bad key sk-secret-do-not-leak"}})
        raise openai.AuthenticationError(message="bad key sk-secret-do-not-leak", response=resp, body=None)

    auth_provider = OpenAIAnalysisProvider(
        api_key="sk-secret-do-not-leak",
        model="gpt-4o-mini",
        client=make_client(raise_auth),
    )
    with pytest.raises(AIProviderAuthError) as exc_info:
        await auth_provider.analyze_request(payload)
    assert "sk-secret-do-not-leak" not in str(exc_info.value)

    # 5. Rate limit mapping
    def raise_rate_limit(_kw):
        resp = httpx2.Response(429, request=req, json={"error": {"message": "rate limited"}})
        raise openai.RateLimitError(message="rate limited", response=resp, body=None)

    rate_provider = OpenAIAnalysisProvider(
        api_key="sk-secret-do-not-leak",
        model="gpt-4o-mini",
        client=make_client(raise_rate_limit),
    )
    with pytest.raises(AIProviderRateLimitError):
        await rate_provider.analyze_request(payload)
