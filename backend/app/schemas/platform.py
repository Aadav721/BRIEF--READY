"""Pydantic v2 schemas for Client-Freelancer collaboration & certificate verification."""

from __future__ import annotations

from datetime import date
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

AccountRole = Literal["client", "freelancer"]
IdentityRole = Literal["client", "freelancer", "admin"]
VerificationStatus = Literal["VERIFIED", "PENDING", "REJECTED", "UNVERIFIED", "EXPIRED"]
AvailabilityStatus = Literal["AVAILABLE", "LIMITED", "UNAVAILABLE"]
CompanySize = Literal["", "solo", "2-10", "11-50", "51-200", "200+"]
ProjectStatus = Literal[
    "DRAFT",
    "OPEN",
    "IN_SELECTION",
    "ASSIGNED",
    "WORK_IN_PROGRESS",
    "SUBMITTED_FOR_REVIEW",
    "REVISION_REQUESTED",
    "COMPLETED",
    "ARCHIVED",
]
SelectionStatus = Literal["SHORTLISTED", "SELECTED", "ACCEPTED", "DECLINED"]
WorkflowStatus = Literal[
    "INVITED",
    "ACCEPTED",
    "DECLINED",
    "WORK_IN_PROGRESS",
    "SUBMITTED_FOR_REVIEW",
    "REVISION_REQUESTED",
    "COMPLETED",
]
SubmissionStatus = Literal["SUBMITTED", "REVISION_REQUESTED", "APPROVED"]


def _validate_optional_http_url(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if len(cleaned) < 10 or len(cleaned) > 600:
        raise ValueError("URL must be between 10 and 600 characters.")
    if not cleaned.startswith(("https://", "http://")):
        raise ValueError("URL must start with https:// or http://.")
    if any(ch in cleaned for ch in ("\r", "\n", "\t", " ")):
        raise ValueError("URL cannot contain whitespace or control characters.")
    host_part = cleaned.split("://", 1)[1].split("/", 1)[0]
    if not host_part:
        raise ValueError("URL must include a valid host.")
    return cleaned


def _validate_optional_https_url(value: str | None) -> str | None:
    cleaned = _validate_optional_http_url(value)
    if cleaned is not None and not cleaned.startswith("https://"):
        raise ValueError("Issuer verification URL must use https://.")
    return cleaned


class RoleSelectionRequest(BaseModel):
    account_role: AccountRole


class PlatformIdentityResponse(BaseModel):
    id: UUID
    email: str | None = None
    display_name: str = ""
    avatar_url: str | None = None
    account_role: IdentityRole | None = None
    identity_verification_status: VerificationStatus = "UNVERIFIED"
    admin_verification_persistence_enabled: bool = False


class ClientProfileInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    organization_name: str = Field(default="", max_length=160)
    contact_name: str = Field(default="", max_length=120)
    industry: str = Field(default="", max_length=100)
    company_size: CompanySize = ""
    website_url: str | None = None
    location: str = Field(default="", max_length=120)
    bio: str = Field(default="", max_length=2000)
    timezone: str = Field(default="Asia/Kolkata", min_length=2, max_length=64)

    @field_validator("website_url")
    @classmethod
    def check_website(cls, value: str | None) -> str | None:
        return _validate_optional_http_url(value)


class EducationItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(..., min_length=1, max_length=80)
    institution: str = Field(..., min_length=2, max_length=160)
    degree: str = Field(..., min_length=2, max_length=120)
    field: str = Field(default="", max_length=120)
    year: str = Field(default="", max_length=20)


class ExperienceItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(..., min_length=1, max_length=80)
    role: str = Field(..., min_length=2, max_length=120)
    company: str = Field(..., min_length=2, max_length=160)
    duration: str = Field(default="", max_length=80)
    summary: str = Field(default="", max_length=800)


class PortfolioItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(..., min_length=1, max_length=80)
    title: str = Field(..., min_length=2, max_length=140)
    url: str | None = None
    description: str = Field(default="", max_length=600)

    @field_validator("url")
    @classmethod
    def check_url(cls, value: str | None) -> str | None:
        return _validate_optional_http_url(value)


class FreelancerProfileInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: str = Field(..., min_length=2, max_length=120)
    headline: str = Field(default="", max_length=160)
    specialization: str = Field(default="", max_length=120)
    bio: str = Field(default="", max_length=3000)
    years_experience: int = Field(default=0, ge=0, le=60)
    skills: list[str] = Field(default_factory=list, max_length=30)
    education: list[EducationItem] = Field(default_factory=list, max_length=20)
    experience: list[ExperienceItem] = Field(default_factory=list, max_length=30)
    portfolio_items: list[PortfolioItem] = Field(default_factory=list, max_length=20)
    hourly_rate_note: str = Field(default="", max_length=80)
    availability_status: AvailabilityStatus = "AVAILABLE"
    location: str = Field(default="", max_length=120)
    is_public: bool = False
    preferred_categories: list[str] = Field(default_factory=list, max_length=15)
    timezone: str = Field(default="Asia/Kolkata", min_length=2, max_length=64)
    portfolio_published: bool = False

    @field_validator("display_name")
    @classmethod
    def trim_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Display name must be at least 2 characters.")
        return cleaned

    @field_validator("skills")
    @classmethod
    def normalize_skills(cls, value: list[str]) -> list[str]:
        seen: set[str] = set()
        out: list[str] = []
        for raw in value:
            cleaned = str(raw).strip()
            if not cleaned or len(cleaned) > 60:
                continue
            key = cleaned.lower()
            if key not in seen:
                seen.add(key)
                out.append(cleaned)
        return out[:30]


class ProjectDeliverableInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(..., min_length=1, max_length=80)
    title: str = Field(..., min_length=2, max_length=200)
    status: Literal["pending", "completed"] = "pending"


class ReferenceLinkInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(..., min_length=1, max_length=80)
    label: str = Field(..., min_length=1, max_length=120)
    url: str

    @field_validator("url")
    @classmethod
    def check_url(cls, value: str) -> str:
        checked = _validate_optional_http_url(value)
        if not checked:
            raise ValueError("Reference link URL is required.")
        return checked


class ClientProjectInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=2, max_length=200)
    description: str = Field(..., min_length=10, max_length=20000)
    required_skills: list[str] = Field(default_factory=list, max_length=30)
    deliverables: list[ProjectDeliverableInput] = Field(default_factory=list, max_length=50)
    deadline: date | None = None
    budget_note: str = Field(default="", max_length=120)
    currency: Literal["INR", "USD", "EUR", "GBP"] = "INR"
    budget_min: float | None = Field(default=None, ge=0)
    budget_max: float | None = Field(default=None, ge=0)
    estimated_duration_days: int | None = Field(default=None, ge=1, le=730)
    category: str = Field(default="Web Development", max_length=80)
    complexity: Literal["LOW", "MEDIUM", "HIGH"] = "MEDIUM"
    reference_links: list[ReferenceLinkInput] = Field(default_factory=list, max_length=20)
    brief_snapshot: dict[str, Any] | None = None
    status: ProjectStatus = "DRAFT"

    @field_validator("title", "description")
    @classmethod
    def trim_non_blank(cls, value: str) -> str:
        return value.strip()

    @field_validator("required_skills")
    @classmethod
    def normalize_skills(cls, value: list[str]) -> list[str]:
        return [s.strip() for s in value if str(s).strip() and len(s.strip()) <= 60][:30]


class ClientProjectUpdateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, min_length=10, max_length=20000)
    required_skills: list[str] | None = Field(default=None, max_length=30)
    deliverables: list[ProjectDeliverableInput] | None = Field(default=None, max_length=50)
    deadline: date | None = None
    budget_note: str | None = Field(default=None, max_length=120)
    reference_links: list[ReferenceLinkInput] | None = Field(default=None, max_length=20)
    currency: Literal["INR", "USD", "EUR", "GBP"] | None = None
    budget_min: float | None = Field(default=None, ge=0)
    budget_max: float | None = Field(default=None, ge=0)
    estimated_duration_days: int | None = Field(default=None, ge=1, le=730)
    category: str | None = Field(default=None, max_length=80)
    complexity: Literal["LOW", "MEDIUM", "HIGH"] | None = None
    brief_snapshot: dict[str, Any] | None = None
    status: ProjectStatus | None = None


class FreelancerSelectionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    freelancer_user_id: UUID
    selection_status: Literal["SHORTLISTED", "SELECTED"] = "SHORTLISTED"


class ApproveProjectBriefInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    publish_open: bool = True
    approved_brief_snapshot: dict[str, Any] | None = None


class FreelancerInvitationResponseInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["ACCEPTED", "DECLINED"]
    note: str = Field(default="", max_length=1000)

    @field_validator("note")
    @classmethod
    def trim_note(cls, value: str) -> str:
        return value.strip()


class FreelancerAcceptOpportunityInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    note: str = Field(default="", max_length=1000)

    @field_validator("note")
    @classmethod
    def trim_note(cls, value: str) -> str:
        return value.strip()


class FreelancerProgressUpdateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    workflow_status: Literal["WORK_IN_PROGRESS"] = "WORK_IN_PROGRESS"
    progress_percent: int = Field(ge=0, le=99)


class ProjectSubmissionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=2, max_length=200)
    summary: str = Field(..., min_length=10, max_length=5000)
    deliverable_url: str | None = None
    previous_submission_id: UUID | None = None
    attachment_ids: list[UUID] = Field(default_factory=list, max_length=10)

    @field_validator("title", "summary")
    @classmethod
    def trim_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("deliverable_url")
    @classmethod
    def check_https_url(cls, value: str | None) -> str | None:
        return _validate_optional_https_url(value)


class ProjectSubmissionReviewInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["REVISION_REQUESTED", "APPROVED"]
    client_feedback: str = Field(default="", max_length=3000)

    @field_validator("client_feedback")
    @classmethod
    def trim_feedback(cls, value: str) -> str:
        return value.strip()


class ProjectMessageInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    body: str = Field(..., min_length=1, max_length=2000)

    @field_validator("body")
    @classmethod
    def trim_body(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Message cannot be empty.")
        return cleaned


TechnicalProposalFieldKey = Literal[
    "dependencies",
    "technical_requirements",
    "technical_constraints",
    "implementation_approach",
    "architecture_decisions",
    "acceptance_criteria",
    "testing_requirements",
    "integration_requirements",
    "functional_requirements",
    "hosting_requirements",
    "special_requirements",
]


class TechnicalProposalInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    field_key: TechnicalProposalFieldKey
    field_label: str = Field(..., min_length=2, max_length=80)
    proposed_text: str = Field(..., min_length=2, max_length=1200)
    rationale: str = Field(default="", max_length=350)

    @field_validator("field_label", "proposed_text", "rationale")
    @classmethod
    def trim_proposal_fields(cls, value: str) -> str:
        return value.strip()


class TechnicalProposalReviewInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["ACCEPT", "REJECT", "REQUEST_CHANGES"]
    note: str = Field(default="", max_length=350)

    @field_validator("note")
    @classmethod
    def trim_review_note(cls, value: str) -> str:
        return value.strip()


class CertificateVisibilityInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_visible_on_profile: bool


# ── Certificate Verification Schemas ──────────────────────────────────────────


class ExtractedCertificateFields(BaseModel):
    holder_name: str | None = None
    issuing_organization: str | None = None
    certificate_title: str | None = None
    issue_date: str | None = None
    expiry_date: str | None = None
    credential_id: str | None = None
    issuer_verification_url: str | None = None
    extraction_notes: list[str] = Field(default_factory=list)


class ConsistencyCheckItem(BaseModel):
    field: str
    claimed: str | None = None
    extracted: str | None = None
    status: Literal["MATCH", "MISMATCH", "MISSING", "UNREADABLE"]
    note: str


class IssuerVerificationResult(BaseModel):
    status: Literal[
        "VERIFIED_BY_ISSUER_API",
        "DOMAIN_RECOGNIZED_UNVERIFIED",
        "MANUAL_REQUIRED",
        "INVALID_URL",
        "NOT_PROVIDED",
    ]
    checked_url: str | None = None
    recognized_domain: str | None = None
    note: str


class TamperSignalItem(BaseModel):
    code: str
    severity: Literal["INFO", "WARNING", "CRITICAL"]
    message: str


class AIDetectionSignals(BaseModel):
    assessment: Literal["NO_STRONG_SIGNAL", "SUSPICIOUS_REQUIRES_REVIEW", "NOT_EVALUATED"]
    signals: list[str] = Field(default_factory=list)
    ai_detection_alone_cannot_reject: Literal[True] = True
    disclaimer: str = (
        "Automated AI-generated-document signals are heuristic only, are never 100% accurate, "
        "and can NEVER independently reject a certificate."
    )


class CertificateAnalysisReport(BaseModel):
    analyzer_version: str
    status_decision: VerificationStatus
    verification_method_label: str
    summary: str
    rejection_reason: str | None = None
    ocr_method: str
    ocr_disclaimer: str = (
        "OCR text extraction is NOT proof of certificate authenticity. "
        "Official issuer verification or manual review is required."
    )
    sha256_hash: str
    mime_type: str
    file_size_bytes: int
    extracted_fields: ExtractedCertificateFields
    consistency_checks: list[ConsistencyCheckItem]
    issuer_verification: IssuerVerificationResult
    tamper_signals: list[TamperSignalItem]
    ai_detection_signals: AIDetectionSignals
    reasons: list[str]
