"""Comprehensive tests covering all 12 BriefReady AI Co-Pilot scenarios & security controls."""

from __future__ import annotations

import json
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.rate_limit import SlidingWindowRateLimiter
from app.main import create_app
from app.schemas.copilot import (
    CoPilotAssistDraft,
    CoPilotDeliverableDraft,
    CoPilotExplainDraft,
    CoPilotGapsDraft,
    CoPilotPlanAndRecsDraft,
    CoPilotRevisionDraft,
    CoPilotSummary,
    CoPilotUnderstandDraft,
    _DraftConflict,
    _DraftPhase,
    _DraftQuestion,
    _DraftRecommendation,
    _DraftRequirement,
    _DraftTask,
)
from app.services.ai.base import AIProviderTimeoutError
from app.services.ai.copilot_service import detect_unsupported_external_action


def _settings() -> Settings:
    return Settings(
        app_env="test",
        supabase_url="https://example.supabase.co",
        supabase_publishable_key="test-publishable-key-not-real",
        gemini_api_key="test-gemini-key-not-real",
        gemini_model="gemini-3.1-flash-lite",
    )


def _sample_understand(title: str = "Student Part-Time Job Board", excerpt: str = "students find part-time jobs") -> CoPilotUnderstandDraft:
    return CoPilotUnderstandDraft(
        project_title=title,
        project_category="Web / Mobile Marketplace",
        purpose="Help students locate safe part-time work.",
        main_objective="Connect students with verified local employers.",
        problem_being_solved="Students struggle to discover flexible legitimate part-time roles.",
        intended_users=["Students", "Local Employers"],
        expected_outcome="Students apply to filtered part-time jobs quickly.",
        key_functionality=["Job listings", "Search"],
        constraints=[],
        confirmed_requirements=[
            _DraftRequirement(text="Help students find part-time jobs", importance="HIGH", source_excerpt=excerpt, issue=""),
            _DraftRequirement(text="Hallucinated quote check", importance="LOW", source_excerpt="this quote does not exist anywhere", issue=""),
        ],
    )


def _sample_gaps(*, sufficient: bool = False, conflict: bool = False) -> CoPilotGapsDraft:
    return CoPilotGapsDraft(
        inferred_intentions=[_DraftRequirement(text="Students likely want location filtering", importance="MEDIUM", source_excerpt="", issue="Not explicitly stated")],
        unclear_requirements=[_DraftRequirement(text="Platform type unspecified", importance="HIGH", source_excerpt="application", issue="Web vs mobile not specified")],
        missing_requirements=[_DraftRequirement(text="Authentication method", importance="HIGH", source_excerpt="should be stripped", issue="Missing login details")],
        conflicts=(
            [_DraftConflict(topic="Platform", statement_a="web only", statement_b="native iOS only", explanation="Contradictory platform constraints", resolution_question="Should this be web or iOS?")]
            if conflict
            else []
        ),
        clarifications=(
            []
            if sufficient
            else [
                _DraftQuestion(
                    question="Which platform do you prefer?",
                    why_it_matters="Shapes architecture and tech stack.",
                    priority="HIGH",
                    optional=False,
                    suggested_answers=["Web application", "Android", "iOS", "Cross-platform"],
                    related_area="platform",
                ),
                _DraftQuestion(
                    question="Should employers pay to post listings?",
                    why_it_matters="Affects billing requirements.",
                    priority="LOW",
                    optional=True,
                    suggested_answers=["Free for now", "Paid listings"],
                    related_area="monetization",
                ),
            ]
        ),
        sufficient_information=sufficient,
    )


