"""Tests for Client-Freelancer roles, RBAC, isolation, and certificate verification."""

from __future__ import annotations

import io
from datetime import date, timedelta
from unittest.mock import AsyncMock, patch
from uuid import UUID, uuid4

from fastapi.testclient import TestClient
from PIL import Image
from pydantic import ValidationError
import pytest

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import Settings
from app.main import create_app
from app.schemas.platform import ClientProjectInput, FreelancerProfileInput
from app.services.certificates.verifier import (
    MAX_CERTIFICATE_BYTES,
    analyze_certificate_bytes,
    validate_issuer_url,
)


def _make_minimal_pdf(text_lines: list[str], *, producer: str = "BriefReady Test PDF") -> bytes:
    """Create a real, valid, minimal single-page PDF containing readable text."""
    body_ops = ["BT", "/F1 12 Tf", "50 750 Td"]
    for idx, line in enumerate(text_lines):
        escaped = line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        if idx > 0:
            body_ops.append("0 -18 Td")
        body_ops.append(f"({escaped}) Tj")
    body_ops.append("ET")
    stream = "\n".join(body_ops).encode("latin-1")

    objs = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
        f"4 0 obj << /Length {len(stream)} >> stream\n".encode("latin-1") + stream + b"\nendstream endobj\n",
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
        f"6 0 obj << /Producer ({producer}) /CreationDate (D:20250101120000Z) /ModDate (D:20250101120000Z) >> endobj\n".encode("latin-1"),
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objs:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode("latin-1"))
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    out.extend(
        f"trailer << /Size {len(offsets)} /Root 1 0 R /Info 6 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("latin-1")
    )
    return bytes(out)


def _make_png(width: int = 800, height: int = 600) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (width, height), color=(15, 23, 42))
    img.save(buf, format="PNG")
    return buf.getvalue()


def _test_settings() -> Settings:
    return Settings(
        app_env="test",
        supabase_url="https://example.supabase.co",
        supabase_publishable_key="unit-test-publishable-key-not-a-real-secret",
        supabase_service_role_key=None,
    )


def test_magic_bytes_reject_spoofed_file_extension() -> None:
    report = analyze_certificate_bytes(
        file_bytes=b"MZ fake executable renamed as pdf",
        filename="fake_certificate.pdf",
        profile_display_name="Alex Example",
        claimed_title="Python Developer Certificate",
        claimed_issuer="Example Academy",
    )
    assert report.status_decision == "REJECTED"
    assert report.rejection_reason is not None
    assert report.ai_detection_signals.ai_detection_alone_cannot_reject is True


def test_pdf_with_embedded_javascript_is_rejected() -> None:
    malicious_pdf = _make_minimal_pdf(["Sample"]) + b"\n/JavaScript (app.alert(1))\n"
    report = analyze_certificate_bytes(
        file_bytes=malicious_pdf,
        filename="bad.pdf",
        profile_display_name="Alex Example",
        claimed_title="Security Cert",
        claimed_issuer="Example Org",
    )
    assert report.status_decision == "REJECTED"
    assert any(s.code == "pdf_active_content" for s in report.tamper_signals)


def test_ai_signals_and_editor_metadata_never_reject_alone() -> None:
    pdf_bytes = _make_minimal_pdf(
        [
            "Sample Certificate",
            "This is to certify that",
            "Alex Example",
            "Full Stack Web Developer Certificate",
            "Issued by Coursera",
            "Certificate ID: CERT-2026-0001",
            "2026-01-10",
        ],
        producer="Canva PDF Generator",
    )
    report = analyze_certificate_bytes(
        file_bytes=pdf_bytes,
        filename="canva_sample.pdf",
        profile_display_name="Alex Example",
        claimed_title="Full Stack Web Developer Certificate",
        claimed_issuer="Coursera",
        claimed_credential_id="CERT-2026-0001",
        claimed_verification_url="https://www.coursera.org/verify/CERT-2026-0001",
    )
    # AI/editor heuristics MUST NOT produce REJECTED, and no live API means never falsely VERIFIED.
    assert report.status_decision == "PENDING"
    assert report.ai_detection_signals.assessment == "SUSPICIOUS_REQUIRES_REVIEW"
    assert report.ai_detection_signals.ai_detection_alone_cannot_reject is True
    assert report.issuer_verification.status == "DOMAIN_RECOGNIZED_UNVERIFIED"


