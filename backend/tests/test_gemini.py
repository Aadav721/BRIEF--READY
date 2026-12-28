"""Tests for Google Gemini provider integration, factory routing, and excerpt validation."""

from __future__ import annotations

import asyncio
import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from google.genai import errors as genai_errors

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
)
from app.services.ai.factory import get_ai_provider
from app.services.ai.gemini_provider import GeminiAnalysisProvider, _strip_additional_properties
from app.services.ai.openai_provider import OpenAIAnalysisProvider

SAMPLE_REQUEST = "Build a modern website quickly with login and payment features."
FAKE_SECRET = "AIzaSyFakeTestKeyDoNotUseInLogs123456"


def make_draft(
    *,
    confirmed_excerpt: str = "with login",
    unclear_excerpt: str = "quickly",
    missing_excerpt: str | None = None,
) -> AIAnalysisDraft:
    return AIAnalysisDraft(
        project_title="Website with Login and Payments",
        project_summary="Client requested a modern website with login and payment features; timeline and scope need clarification.",
        confirmed_requirements=[
            ConfirmedRequirementDraft(
                requirement="User login capability",
                source_excerpt=confirmed_excerpt,
                importance=ImportanceLevel.HIGH,
            ),
            ConfirmedRequirementDraft(
                requirement="Payment capability",
                source_excerpt="payment features",
                importance=ImportanceLevel.HIGH,
            ),
        ],
        unclear_requirements=[
            UnclearRequirementDraft(
                requirement="Delivery pace",
                source_excerpt=unclear_excerpt,
                issue="No target date or launch schedule was provided.",
                importance=ImportanceLevel.HIGH,
            )
        ],
        missing_requirements=[
            MissingRequirementDraft(
                requirement="Project deadline",
                source_excerpt=missing_excerpt,
                reason="Needed to plan schedule and deliverables.",
                importance=ImportanceLevel.HIGH,
            )
        ],
        deliverables=[
            DeliverableDraft(
                title="Login flow",
                description="Authentication flow after auth method is confirmed.",
                status="pending",
            )
        ],
        clarification_questions=[
            ClarificationQuestionDraft(
                question="What is the expected delivery deadline?",
                priority=ClarificationPriority.HIGH,
                related_requirement="Project deadline",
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


class FakeAioClient:
    def __init__(self, handler) -> None:
        self.models = SimpleNamespace(generate_content=handler)


def make_api_error(code: int, message: str = "upstream error") -> genai_errors.APIError:
    return genai_errors.APIError(
        code,
        {"error": {"code": code, "message": message}},
    )


def make_app(settings: Settings | None = None, provider=None):
    active = settings or Settings(
        app_env="test",
        ai_provider="gemini",
        gemini_api_key=None,
        gemini_model="gemini-3.1-flash-lite",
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


def test_factory_initializes_gemini_and_prefers_gemini_as_primary() -> None:
    gemini_settings = Settings(
        app_env="test",
        ai_provider="gemini",
        gemini_api_key=FAKE_SECRET,
        gemini_model="gemini-3.1-flash-lite",
        openai_api_key="sk-other-key",
        openai_model="gpt-4o-mini",
    )
    provider = get_ai_provider(gemini_settings)
    assert isinstance(provider, GeminiAnalysisProvider)
    assert provider.provider_name == "gemini"
    assert provider.model_name == "gemini-3.1-flash-lite"
    assert provider.is_configured is True

    # Auto-resolution picks Gemini ahead of OpenAI when AI_PROVIDER is unset.
    auto_settings = Settings(
        app_env="test",
        ai_provider="unconfigured",
        gemini_api_key=FAKE_SECRET,
        gemini_model="gemini-3.8-flash",
        openai_api_key="sk-other-key",
        openai_model="gpt-4o-mini",
    )
    assert isinstance(get_ai_provider(auto_settings), GeminiAnalysisProvider)

    # OpenAI remains selectable via AI_PROVIDER=openai.
    openai_settings = Settings(
        app_env="test",
        ai_provider="openai",
        gemini_api_key=FAKE_SECRET,
        gemini_model="gemini-3.1-flash-lite",
        openai_api_key="sk-other-key",
        openai_model="gpt-4o-mini",
    )
    assert isinstance(get_ai_provider(openai_settings), OpenAIAnalysisProvider)


def test_missing_gemini_api_key_returns_503_and_does_not_use_openai_key() -> None:
    settings = Settings(
        app_env="test",
        ai_provider="gemini",
        gemini_api_key=None,
        gemini_model="gemini-3.1-flash-lite",
        openai_api_key="sk-do-not-borrow",
        openai_model="gpt-4o-mini",
        ai_api_key=None,
    )
    app = make_app(settings=settings)
    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/analysis",
            json={"project_title": "Website Project", "original_request": SAMPLE_REQUEST},
        )
        assert resp.status_code == 503
        assert "GEMINI_API_KEY" in resp.json()["detail"]
        assert "confirmed_requirements" not in resp.json()


def test_missing_gemini_model_returns_503() -> None:
    settings = Settings(
        app_env="test",
        ai_provider="gemini",
        gemini_api_key=FAKE_SECRET,
        gemini_model="",
        ai_api_key=None,
    )
    app = make_app(settings=settings)
    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/analysis",
            json={"project_title": "Website Project", "original_request": SAMPLE_REQUEST},
        )
        assert resp.status_code == 503
        assert "GEMINI_MODEL" in resp.json()["detail"]


def test_successful_mocked_gemini_response_through_api() -> None:
    draft = make_draft()

    async def handler(**kwargs):
        assert kwargs["model"] == "gemini-3.1-flash-lite"
        assert kwargs["config"].response_mime_type == "application/json"
        return SimpleNamespace(
            parsed=None,
            text=draft.model_dump_json(),
            candidates=[SimpleNamespace(finish_reason="STOP")],
            prompt_feedback=None,
        )

    provider = GeminiAnalysisProvider(
        api_key=FAKE_SECRET,
        model="gemini-3.1-flash-lite",
        client=FakeAioClient(handler),
    )
    app = make_app(provider=provider)
    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/analysis",
            json={"project_title": "Website Project", "original_request": SAMPLE_REQUEST},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["metadata"]["provider"] == "gemini"
        assert body["metadata"]["model"] == "gemini-3.1-flash-lite"
        assert body["metadata"]["excerpt_validation_passed"] is True
        assert body["confirmed_requirements"][0]["source_excerpt"] == "with login"
        assert body["unclear_requirements"][0]["source_excerpt"] == "quickly"
        assert body["missing_requirements"][0]["source_excerpt"] is None
        assert body["missing_requirements"][0]["status_label"] == "To Be Confirmed"


def test_gemini_exact_excerpt_retry_and_rejection_on_invalid_quote() -> None:
    bad = make_draft(confirmed_excerpt="user authentication system")
    good = make_draft(confirmed_excerpt="with login")
    responses = [bad.model_dump_json(), good.model_dump_json()]
    call_count = 0

    async def recovering_handler(**_kwargs):
        nonlocal call_count
        raw = responses[call_count]
        call_count += 1
        return SimpleNamespace(parsed=None, text=raw, candidates=[], prompt_feedback=None)

    provider = GeminiAnalysisProvider(
        api_key=FAKE_SECRET,
        model="gemini-3.1-flash-lite",
        client=FakeAioClient(recovering_handler),
    )
    with TestClient(make_app(provider=provider)) as client:
        resp = client.post(
            "/api/v1/analysis",
            json={"project_title": "Website Project", "original_request": SAMPLE_REQUEST},
        )
        assert resp.status_code == 200
        assert resp.json()["metadata"]["regeneration_attempted"] is True
        assert call_count == 2

    # Persistent fabricated excerpt on MISSING fails with 502.
    bad_missing = make_draft(missing_excerpt="quickly").model_dump_json()

    async def always_bad_handler(**_kwargs):
        return SimpleNamespace(parsed=None, text=bad_missing, candidates=[], prompt_feedback=None)

    bad_provider = GeminiAnalysisProvider(
        api_key=FAKE_SECRET,
        model="gemini-3.1-flash-lite",
        client=FakeAioClient(always_bad_handler),
    )
    with TestClient(make_app(provider=bad_provider)) as client:
        resp = client.post(
            "/api/v1/analysis",
            json={"project_title": "Website Project", "original_request": SAMPLE_REQUEST},
        )
        assert resp.status_code == 502
        assert "excerpt validation" in resp.json()["detail"].lower()


@pytest.mark.anyio
async def test_gemini_invalid_json_empty_and_blocked_responses() -> None:
    payload = ProjectRequestInput(project_title="Website Project", original_request=SAMPLE_REQUEST)

    bad_cases = [
        SimpleNamespace(parsed=None, text="{not valid json", candidates=[], prompt_feedback=None),
        SimpleNamespace(parsed=None, text="", candidates=[], prompt_feedback=None),
        SimpleNamespace(
            parsed=None,
            text=json.dumps({"wrong": "schema"}),
            candidates=[],
            prompt_feedback=None,
        ),
        SimpleNamespace(
            parsed=None,
            text="{}",
            candidates=[SimpleNamespace(finish_reason="MAX_TOKENS")],
            prompt_feedback=None,
        ),
        SimpleNamespace(
            parsed=None,
            text="",
            candidates=[],
            prompt_feedback=SimpleNamespace(block_reason="SAFETY"),
        ),
    ]

    for fake_resp in bad_cases:
        async def handler(**_kwargs):
            return fake_resp

        provider = GeminiAnalysisProvider(
            api_key=FAKE_SECRET,
            model="gemini-3.1-flash-lite",
            client=FakeAioClient(handler),
        )
        with pytest.raises(AIProviderInvalidResponseError):
            await provider.analyze_request(payload)


@pytest.mark.anyio
async def test_gemini_error_mapping_and_secret_safety() -> None:
    payload = ProjectRequestInput(project_title="Website Project", original_request=SAMPLE_REQUEST)

    async def raise_timeout(**_kwargs):
        raise asyncio.TimeoutError("timed out")

    with pytest.raises(AIProviderTimeoutError):
        await GeminiAnalysisProvider(
            api_key=FAKE_SECRET, model="gemini-3.1-flash-lite", client=FakeAioClient(raise_timeout)
        ).analyze_request(payload)

    async def raise_rate_limit(**_kwargs):
        raise make_api_error(429, "Quota exceeded")

    with pytest.raises(AIProviderRateLimitError):
        await GeminiAnalysisProvider(
            api_key=FAKE_SECRET, model="gemini-3.1-flash-lite", client=FakeAioClient(raise_rate_limit)
        ).analyze_request(payload)

    async def raise_auth(**_kwargs):
        raise make_api_error(403, f"Invalid key {FAKE_SECRET}")

    with pytest.raises(AIProviderAuthError) as auth_exc:
        await GeminiAnalysisProvider(
            api_key=FAKE_SECRET, model="gemini-3.1-flash-lite", client=FakeAioClient(raise_auth)
        ).analyze_request(payload)
    assert FAKE_SECRET not in str(auth_exc.value)

    async def raise_unavailable(**_kwargs):
        raise make_api_error(503, "Service unavailable")

    with pytest.raises(AIProviderUnavailableError):
        await GeminiAnalysisProvider(
            api_key=FAKE_SECRET, model="gemini-3.1-flash-lite", client=FakeAioClient(raise_unavailable)
        ).analyze_request(payload)

    async def raise_not_found(**_kwargs):
        raise make_api_error(404, "Model not found")

    with pytest.raises(AIProviderInvalidResponseError) as nf_exc:
        await GeminiAnalysisProvider(
            api_key=FAKE_SECRET, model="gemini-bad-model", client=FakeAioClient(raise_not_found)
        ).analyze_request(payload)
    assert "GEMINI_MODEL" in str(nf_exc.value)


def test_strip_additional_properties_removes_nested_keys() -> None:
    sample = {
        "type": "OBJECT",
        "additional_properties": False,
        "properties": {
            "items": {
                "type": "ARRAY",
                "items": {"type": "OBJECT", "additionalProperties": False},
            }
        },
    }
    cleaned = _strip_additional_properties(sample)
    assert "additional_properties" not in cleaned
    assert "additionalProperties" not in cleaned["properties"]["items"]["items"]