def _sample_plan_and_recs() -> CoPilotPlanAndRecsDraft:
    return CoPilotPlanAndRecsDraft(
        recommendations=[
            _DraftRecommendation(title="User Authentication", reason="Protects accounts", expected_benefit="Secure access", priority="HIGH", implementation_approach="Supabase Auth"),
            _DraftRecommendation(title="Employer Verification", reason="Reduces spam", expected_benefit="Trustworthy listings", priority="MEDIUM", implementation_approach="Manual review queue"),
        ],
        overview="Student part-time job discovery platform.",
        problem_statement="Fragmented student job discovery.",
        main_objectives=["Enable fast job search"],
        target_users=["Students"],
        core_features=["Job discovery"],
        technical_architecture="Next.js frontend + FastAPI backend + PostgreSQL",
        recommended_technologies=["Next.js", "FastAPI", "PostgreSQL"],
        phases=[
            _DraftPhase(
                phase_number=1,
                title="Core Discovery",
                goal="Deliver searchable listings",
                deliverables=["Listings UI", "Search API"],
                tasks=[_DraftTask(title="Build listings API", description="CRUD + search", dependencies=[], priority="HIGH", acceptance_criteria=["Returns matching jobs"])],
            )
        ],
        dependencies=["Hosting setup"],
        potential_challenges=["Listing moderation"],
        security_considerations=["Role-based access"],
        testing_requirements=["API integration tests"],
        expected_deliverables=["Technical spec", "Database schema"],
        completion_criteria=["Students can search listings"],
    )


def _parse_sse(body: str) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    for block in body.replace("\r\n", "\n").split("\n\n"):
        ev, data = "", ""
        for line in block.splitlines():
            if line.startswith("event:"):
                ev = line.split(":", 1)[1].strip()
            elif line.startswith("data:"):
                data = line.split(":", 1)[1].strip()
        if ev and data:
            events.append((ev, json.loads(data)))
    return events


def test_sse_stream_vague_idea_emits_7_real_stages_and_verifies_excerpts() -> None:
    app = create_app(_settings())
    tc = TestClient(app)

    async def fake_gemini(_settings, *, schema_cls, **_kwargs):
        if schema_cls is CoPilotUnderstandDraft:
            return _sample_understand(), "gemini-3.1-flash-lite"
        if schema_cls is CoPilotGapsDraft:
            return _sample_gaps(sufficient=False), "gemini-3.1-flash-lite"
        return _sample_plan_and_recs(), "gemini-3.1-flash-lite"

    with patch("app.services.ai.copilot_service._run_structured_gemini", side_effect=fake_gemini):
        resp = tc.post(
            "/api/v1/copilot/analyze/stream",
            json={"raw_input": "I have an idea to build an application that helps students find part-time jobs."},
        )
    assert resp.status_code == 200
    events = _parse_sse(resp.text)
    completed_stages = [d["stage_id"] for e, d in events if e == "stage" and d["status"] == "completed"]
    assert completed_stages == [
        "understanding",
        "objectives",
        "requirements",
        "missing_detection",
        "recommendations",
        "project_plan",
        "execution_prep",
    ]
    complete_data = [d for e, d in events if e == "complete"][0]["session_state"]
    assert complete_data["status"] == "AWAITING_CLARIFICATION"
    # Verbatim check keeps valid quote and strips hallucinated quote!
    assert complete_data["confirmed_requirements"][0]["source_excerpt"] == "students find part-time jobs"
    assert complete_data["confirmed_requirements"][1]["source_excerpt"] == ""
    # Missing items never contain excerpts.
    assert complete_data["missing_requirements"][0]["source_excerpt"] == ""
    # Optional recommendations stay separate from core confirmed features.
    assert complete_data["plan"]["accepted_recommendations"] == []
    assert "Employer Verification" not in complete_data["plan"]["core_features"]


def test_sufficient_information_skips_forced_clarification_and_conflicts_require_attention() -> None:
    app = create_app(_settings())
    tc = TestClient(app)

    async def fake_sufficient(_s, *, schema_cls, **_kw):
        if schema_cls is CoPilotUnderstandDraft:
            return _sample_understand(excerpt="detailed spec"), "gemini-3.1-flash-lite"
        if schema_cls is CoPilotGapsDraft:
            return _sample_gaps(sufficient=True), "gemini-3.1-flash-lite"
        return _sample_plan_and_recs(), "gemini-3.1-flash-lite"

    with patch("app.services.ai.copilot_service._run_structured_gemini", side_effect=fake_sufficient):
        r1 = tc.post("/api/v1/copilot/analyze", json={"raw_input": "Build a detailed spec covering web, auth, API, database, testing, and security."})
    assert r1.status_code == 200
    assert r1.json()["status"] == "AWAITING_APPROVAL"
    assert r1.json()["sufficient_information"] is True

    async def fake_conflict(_s, *, schema_cls, **_kw):
        if schema_cls is CoPilotUnderstandDraft:
            return _sample_understand(excerpt="web only"), "gemini-3.1-flash-lite"
        if schema_cls is CoPilotGapsDraft:
            return _sample_gaps(sufficient=False, conflict=True), "gemini-3.1-flash-lite"
        return _sample_plan_and_recs(), "gemini-3.1-flash-lite"

    with patch("app.services.ai.copilot_service._run_structured_gemini", side_effect=fake_conflict):
        r2 = tc.post("/api/v1/copilot/analyze", json={"raw_input": "Make it web only and also native iOS only for launch."})
    assert r2.status_code == 200
    assert r2.json()["status"] == "REQUIRES_ATTENTION"
    assert len(r2.json()["conflicts"]) == 1