def test_valid_pdf_with_matching_fields_stays_pending_without_issuer_api() -> None:
    pdf_bytes = _make_minimal_pdf(
        [
            "This is to certify that",
            "Jordan Synth",
            "AWS Certified Developer Associate",
            "Issued by Amazon Web Services",
            "Certificate ID: AWS-SYNTH-9988",
            "2025-11-20",
        ]
    )
    report = analyze_certificate_bytes(
        file_bytes=pdf_bytes,
        filename="aws.pdf",
        profile_display_name="Jordan Synth",
        claimed_title="AWS Certified Developer Associate",
        claimed_issuer="Amazon Web Services",
        claimed_credential_id="AWS-SYNTH-9988",
        claimed_issue_date=date(2025, 11, 20),
        claimed_verification_url="https://aws.amazon.com/verification",
    )
    assert report.status_decision == "PENDING"
    assert any(c.field == "holder_name" and c.status == "MATCH" for c in report.consistency_checks)
    assert any(c.field == "credential_id" and c.status == "MATCH" for c in report.consistency_checks)
    assert "OCR text extraction is NOT proof" in report.ocr_disclaimer


def test_unreadable_png_without_issuer_info_is_unverified() -> None:
    report = analyze_certificate_bytes(
        file_bytes=_make_png(),
        filename="scan.png",
        profile_display_name="Jordan Synth",
        claimed_title="Cloud Certificate",
        claimed_issuer="Unknown Org",
    )
    assert report.status_decision == "UNVERIFIED"
    assert report.mime_type == "image/png"


def test_oversized_certificate_raises_value_error() -> None:
    with pytest.raises(ValueError, match="5 MB"):
        analyze_certificate_bytes(
            file_bytes=b"%PDF-" + b"0" * (MAX_CERTIFICATE_BYTES + 1),
            filename="big.pdf",
            profile_display_name="Jordan Synth",
            claimed_title="Cert",
            claimed_issuer="Issuer",
        )


def test_future_issue_date_flags_mismatch_for_review() -> None:
    pdf_bytes = _make_minimal_pdf(["Jordan Synth", "Issuer Org", "Developer Certificate"])
    report = analyze_certificate_bytes(
        file_bytes=pdf_bytes,
        filename="future.pdf",
        profile_display_name="Jordan Synth",
        claimed_title="Developer Certificate",
        claimed_issuer="Issuer Org",
        claimed_issue_date=date.today() + timedelta(days=90),
    )
    assert report.status_decision == "PENDING"
    assert any(c.field == "issue_date" and c.status == "MISMATCH" for c in report.consistency_checks)


@pytest.mark.parametrize(
    "bad_url",
    [
        "http://www.coursera.org/verify/123",
        "https://localhost/verify/123",
        "https://127.0.0.1/verify/123",
        "https://169.254.169.254/latest/meta-data",
        "https://user:pass@www.coursera.org/verify/123",
        "https://www.coursera.org:8443/verify/123",
    ],
)
def test_ssrf_issuer_url_validation_blocks_unsafe_targets(bad_url: str) -> None:
    result = validate_issuer_url(bad_url)
    assert result.status == "INVALID_URL"


def test_platform_schemas_dedupe_skills_and_reject_bad_urls() -> None:
    fp = FreelancerProfileInput(
        display_name="  Sam Dev  ",
        skills=["Python", "python", "FastAPI", " "],
    )
    assert fp.display_name == "Sam Dev"
    assert fp.skills == ["Python", "FastAPI"]

    with pytest.raises(ValidationError):
        ClientProjectInput(
            title="Test",
            description="Detailed project description here.",
            reference_links=[{"id": "1", "label": "bad", "url": "javascript:alert(1)"}],
        )


