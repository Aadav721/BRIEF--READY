"""Pydantic v2 schemas for Round 3 features:
- AI-Powered End-to-End Project Execution Intelligence
- Upgraded AI Deliverable Verification & Revision Comparison
- Intelligent Trust & Credential Verification + Admin Review
- Portfolio AI Enhancement & Admin Dispute Governance
"""

from __future__ import annotations

from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

ExecutionTaskStatus = Literal["NOT_STARTED", "IN_PROGRESS", "BLOCKED", "COMPLETED"]
ExecutionRiskStatus = Literal["ON_TRACK", "AT_RISK", "DELAYED"]
TaskPriority = Literal["LOW", "MEDIUM", "HIGH"]
VerificationCheckStatus = Literal["PASS", "NEEDS_REVIEW", "MISSING", "INCOMPLETE"]
DisputeStatus = Literal["OPEN", "UNDER_REVIEW", "AWAITING_RESPONSE", "RESOLVED", "CLOSED"]
AdminCertDecision = Literal["VERIFIED", "REJECTED", "UNVERIFIED", "EXPIRED"]


def _opt_https(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if len(cleaned) < 10 or len(cleaned) > 600 or not cleaned.startswith("https://"):
        raise ValueError("URL must be a valid https:// URL between 10 and 600 characters.")
    if any(ch in cleaned for ch in ("\r", "\n", "\t", " ")):
        raise ValueError("URL cannot contain whitespace or control characters.")
    return cleaned


# ── Improvement 1: Project Execution Intelligence ────────────────────────────


class ExecutionMilestoneAIItem(BaseModel):
    title: str
    description: str
    suggested_days_from_start: int
    expected_deliverables: list[str]
    acceptance_criteria: list[str]
    dependencies: list[str]


class ExecutionTaskAIItem(BaseModel):
    task_key: str
    title: str
    description: str
    milestone_title: str
    priority: TaskPriority
    estimated_hours: float
    suggested_days_from_start: int
    dependencies: list[str]
    acceptance_criteria: list[str]


class ExecutionPlanAIOutput(BaseModel):
    summary: str
    milestones: list[ExecutionMilestoneAIItem]
    tasks: list[ExecutionTaskAIItem]
    missing_tasks: list[str]
    risk_status: ExecutionRiskStatus
    risk_explanation: str
    risk_recommendations: list[str]


class ExecutionRiskAIOutput(BaseModel):
    risk_status: ExecutionRiskStatus
    risk_explanation: str
    delay_indicators: list[str]
    missing_tasks: list[str]
    client_recommendations: list[str]
    freelancer_recommendations: list[str]


class ExecutionPlanGenerateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    planning_notes: str = Field(default="", max_length=1500)


class ApproveExecutionPlanInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    import_milestones: bool = True
    assign_freelancer_id: UUID | None = None


class ExecutionTaskCreateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    task_key: str = Field(..., min_length=1, max_length=40)
    title: str = Field(..., min_length=2, max_length=200)
    description: str = Field(default="", max_length=3000)
    milestone_id: UUID | None = None
    assigned_freelancer_id: UUID | None = None
    acceptance_criteria: list[str] = Field(default_factory=list, max_length=15)
    dependencies: list[str] = Field(default_factory=list, max_length=15)
    priority: TaskPriority = "MEDIUM"
    estimated_hours: float | None = Field(default=None, ge=0.5, le=500)
    suggested_due_date: date | None = None


class ExecutionTaskUpdateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: ExecutionTaskStatus | None = None
    blocked_reason: str | None = Field(default=None, max_length=1000)
    title: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=3000)
    priority: TaskPriority | None = None
    acceptance_criteria: list[str] | None = Field(default=None, max_length=15)
    dependencies: list[str] | None = Field(default=None, max_length=15)
    estimated_hours: float | None = Field(default=None, ge=0.5, le=500)
    suggested_due_date: date | None = None


# ── Improvement 2: Comprehensive Deliverable Verification ────────────────────


class DeliverableVerificationRow(BaseModel):
    requirement: str
    status: VerificationCheckStatus
    expected_result: str
    submitted_evidence: str
    ai_review: str
    potential_issue: str
    suggested_action: str


class DeliverableVerificationAIOutput(BaseModel):
    overall_status: VerificationCheckStatus
    summary: str
    requirement_checks: list[DeliverableVerificationRow]
    missing_items: list[str]
    inconsistencies: list[str]
    improvement_recommendations: list[str]
    manual_inspection_items: list[str]


class DeliverableVerifyInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    submission_id: UUID | None = None
    milestone_id: UUID | None = None
    submission_title: str = Field(..., min_length=2, max_length=200)
    submission_summary: str = Field(..., min_length=10, max_length=6000)
    submission_url: str | None = None
    attachment_ids: list[UUID] = Field(default_factory=list, max_length=6)

    @field_validator("submission_url")
    @classmethod
    def check_url(cls, v: str | None) -> str | None:
        return _opt_https(v)


class SubmissionCompareInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    previous_submission_id: UUID
    latest_submission_id: UUID


class SubmissionComparisonAIOutput(BaseModel):
    summary: str
    resolved_items: list[str]
    still_missing_or_open: list[str]
    regressions_or_inconsistencies: list[str]
    manual_verification_checklist: list[str]


# ── Phase 5E: Portfolio AI Enhancement ───────────────────────────────────────


class PortfolioEnhanceInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=2, max_length=200)
    description: str = Field(default="", max_length=3000)
    skills: list[str] = Field(default_factory=list, max_length=20)
    project_context: str = Field(default="", max_length=1500)


class PortfolioEnhanceAIOutput(BaseModel):
    improved_description: str
    project_summary: str
    skill_explanations: list[str]
    grammar_notes: list[str]


# ── Improvement 3 & Phase 5C: Admin Certificate & Dispute Governance ─────────


class AdminCertDecisionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: AdminCertDecision
    reviewer_notes: str = Field(..., min_length=3, max_length=2000)
    reviewer_evidence_url: str | None = None

    @field_validator("reviewer_evidence_url")
    @classmethod
    def check_url(cls, v: str | None) -> str | None:
        return _opt_https(v)


class AdminDisputeUpdateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: DisputeStatus
    resolution_decision: str = Field(default="", max_length=120)
    resolution_note: str = Field(default="", max_length=3000)


class AdminDisputeNoteInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    note: str = Field(..., min_length=2, max_length=4000)


# ── Improvement 3: Certificate OCR AI Fallback Output ────────────────────────


class CertificateOcrAIOutput(BaseModel):
    holder_name: str | None = None
    issuing_organization: str | None = None
    certificate_title: str | None = None
    credential_id: str | None = None
    issue_date: str | None = None
    expiry_date: str | None = None
    notes: list[str] = Field(default_factory=list)