def test_stream_failure_emits_honest_error_never_fake_completion() -> None:
    app = create_app(_settings())
    tc = TestClient(app)

    async def fake_fail(_s, *, schema_cls, **_kw):
        if schema_cls is CoPilotUnderstandDraft:
            return _sample_understand(), "gemini-3.1-flash-lite"
        raise AIProviderTimeoutError("Timed out")

    with patch("app.services.ai.copilot_service._run_structured_gemini", side_effect=fake_fail):
        resp = tc.post("/api/v1/copilot/analyze/stream", json={"raw_input": "I want a simple web tool for students find part-time jobs."})
    events = _parse_sse(resp.text)
    assert not any(e == "complete" for e, _ in events)
    err_ev = [d for e, d in events if e == "error"][0]
    assert err_ev["stage_id"] == "requirements"
    assert err_ev["status_code"] == 504
    assert "understanding" in err_ev["completed_stages"]
    assert "project_plan" not in err_ev["completed_stages"]


def test_conversation_revision_skip_reject_and_explain_and_sessions() -> None:
    app = create_app(_settings())
    tc = TestClient(app)

    async def fake_init(_s, *, schema_cls, **_kw):
        if schema_cls is CoPilotUnderstandDraft:
            return _sample_understand(), "gemini-3.1-flash-lite"
        if schema_cls is CoPilotGapsDraft:
            return _sample_gaps(sufficient=False), "gemini-3.1-flash-lite"
        return _sample_plan_and_recs(), "gemini-3.1-flash-lite"

    with patch("app.services.ai.copilot_service._run_structured_gemini", side_effect=fake_init):
        s_a = tc.post("/api/v1/copilot/analyze", json={"raw_input": "Help students find part-time jobs."}).json()
        s_b = tc.post("/api/v1/copilot/analyze", json={"raw_input": "Another independent session for students find part-time jobs."}).json()
    assert s_a["session_id"] != s_b["session_id"]

    # Skip question (deterministic, no AI needed)
    q_opt = s_a["clarifications"][1]["id"]
    r_skip = tc.post("/api/v1/copilot/converse", json={"session_state": s_a, "action_type": "skip_question", "question_id": q_opt})
    assert r_skip.status_code == 200
    s_a = r_skip.json()["session_state"]
    assert s_a["clarifications"][1]["status"] == "SKIPPED"

    # Reject recommendation (deterministic, keeps out of accepted list)
    rec_reject = s_a["recommendations"][1]["id"]
    r_rej = tc.post(
        "/api/v1/copilot/converse",
        json={"session_state": s_a, "action_type": "recommendation_decision", "recommendation_id": rec_reject, "recommendation_decision": "REJECT"},
    )
    assert r_rej.status_code == 200
    s_a = r_rej.json()["session_state"]
    assert s_a["recommendations"][1]["status"] == "REJECTED"
    assert s_a["plan"]["accepted_recommendations"] == []

    # Revise platform midway -> increments plan version and change_log
    rev_draft = CoPilotRevisionDraft(
        assistant_reply="Switched architecture to Flutter cross-platform mobile.",
        action_summary="Switched platform to mobile",
        changes_made=["Updated platform from Web to cross-platform mobile (Flutter)."],
        summary=CoPilotSummary(**s_a["summary"]),
        confirmed_requirements=[],
        inferred_intentions=[],
        unclear_requirements=[],
        missing_requirements=[],
        conflicts=[],
        follow_up_questions=[],
        new_recommendations=[],
        sufficient_information=True,
        overview="Cross-platform mobile job board.",
        problem_statement="Fragmented student job discovery.",
        main_objectives=["Launch mobile app"],
        target_users=["Students"],
        core_features=["Mobile job feed"],
        technical_architecture="Flutter + FastAPI + PostgreSQL",
        recommended_technologies=["Flutter", "FastAPI", "PostgreSQL"],
        phases=[_DraftPhase(phase_number=1, title="Mobile Core", goal="Feed", deliverables=["APK"], tasks=[])],
        dependencies=[],
        potential_challenges=[],
        security_considerations=[],
        testing_requirements=[],
        expected_deliverables=["Flutter mobile app"],
        completion_criteria=["Runs on Android & iOS"],
    )
    with patch("app.services.ai.copilot_service._run_structured_gemini", new=AsyncMock(return_value=(rev_draft, "gemini-3.1-flash-lite"))):
        r_rev = tc.post("/api/v1/copilot/converse", json={"session_state": s_a, "action_type": "chat", "message": "Switch to cross-platform mobile app instead of web."})
    assert r_rev.status_code == 200
    updated = r_rev.json()["session_state"]
    assert updated["plan"]["version"] == 2
    assert "Flutter" in updated["plan"]["recommended_technologies"]
    assert any("cross-platform mobile" in c.lower() for c in updated["plan"]["change_log"])
    # Session B remains completely isolated.
    assert "Next.js" in s_b["plan"]["recommended_technologies"]

    # Explain recommendation
    exp_draft = CoPilotExplainDraft(explanation="Protects student and employer accounts.", when_essential="Whenever personal data exists.", tradeoffs=["Adds onboarding step."])
    with patch("app.services.ai.copilot_service._run_structured_gemini", new=AsyncMock(return_value=(exp_draft, "gemini-3.1-flash-lite"))):
        r_exp = tc.post("/api/v1/copilot/explain", json={"session_state": updated, "recommendation_id": updated["recommendations"][0]["id"]})
    assert r_exp.status_code == 200
    assert "Protects" in r_exp.json()["explanation"]