def test_new_platform_and_certificate_routes_require_auth() -> None:
    app = create_app(_test_settings())
    client = TestClient(app)
    for method, path in [
        ("GET", "/api/v1/platform/me"),
        ("GET", "/api/v1/platform/freelancers"),
        ("GET", "/api/v1/platform/opportunities"),
        ("GET", f"/api/v1/platform/opportunities/{uuid4()}"),
        ("POST", f"/api/v1/platform/client/projects/{uuid4()}/approve-brief"),
        ("POST", f"/api/v1/platform/selections/{uuid4()}/respond"),
        ("PATCH", f"/api/v1/platform/selections/{uuid4()}/progress"),
        ("GET", f"/api/v1/platform/selections/{uuid4()}/submissions"),
        ("POST", f"/api/v1/platform/selections/{uuid4()}/submissions"),
        ("PATCH", f"/api/v1/platform/submissions/{uuid4()}/review"),
        ("GET", f"/api/v1/platform/selections/{uuid4()}/messages"),
        ("POST", f"/api/v1/platform/selections/{uuid4()}/messages"),
        ("POST", "/api/v1/analysis"),
        ("GET", "/api/v1/platform/freelancer/photo"),
        ("GET", "/api/v1/platform/freelancer/onboarding-status"),
        ("GET", "/api/v1/platform/client/projects"),
        ("GET", "/api/v1/platform/freelancer/profile"),
        ("GET", "/api/v1/certificates"),
    ]:
        resp = client.request(method, path)
        assert resp.status_code == 401, f"{method} {path} returned {resp.status_code}"


def test_role_based_access_blocks_client_from_certificates_and_freelancer_from_client_projects() -> None:
    app = create_app(_test_settings())
    client_id = UUID("11111111-1111-4111-8111-111111111111")
    freelancer_id = UUID("22222222-2222-4222-8222-222222222222")

    # Impersonate client -> blocked from /api/v1/certificates AND /api/v1/platform/opportunities
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=client_id)
    with patch("app.api.routes.certificates.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req, \
         patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_plat:
        mock_req.return_value = [
            {"id": str(client_id), "display_name": "Client A", "account_role": "client"}
        ]
        mock_plat.return_value = [
            {"id": str(client_id), "display_name": "Client A", "account_role": "client"}
        ]
        res = TestClient(app).get("/api/v1/certificates", headers={"Authorization": "Bearer fake-token"})
        assert res.status_code == 403
        res2 = TestClient(app).get("/api/v1/platform/opportunities", headers={"Authorization": "Bearer fake-token"})
        assert res2.status_code == 403

    # Impersonate freelancer -> blocked from /api/v1/platform/client/projects
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=freelancer_id)
    with patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = [
            {"id": str(freelancer_id), "display_name": "Free A", "account_role": "freelancer"}
        ]
        res = TestClient(app).get(
            "/api/v1/platform/client/projects", headers={"Authorization": "Bearer fake-token"}
        )
        assert res.status_code == 403


