"""Pydantic v2 schemas for complete Client-Freelancer collaboration & AI features."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

CurrencyCode = Literal["INR", "USD", "EUR", "GBP"]
ComplexityLevel = Literal["LOW", "MEDIUM", "HIGH"]
TaskPriority = Literal["LOW", "MEDIUM", "HIGH"]
TaskStatus = Literal["TODO", "IN_PROGRESS", "DONE"]
MeetingStatus = Literal[
    "PROPOSED",
    "ACCEPTED",
    "DECLINED",
    "RESCHEDULE_REQUESTED",
    "CANCELLED",
    "COMPLETED",
]


def _opt_https_url(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if len(cleaned) < 10 or len(cleaned) > 600:
        raise ValueError("URL must be between 10 and 600 characters.")
    if not cleaned.startswith("https://"):
        raise ValueError("URL must start with https://.")
    if any(ch in cleaned for ch in ("\r", "\n", "\t", " ")):
        raise ValueError("URL cannot contain whitespace or control characters.")
    return cleaned


# ── AI Structured Outputs ────────────────────────────────────────────────────


class CostEstimateAIOutput(BaseModel):
    estimated_min_cost: float
    estimated_max_cost: float
    estimated_duration_days: int
    estimated_hours_min: int
    estimated_hours_max: int
    complexity: ComplexityLevel
    required_skills: list[str]
    suggested_deliverables: list[str]
    cost_factors: list[str]
    assumptions: list[str]
    missing_information: list[str]
    explanation: str


class CostEstimateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID | None = None
    title: str = Field(..., min_length=2, max_length=200)
    description: str = Field(..., min_length=10, max_length=20000)
    required_skills: list[str] = Field(default_factory=list, max_length=30)
    deliverables: list[str] = Field(default_factory=list, max_length=50)
    deadline: date | None = None
    currency: CurrencyCode = "INR"
    additional_context: str = Field(default="", max_length=3000)


class DeliverableCheckRow(BaseModel):
    requirement: str
    expected_result: str
    submitted_evidence: str
    ai_review: str
    potential_issue: str
    suggested_action: str


class DeliverableCheckAIOutput(BaseModel):
    summary: str
    requirement_checks: list[DeliverableCheckRow]
    missing_items: list[str]
    manual_inspection_items: list[str]


class DeliverableCheckInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    submission_id: UUID | None = None
    submission_title: str = Field(..., min_length=2, max_length=200)
    submission_summary: str = Field(..., min_length=10, max_length=5000)
    submission_url: str | None = None

    @field_validator("submission_url")
    @classmethod
    def check_url(cls, v: str | None) -> str | None:
        return _opt_https_url(v)


class ProjectAssistantInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    question: str = Field(..., min_length=3, max_length=1200)


class ProjectAssistantAIOutput(BaseModel):
    answer: str
    key_objectives: list[str]
    expected_deliverables: list[str]
    required_skills: list[str]
    recommended_first_steps: list[str]
    clarifications_needed: list[str]
    potential_difficulties: list[str]


class SuggestedTaskItem(BaseModel):
    title: str
    priority: TaskPriority
    estimated_hours: float
    notes: str
    deadline_risk: str


class TaskSuggestInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    selection_id: UUID
    focus_note: str = Field(default="", max_length=600)


class TaskSuggestAIOutput(BaseModel):
    summary: str
    tasks: list[SuggestedTaskItem]


# ── Tasks, Portfolio & Certificate Reminders ─────────────────────────────────


class FreelancerTaskInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=2, max_length=200)
    notes: str = Field(default="", max_length=2000)
    priority: TaskPriority = "MEDIUM"
    due_date: date | None = None
    estimated_hours: float | None = Field(default=None, ge=0.5, le=500)
    selection_id: UUID | None = None
    ai_suggested: bool = False


class FreelancerTaskUpdateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=2, max_length=200)
    notes: str | None = Field(default=None, max_length=2000)
    priority: TaskPriority | None = None
    status: TaskStatus | None = None
    due_date: date | None = None
    estimated_hours: float | None = Field(default=None, ge=0.5, le=500)


class PortfolioShowcaseInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=2, max_length=200)
    description: str = Field(default="", max_length=3000)
    external_url: str | None = None
    skills: list[str] = Field(default_factory=list, max_length=20)
    visibility: Literal["PRIVATE", "PUBLIC"] = "PRIVATE"
    source_project_id: UUID | None = None
    source_submission_id: UUID | None = None

    @field_validator("external_url")
    @classmethod
    def check_url(cls, v: str | None) -> str | None:
        return _opt_https_url(v)


class PortfolioShowcaseUpdateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=3000)
    external_url: str | None = None
    skills: list[str] | None = Field(default=None, max_length=20)
    visibility: Literal["PRIVATE", "PUBLIC"] | None = None

    @field_validator("external_url")
    @classmethod
    def check_url(cls, v: str | None) -> str | None:
        return _opt_https_url(v)


class PortfolioPermissionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["GRANTED", "DENIED"]
    note: str = Field(default="", max_length=1000)


class CertificateReminderUpdateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expiry_reminder_days: int = Field(ge=1, le=180)


# ── Meetings & Reviews ───────────────────────────────────────────────────────


class MeetingInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=2, max_length=200)
    agenda: str = Field(default="", max_length=2000)
    start_at: datetime
    end_at: datetime
    timezone: str = Field(default="Asia/Kolkata", min_length=2, max_length=64)
    meeting_url: str | None = None
    location: str = Field(default="", max_length=200)

    @field_validator("meeting_url")
    @classmethod
    def check_url(cls, v: str | None) -> str | None:
        return _opt_https_url(v)


class MeetingUpdateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: MeetingStatus | None = None
    start_at: datetime | None = None
    end_at: datetime | None = None
    timezone: str | None = Field(default=None, min_length=2, max_length=64)
    participant_note: str | None = Field(default=None, max_length=1000)
    meeting_url: str | None = None

    @field_validator("meeting_url")
    @classmethod
    def check_url(cls, v: str | None) -> str | None:
        return _opt_https_url(v)


class MeetingReminderInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    note: str = Field(default="", max_length=400)

    @field_validator("note")
    @classmethod
    def trim_note(cls, v: str) -> str:
        return v.strip()


class ProjectReviewInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rating: int = Field(ge=1, le=5)
    category_ratings: dict[str, int] = Field(default_factory=dict)
    comment: str = Field(..., min_length=5, max_length=2500)

    @field_validator("category_ratings")
    @classmethod
    def check_categories(cls, v: dict[str, int]) -> dict[str, int]:
        cleaned: dict[str, int] = {}
        for k, val in list(v.items())[:8]:
            score = int(val)
            if score < 1 or score > 5:
                raise ValueError("Category ratings must be between 1 and 5.")
            cleaned[str(k).strip()[:40]] = score
        return cleaned