def test_clarification_batch_all_skipped_and_answered_reconciliation() -> None:
    app = create_app(_settings())
    tc = TestClient(app)

    async def fake_init(_s, *, schema_cls, **_kw):
        if schema_cls is CoPilotUnderstandDraft:
            return _sample_understand(), "gemini-3.1-flash-lite"
        if schema_cls is CoPilotGapsDraft:
            return _sample_gaps(sufficient=False), "gemini-3.1-flash-lite"
        return _sample_plan_and_recs(), "gemini-3.1-flash-lite"

    with patch("app.services.ai.copilot_service._run_structured_gemini", side_effect=fake_init):
        state = tc.post("/api/v1/copilot/analyze", json={"raw_input": "Build a website for Master Hotel restaurant."}).json()

    q1_id = state["clarifications"][0]["id"]
    q2_id = state["clarifications"][1]["id"]

    # All-skipped batch avoids unnecessary Gemini call and marks questions SKIPPED.
    r_skip_all = tc.post(
        "/api/v1/copilot/converse",
        json={
            "session_state": state,
            "action_type": "clarification_batch",
            "clarification_answers": [
                {"question_id": q1_id, "status": "SKIPPED"},
                {"question_id": q2_id, "status": "SKIPPED"},
            ],
        },
    )
    assert r_skip_all.status_code == 200
    assert all(q["status"] == "SKIPPED" for q in r_skip_all.json()["session_state"]["clarifications"])

    # Answered batch reconciles all responses in a single Gemini call.
    rev_draft = CoPilotRevisionDraft(
        assistant_reply="Incorporated platform and pricing preferences.",
        action_summary="Applied batched clarification answers",
        changes_made=["Updated platform to Web application.", "Set listings to Free for now."],
        summary=CoPilotSummary(**state["summary"]),
        confirmed_requirements=[],
        inferred_intentions=[],
        unclear_requirements=[],
        missing_requirements=[],
        conflicts=[],
        follow_up_questions=[],
        new_recommendations=[],
        sufficient_information=True,
        overview="Master Hotel web app.",
        problem_statement="Online presence needed.",
        main_objectives=["Show menu and bookings"],
        target_users=["Guests"],
        core_features=["Menu showcase", "WhatsApp booking"],
        technical_architecture="Next.js web app",
        recommended_technologies=["Next.js"],
        phases=[_DraftPhase(phase_number=1, title="Launch", goal="Ship", deliverables=["Site"], tasks=[])],
        dependencies=[],
        potential_challenges=[],
        security_considerations=[],
        testing_requirements=[],
        expected_deliverables=["Restaurant website"],
        completion_criteria=["Live menu and contact buttons"],
    )
    with patch("app.services.ai.copilot_service._run_structured_gemini", new=AsyncMock(return_value=(rev_draft, "gemini-3.1-flash-lite"))) as mock_gem:
        r_batch = tc.post(
            "/api/v1/copilot/converse",
            json={
                "session_state": state,
                "action_type": "clarification_batch",
                "clarification_answers": [
                    {"question_id": q1_id, "answer": "Web application", "status": "ANSWERED"},
                    {"question_id": q2_id, "answer": "Free for now", "status": "ANSWERED"},
                ],
            },
        )
    assert r_batch.status_code == 200
    assert mock_gem.call_count == 1
    next_s = r_batch.json()["session_state"]
    assert next_s["clarifications"][0]["answer"] == "Web application"
    assert next_s["clarifications"][1]["answer"] == "Free for now"
    assert next_s["plan"]["version"] == 2