def test_cross_user_certificate_download_returns_404() -> None:
    app = create_app(_test_settings())
    user_b = UUID("99999999-9999-4999-8999-999999999999")
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=user_b)

    with patch("app.api.routes.certificates.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        # First call fetches profile, second returns [] because RLS hides User A's certificate.
        mock_req.side_effect = [
            [{"id": str(user_b), "display_name": "User B", "account_role": "freelancer"}],
            [],
        ]
        res = TestClient(app).get(
            f"/api/v1/certificates/{uuid4()}/download",
            headers={"Authorization": "Bearer fake-token"},
        )
        assert res.status_code == 404


def test_onboarding_status_computes_real_step_progress() -> None:
    app = create_app(_test_settings())
    user_a = UUID("33333333-3333-4333-8333-333333333333")
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=user_a)

    with patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(user_a), "display_name": "Alex", "account_role": "freelancer"}],
            [{"display_name": "Alex", "headline": "Full-Stack", "specialization": "Web", "skills": ["Python"], "is_public": False, "profile_photo_path": None}],
            [],
        ]
        res = TestClient(app).get(
            "/api/v1/platform/freelancer/onboarding-status",
            headers={"Authorization": "Bearer fake-token"},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["steps"]["account"]["status"] == "COMPLETED"
        assert body["steps"]["profile"]["status"] == "COMPLETED"
        assert body["steps"]["certificate"]["status"] == "NOT_STARTED"
        assert body["steps"]["verification"]["status"] == "NOT_STARTED"
        assert body["next_incomplete_step"] == 3
        assert body["all_submitted"] is False


def test_duplicate_certificate_sha256_returns_409_conflict() -> None:
    app = create_app(_test_settings())
    user_a = UUID("44444444-4444-4444-8444-444444444444")
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=user_a)
    pdf_bytes = _make_minimal_pdf(["Alex Example", "Issued by Coursera", "Certificate ID: CERT-1"])

    with patch("app.api.routes.certificates.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(user_a), "display_name": "Alex Example", "account_role": "freelancer"}],
            [{"display_name": "Alex Example"}],
            [{"id": str(uuid4()), "title": "Existing Cert", "verification_status": "PENDING"}],
        ]
        res = TestClient(app).post(
            "/api/v1/certificates/upload-and-analyze",
            headers={"Authorization": "Bearer fake-token"},
            data={"title": "Dup Cert", "issuing_organization": "Coursera"},
            files={"file": ("dup.pdf", pdf_bytes, "application/pdf")},
        )
        assert res.status_code == 409
        assert "already submitted" in res.json()["detail"].lower()


def test_strict_role_separation_blocks_freelancer_from_ai_analysis_and_allows_client() -> None:
    from app.api.routes.analysis import get_analysis_provider
    from tests.test_analysis import FakeProvider, SAMPLE_REQUEST, make_valid_draft

    app = create_app(_test_settings())
    freelancer_id = UUID("55555555-5555-4555-8555-555555555555")
    client_id = UUID("66666666-6666-4666-8666-666666666666")
    app.dependency_overrides[get_analysis_provider] = lambda: FakeProvider([make_valid_draft()])

    # Freelancer MUST get 403 on POST /api/v1/analysis (never reaches AI provider!)
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=freelancer_id)
    with patch("app.api.routes.analysis.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = [{"id": str(freelancer_id), "account_role": "freelancer"}]
        res = TestClient(app).post(
            "/api/v1/analysis",
            json={"project_title": "Website Project", "original_request": SAMPLE_REQUEST},
            headers={"Authorization": "Bearer fake-token"},
        )
        assert res.status_code == 403
        assert "client" in res.json()["detail"].lower()

    # Unset role MUST also get 403
    with patch("app.api.routes.analysis.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = [{"id": str(freelancer_id), "account_role": None}]
        res_unset = TestClient(app).post(
            "/api/v1/analysis",
            json={"project_title": "Website Project", "original_request": SAMPLE_REQUEST},
            headers={"Authorization": "Bearer fake-token"},
        )
        assert res_unset.status_code == 403

    # Client MUST succeed (200) and receive live AI response structure
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=client_id)
    with patch("app.api.routes.analysis.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = [{"id": str(client_id), "account_role": "client"}]
        res_ok = TestClient(app).post(
            "/api/v1/analysis",
            json={"project_title": "Website Project", "original_request": SAMPLE_REQUEST},
            headers={"Authorization": "Bearer fake-token"},
        )
        assert res_ok.status_code == 200
        assert len(res_ok.json()["confirmed_requirements"]) == 2


def test_workflow_endpoints_enforce_roles_and_state_constraints() -> None:
    app = create_app(_test_settings())
    client_id = UUID("77777777-7777-4777-8777-777777777777")
    freelancer_id = UUID("88888888-8888-4888-8888-888888888888")
    proj_id = uuid4()
    sel_id = uuid4()
    sub_id = uuid4()

    # 1. Client approves brief (strips private fields!) & publishes OPEN
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=client_id)
    with patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(client_id), "display_name": "Client", "account_role": "client"}],
            [{"id": str(proj_id), "title": "Event Site", "description": "Build event site.", "status": "DRAFT", "brief_snapshot": {"project_title": "Event Site", "private_note": "secret", "confirmed_requirements": [{"requirement": "Auth"}]}, "deliverables": []}],
            [{"id": str(proj_id), "status": "OPEN", "brief_approved": True}],
        ]
        res = TestClient(app).post(
            f"/api/v1/platform/client/projects/{proj_id}/approve-brief",
            json={"publish_open": True},
            headers={"Authorization": "Bearer fake-token"},
        )
        assert res.status_code == 200
        patched_body = mock_req.call_args_list[2].kwargs["json_body"]
        assert patched_body["brief_approved"] is True
        assert patched_body["status"] == "OPEN"
        assert "private_note" not in patched_body["approved_brief_snapshot"]

    # 2. Client BLOCKED from freelancer respond/progress/submit
    with patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = [{"id": str(client_id), "account_role": "client"}]
        tc = TestClient(app)
        assert tc.post(
            f"/api/v1/platform/selections/{sel_id}/respond",
            json={"decision": "ACCEPTED"},
            headers={"Authorization": "Bearer fake-token"},
        ).status_code == 403
        assert tc.patch(
            f"/api/v1/platform/selections/{sel_id}/progress",
            json={"progress_percent": 50},
            headers={"Authorization": "Bearer fake-token"},
        ).status_code == 403
        assert tc.post(
            f"/api/v1/platform/selections/{sel_id}/submissions",
            json={"title": "Work", "summary": "Completed deliverables summary here."},
            headers={"Authorization": "Bearer fake-token"},
        ).status_code == 403

    # 3. Client revision requires non-empty feedback; approval returns 200
    with patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(client_id), "account_role": "client"}],
        ]
        r_missing_fb = TestClient(app).patch(
            f"/api/v1/platform/submissions/{sub_id}/review",
            json={"decision": "REVISION_REQUESTED", "client_feedback": ""},
            headers={"Authorization": "Bearer fake-token"},
        )
        assert r_missing_fb.status_code == 400

    with patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(client_id), "account_role": "client"}],
            [{"id": str(sub_id), "status": "APPROVED", "client_feedback": "Well done!"}],
        ]
        r_approve = TestClient(app).patch(
            f"/api/v1/platform/submissions/{sub_id}/review",
            json={"decision": "APPROVED", "client_feedback": "Well done!"},
            headers={"Authorization": "Bearer fake-token"},
        )
        assert r_approve.status_code == 200
        assert r_approve.json()["submission"]["status"] == "APPROVED"

    # 4. Freelancer workflow: browse opp w/ approved brief, accept, progress <100, submit, blocked from review & approve-brief
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=freelancer_id)
    with patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(freelancer_id), "account_role": "freelancer"}],
            [{"project_id": str(proj_id), "title": "Event Site", "brief_approved": True, "approved_brief_snapshot": {"project_title": "Event Site"}}],
        ]
        r_opp = TestClient(app).get(
            f"/api/v1/platform/opportunities/{proj_id}",
            headers={"Authorization": "Bearer fake-token"},
        )
        assert r_opp.status_code == 200
        assert r_opp.json()["opportunity"]["brief_approved"] is True

    with patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(freelancer_id), "account_role": "freelancer"}],
            [{"id": str(sel_id), "workflow_status": "ACCEPTED"}],
        ]
        r_acc = TestClient(app).post(
            f"/api/v1/platform/selections/{sel_id}/respond",
            json={"decision": "ACCEPTED", "note": "Ready to start!"},
            headers={"Authorization": "Bearer fake-token"},
        )
        assert r_acc.status_code == 200

    # Freelancer CANNOT submit progress=100, self-complete decision, or http:// deliverable link
    tc_free = TestClient(app)
    assert tc_free.patch(
        f"/api/v1/platform/selections/{sel_id}/progress",
        json={"progress_percent": 100},
        headers={"Authorization": "Bearer fake-token"},
    ).status_code == 422
    assert tc_free.post(
        f"/api/v1/platform/selections/{sel_id}/respond",
        json={"decision": "COMPLETED"},
        headers={"Authorization": "Bearer fake-token"},
    ).status_code == 422
    assert tc_free.post(
        f"/api/v1/platform/selections/{sel_id}/submissions",
        json={"title": "Demo", "summary": "Completed demo build for review.", "deliverable_url": "http://insecure.example"},
        headers={"Authorization": "Bearer fake-token"},
    ).status_code == 422

    # Freelancer submits valid deliverable
    with patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(freelancer_id), "account_role": "freelancer"}],
            [{"id": str(sel_id), "project_id": str(proj_id), "client_user_id": str(client_id), "freelancer_user_id": str(freelancer_id), "workflow_status": "WORK_IN_PROGRESS"}],
            [{"id": str(sub_id), "status": "SUBMITTED", "title": "Milestone 1"}],
        ]
        r_sub = tc_free.post(
            f"/api/v1/platform/selections/{sel_id}/submissions",
            json={"title": "Milestone 1", "summary": "Completed Milestone 1 with tests.", "deliverable_url": "https://example.org/demo"},
            headers={"Authorization": "Bearer fake-token"},
        )
        assert r_sub.status_code == 201

    # Freelancer BLOCKED from reviewing submissions, approving briefs, or creating client projects
    with patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = [{"id": str(freelancer_id), "account_role": "freelancer"}]
        assert tc_free.patch(
            f"/api/v1/platform/submissions/{sub_id}/review",
            json={"decision": "APPROVED"},
            headers={"Authorization": "Bearer fake-token"},
        ).status_code == 403
        assert tc_free.post(
            f"/api/v1/platform/client/projects/{proj_id}/approve-brief",
            json={"publish_open": True},
            headers={"Authorization": "Bearer fake-token"},
        ).status_code == 403
        assert tc_free.post(
            "/api/v1/platform/client/projects",
            json={"title": "Illegal", "description": "Freelancer trying to create a client project."},
            headers={"Authorization": "Bearer fake-token"},
        ).status_code == 403

    # Messages derive sender_role strictly from DB profiles.account_role
    with patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(freelancer_id), "account_role": "freelancer"}],
            [{"id": str(sel_id), "project_id": str(proj_id), "client_user_id": str(client_id), "freelancer_user_id": str(freelancer_id)}],
            [{"id": str(uuid4()), "sender_role": "freelancer", "body": "Ready for review."}],
        ]
        r_msg = tc_free.post(
            f"/api/v1/platform/selections/{sel_id}/messages",
            json={"body": "Ready for review."},
            headers={"Authorization": "Bearer fake-token"},
        )
        assert r_msg.status_code == 201
        assert mock_req.call_args_list[2].kwargs["json_body"]["sender_role"] == "freelancer"