def test_execution_honesty_unsupported_external_actions_and_deliverable_revision() -> None:
    assert detect_unsupported_external_action("Deploy this directly to AWS production") is not None
    assert detect_unsupported_external_action("Push to GitHub remote repository") is not None
    assert detect_unsupported_external_action("Charge real credit card via live Stripe") is not None
    assert detect_unsupported_external_action("Generate SQL database schema") is None

    app = create_app(_settings())
    tc = TestClient(app)

    async def fake_init(_s, *, schema_cls, **_kw):
        if schema_cls is CoPilotUnderstandDraft:
            return _sample_understand(), "gemini-3.1-flash-lite"
        if schema_cls is CoPilotGapsDraft:
            return _sample_gaps(sufficient=True), "gemini-3.1-flash-lite"
        return _sample_plan_and_recs(), "gemini-3.1-flash-lite"

    with patch("app.services.ai.copilot_service._run_structured_gemini", side_effect=fake_init):
        state = tc.post("/api/v1/copilot/analyze", json={"raw_input": "Build app for students find part-time jobs."}).json()

    # Unsupported external execution request -> honest refusal, never claims executed!
    r_unsup = tc.post("/api/v1/copilot/execute", json={"session_state": state, "request_text": "Deploy to Vercel production server right now"})
    assert r_unsup.status_code == 200
    body_u = r_unsup.json()
    assert body_u["executed"] is False
    assert "cannot deploy directly" in body_u["unsupported_reason"].lower()
    assert body_u["session_state"]["status"] == "REQUIRES_ATTENTION"

    # Supported deliverable generation -> real content & COMPLETED task + revision v2
    d1 = CoPilotDeliverableDraft(title="Database Schema", summary="PostgreSQL DDL", filename="schema.sql", language="sql", content="CREATE TABLE jobs (id uuid PRIMARY KEY);")
    with patch("app.services.ai.copilot_service._run_structured_gemini", new=AsyncMock(return_value=(d1, "gemini-3.1-flash-lite"))):
        r_ok = tc.post("/api/v1/copilot/execute", json={"session_state": state, "deliverable_type": "database_schema"})
    assert r_ok.status_code == 200
    dlv = r_ok.json()["deliverable"]
    assert dlv["filename"] == "schema.sql"
    assert dlv["version"] == 1
    next_state = r_ok.json()["session_state"]
    assert next(t for t in next_state["execution_tasks"] if t["deliverable_type"] == "database_schema")["status"] == "COMPLETED"

    d2 = CoPilotDeliverableDraft(title="Database Schema", summary="Added indexes", filename="schema.sql", language="sql", content="CREATE TABLE jobs (id uuid PRIMARY KEY);\nCREATE INDEX idx_jobs ON jobs(id);")
    with patch("app.services.ai.copilot_service._run_structured_gemini", new=AsyncMock(return_value=(d2, "gemini-3.1-flash-lite"))):
        r_v2 = tc.post("/api/v1/copilot/execute", json={"session_state": next_state, "target_deliverable_id": dlv["id"], "revision_instruction": "Add index"})
    assert r_v2.status_code == 200
    assert r_v2.json()["deliverable"]["version"] == 2
    assert "CREATE INDEX" in r_v2.json()["deliverable"]["content"]