def test_upserts_avoid_merge_duplicates_on_column_restricted_tables() -> None:
    freelancer_id = uuid4()
    client_id = uuid4()
    proj_id = uuid4()
    sel_id = uuid4()

    app_free = create_app(settings=_test_settings())
    app_free.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=freelancer_id)
    tc_free = TestClient(app_free)
    profile_payload = {
        "display_name": "Test Freelancer",
        "headline": "Full-Stack Developer",
        "skills": ["React", "FastAPI"],
        "is_public": True,
    }

    # 1. freelancer_profiles INSERT path (row missing)
    with patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(freelancer_id), "account_role": "freelancer"}],
            [],
            [{"user_id": str(freelancer_id), **profile_payload}],
        ]
        r_ins = tc_free.put(
            "/api/v1/platform/freelancer/profile",
            json=profile_payload,
            headers={"Authorization": "Bearer fake-token"},
        )
        assert r_ins.status_code == 200
        post_call = mock_req.call_args_list[2]
        assert post_call.args[0] == "POST"
        assert "merge-duplicates" not in str(post_call.kwargs.get("prefer", ""))
        assert post_call.kwargs["json_body"]["user_id"] == str(freelancer_id)

    # 2. freelancer_profiles UPDATE path (row exists -> PATCH without user_id)
    with patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(freelancer_id), "account_role": "freelancer"}],
            [{"user_id": str(freelancer_id)}],
            [{"user_id": str(freelancer_id), **profile_payload}],
        ]
        r_upd = tc_free.put(
            "/api/v1/platform/freelancer/profile",
            json=profile_payload,
            headers={"Authorization": "Bearer fake-token"},
        )
        assert r_upd.status_code == 200
        patch_call = mock_req.call_args_list[2]
        assert patch_call.args[0] == "PATCH"
        assert "user_id" not in patch_call.kwargs["json_body"]

    # 3. project_freelancer_selections UPDATE path (PATCH omits immutable owner/fk cols)
    app_client = create_app(settings=_test_settings())
    app_client.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=client_id)
    tc_client = TestClient(app_client)
    with patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(client_id), "account_role": "client"}],
            [{"id": str(proj_id), "title": "Demo", "description": "Desc", "required_skills": [], "status": "OPEN", "deadline": None}],
            [{"organization_name": "Org"}],
            [{"user_id": str(freelancer_id), "is_public": True}],
            [{"id": str(sel_id)}],
            [{"id": str(sel_id), "selection_status": "SELECTED"}],
            [{"id": str(proj_id), "status": "ASSIGNED"}],
        ]
        r_sel = tc_client.post(
            f"/api/v1/platform/projects/{proj_id}/selections",
            json={"freelancer_user_id": str(freelancer_id), "selection_status": "SELECTED"},
            headers={"Authorization": "Bearer fake-token"},
        )
        assert r_sel.status_code == 201
        sel_patch = mock_req.call_args_list[5]
        assert sel_patch.args[0] == "PATCH"
        for col in ("project_id", "client_user_id", "freelancer_user_id"):
            assert col not in sel_patch.kwargs["json_body"]

    # 4. freelancer_saved_projects uses ignore-duplicates (table has INSERT-only grants)
    with patch("app.api.routes.collaboration.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.side_effect = [
            [{"id": str(freelancer_id), "account_role": "freelancer"}],
            [{"project_id": str(proj_id)}],
        ]
        r_save = tc_free.post(
            f"/api/v1/collab/freelancer/saved-projects/{proj_id}",
            headers={"Authorization": "Bearer fake-token"},
        )
        assert r_save.status_code == 201
        save_call = mock_req.call_args_list[1]
        assert save_call.kwargs["prefer"] == "resolution=ignore-duplicates,return=representation"