def test_long_input_accepted_over_limit_rejected_and_rate_limiter_enforced() -> None:
    app = create_app(_settings())
    tc = TestClient(app)

    long_ok = "Build a platform for students find part-time jobs. " * 250  # ~12,750 chars
    assert 10000 < len(long_ok) < 25000

    async def fake_init(_s, *, schema_cls, **_kw):
        if schema_cls is CoPilotUnderstandDraft:
            return _sample_understand(), "gemini-3.1-flash-lite"
        if schema_cls is CoPilotGapsDraft:
            return _sample_gaps(sufficient=True), "gemini-3.1-flash-lite"
        return _sample_plan_and_recs(), "gemini-3.1-flash-lite"

    with patch("app.services.ai.copilot_service._run_structured_gemini", side_effect=fake_init):
        assert tc.post("/api/v1/copilot/analyze", json={"raw_input": long_ok}).status_code == 200

    too_long = "x" * 25001
    assert tc.post("/api/v1/copilot/analyze", json={"raw_input": too_long}).status_code == 422

    # Sliding-window limiter isolates IPs and returns Retry-After
    limiter = SlidingWindowRateLimiter()
    assert limiter.check_and_consume("1.1.1.1", per_minute=2, per_hour=10, now=100.0)[0] is True
    assert limiter.check_and_consume("1.1.1.1", per_minute=2, per_hour=10, now=110.0)[0] is True
    allowed, retry_after = limiter.check_and_consume("1.1.1.1", per_minute=2, per_hour=10, now=120.0)
    assert allowed is False and retry_after >= 1
    assert limiter.check_and_consume("2.2.2.2", per_minute=2, per_hour=10, now=120.0)[0] is True


def test_unified_brief_ai_assist_endpoint_and_limitation_honesty() -> None:
    app = create_app(_settings())
    tc = TestClient(app)

    # Blank / whitespace-only queries are rejected strictly.
    assert tc.post("/api/v1/copilot/assist", json={"query": "   "}).status_code == 422

    # Valid multifunctional query returns structured response with follow-ups & brief handoff flag.
    qa_draft = CoPilotAssistDraft(
        answer="Use Active Projects to filter open opportunities and click Accept Project.",
        detected_mode="platform_help",
        suggested_followups=["Draft an intro message to the client", "How do meetings work?"],
        should_offer_brief_analysis=False,
        limitations_note="",
    )
    with patch(
        "app.services.ai.copilot_service._run_structured_gemini",
        new=AsyncMock(return_value=(qa_draft, "gemini-3.1-flash-lite")),
    ):
        r_ok = tc.post(
            "/api/v1/copilot/assist",
            json={
                "query": "How do I accept an open project?",
                "task_hint": "platform_help",
                "role_context": "freelancer",
                "history": [{"role": "user", "message": "Hi BRIEF-AI"}],
            },
        )
    assert r_ok.status_code == 200
    body = r_ok.json()
    assert body["detected_mode"] == "platform_help"
    assert "Active Projects" in body["answer"]
    assert body["suggested_followups"] == ["Draft an intro message to the client", "How do meetings work?"]
    assert body["should_offer_brief_analysis"] is False
    assert body["limitations_note"] == ""
    assert body["model_name"] == "gemini-3.1-flash-lite"

    # External action query always surfaces honest limitation even if model leaves it empty.
    deploy_draft = CoPilotAssistDraft(
        answer="Here is a deployment checklist and Dockerfile you can run yourself.",
        detected_mode="code_debug",
        suggested_followups=["Show render.yaml example"],
        should_offer_brief_analysis=True,
        limitations_note="",
    )
    with patch(
        "app.services.ai.copilot_service._run_structured_gemini",
        new=AsyncMock(return_value=(deploy_draft, "gemini-3.1-flash-lite")),
    ):
        r_lim = tc.post(
            "/api/v1/copilot/assist",
            json={
                "query": "Deploy this web app to AWS production for me right now",
                "role_context": "client",
            },
        )
    assert r_lim.status_code == 200
    lim_body = r_lim.json()
    assert "cannot deploy directly" in lim_body["limitations_note"].lower()
    assert lim_body["should_offer_brief_analysis"] is True