def test_freelancer_direct_accept_open_opportunity_and_client_notification() -> None:
    from unittest.mock import PropertyMock

    app = create_app(settings=_test_settings())
    client_id = uuid4()
    freelancer_id = uuid4()
    other_freelancer_id = uuid4()
    proj_id = uuid4()
    sel_id = uuid4()

    # 1. Unauthenticated -> 401
    assert TestClient(app).post(
        f"/api/v1/platform/opportunities/{proj_id}/accept",
        json={"note": "Ready!"},
    ).status_code == 401

    # 2. Client role -> 403
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=client_id)
    with patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = [{"id": str(client_id), "account_role": "client"}]
        assert TestClient(app).post(
            f"/api/v1/platform/opportunities/{proj_id}/accept",
            json={"note": "Try self accept"},
            headers={"Authorization": "Bearer fake-token"},
        ).status_code == 403

    # 3. Freelancer accepting project already assigned to another freelancer -> 409
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=freelancer_id)
    with (
        patch("app.api.routes.platform.SupabaseRestClient.is_admin_configured", new_callable=PropertyMock, return_value=True),
        patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req,
    ):
        mock_req.side_effect = [
            [{"id": str(freelancer_id), "account_role": "freelancer", "display_name": "Aadav"}],
            [{"user_id": str(freelancer_id), "display_name": "Aadav Dev"}],
            [{"id": str(proj_id), "client_user_id": str(client_id), "title": "Bakery Site", "status": "ASSIGNED", "selected_freelancer_id": str(other_freelancer_id)}],
            [],
        ]
        res_409 = TestClient(app).post(
            f"/api/v1/platform/opportunities/{proj_id}/accept",
            json={"note": ""},
            headers={"Authorization": "Bearer fake-token"},
        )
        assert res_409.status_code == 409

    # 4. Freelancer directly accepts OPEN project -> inserts selection, removes synthetic invite, accepts via JWT, notifies client
    with (
        patch("app.api.routes.platform.SupabaseRestClient.is_admin_configured", new_callable=PropertyMock, return_value=True),
        patch("app.api.routes.platform.SupabaseRestClient.request", new_callable=AsyncMock) as mock_req,
    ):
        mock_req.side_effect = [
            [{"id": str(freelancer_id), "account_role": "freelancer", "display_name": "Aadav"}],
            [{"user_id": str(freelancer_id), "display_name": "Aadav Dev"}],
            [{
                "id": str(proj_id),
                "client_user_id": str(client_id),
                "title": "GreenLeaf Bakery Site",
                "description": "Responsive menu and cake ordering form.",
                "required_skills": ["Next.js"],
                "deadline": None,
                "status": "OPEN",
                "selected_freelancer_id": None,
                "brief_approved": True,
                "approved_brief_snapshot": {"project_title": "GreenLeaf Bakery Site"},
            }],
            [],  # no existing selection
            [{"organization_name": "GreenLeaf"}],  # client_profiles
            [{"id": str(sel_id), "workflow_status": "INVITED"}],  # insert selection
            [],  # delete synthetic inv- notification
            [{"id": str(sel_id), "workflow_status": "ACCEPTED", "shared_project_title": "GreenLeaf Bakery Site"}],  # PATCH via freelancer JWT
            [{"id": "notif-1"}],  # PATCH client resp- notification
        ]
        res_ok = TestClient(app).post(
            f"/api/v1/platform/opportunities/{proj_id}/accept",
            json={"note": "Happy to start today!"},
            headers={"Authorization": "Bearer real-free-jwt"},
        )
        assert res_ok.status_code == 200
        body = res_ok.json()
        assert body["notified_client"] is True
        assert body["already_accepted"] is False
        assert body["selection"]["workflow_status"] == "ACCEPTED"

        # Verify step 7 patched with the freelancer's own JWT (NOT service role)
        patch_call = mock_req.call_args_list[7]
        assert patch_call.args[0] == "PATCH"
        assert patch_call.kwargs["bearer_token"] == "real-free-jwt"
        assert patch_call.kwargs.get("use_service_role", False) is False
        assert patch_call.kwargs["json_body"]["workflow_status"] == "ACCEPTED"

        # Verify client notification was enriched with freelancer's name and message
        notif_call = mock_req.call_args_list[8]
        assert notif_call.args[1] == "notifications"
        assert notif_call.kwargs["use_service_role"] is True
        assert notif_call.kwargs["json_body"]["title"] == "Freelancer Accepted Project"
        assert "Aadav Dev" in notif_call.kwargs["json_body"]["body"]
        assert "Happy to start today!" in notif_call.kwargs["json_body"]["body"]
        assert notif_call.kwargs["json_body"]["link_path"] == "/client/projects"

