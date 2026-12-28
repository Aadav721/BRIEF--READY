"""Pydantic schemas for BriefReady AI requirement analysis (Phase 3)."""

from __future__ import annotations

from enum import Enum
from typing import Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, field_validator, model_validator

TBC = "To Be Confirmed"


class RequirementStatus(str, Enum):
    """Core BriefReady requirement classification categories."""

    CONFIRMED = "CONFIRMED"
    UNCLEAR = "UNCLEAR"
    MISSING = "MISSING"


class ImportanceLevel(str, Enum):
    """Relative importance of a requirement or gap."""

    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


class ClarificationPriority(str, Enum):
    """Priority level assigned to follow-up client clarification questions."""

    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


class DeliverableStatus(str, Enum):
    """Initial deliverable status."""

    PENDING = "pending"
    COMPLETED = "completed"


class ProjectRequestInput(BaseModel):
    """Validated input model for POST /api/v1/analysis."""

    model_config = ConfigDict(populate_by_name=True)

    original_request: str = Field(
        ...,
        min_length=10,
        max_length=20000,
        validation_alias=AliasChoices("original_request", "raw_request"),
    )
    project_title: str = Field(..., min_length=2, max_length=200)
    context_notes: str | None = Field(default=None, max_length=5000)

    @field_validator("project_title")
    @classmethod
    def reject_blank_title(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 2:
            raise ValueError("Project title is required and must contain at least 2 non-whitespace characters.")
        return stripped

    @field_validator("original_request")
    @classmethod
    def reject_blank_request(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 10:
            raise ValueError("Project request must contain at least 10 non-whitespace characters.")
        return stripped

    @property
    def raw_request(self) -> str:
        """Compatibility alias for existing callers."""
        return self.original_request


# ── Strict LLM Extraction Models (sent via OpenAI Structured Outputs) ────────


class ConfirmedRequirementDraft(BaseModel):
    """LLM-extracted explicit requirement backed by a verbatim excerpt."""

    model_config = ConfigDict(extra="forbid")

    requirement: str = Field(description="Clear statement of an explicitly requested item with no assumptions.")
    source_excerpt: str = Field(description="Exact verbatim character-for-character substring copied from the client request.")
    importance: ImportanceLevel


class UnclearRequirementDraft(BaseModel):
    """LLM-extracted ambiguous item requiring client clarification."""

    model_config = ConfigDict(extra="forbid")

    requirement: str = Field(description="Short description of the vague or ambiguous item mentioned.")
    source_excerpt: str = Field(description="Exact verbatim character-for-character substring copied from the client request.")
    issue: str = Field(description="Specific explanation of what is ambiguous and which decision is missing.")
    importance: ImportanceLevel


class MissingRequirementDraft(BaseModel):
    """LLM-extracted essential omission not mentioned in the client request."""

    model_config = ConfigDict(extra="forbid")

    requirement: str = Field(description="Important project detail omitted completely from the request.")
    source_excerpt: str | None = Field(
        default=None,
        description="Must always be null for missing requirements.",
    )
    reason: str = Field(description="Why this missing information matters before estimation or build.")
    importance: ImportanceLevel


class DeliverableDraft(BaseModel):
    """LLM-suggested deliverable item derived strictly from the request and flagged gaps."""

    model_config = ConfigDict(extra="forbid")

    title: str
    description: str
    status: Literal["pending"] = "pending"


class ClarificationQuestionDraft(BaseModel):
    """LLM-generated prioritised question for the client."""

    model_config = ConfigDict(extra="forbid")

    question: str
    priority: ClarificationPriority
    related_requirement: str


class ProjectBriefDraft(BaseModel):
    """Structured brief fields; unknown facts must remain 'To Be Confirmed'."""

    model_config = ConfigDict(extra="forbid")

    objective: str = Field(description="Only explicit objective from request, or 'To Be Confirmed'.")
    target_audience: str = Field(description="Only explicit target audience, or 'To Be Confirmed'.")
    scope: list[str]
    features: list[str]
    content_requirements: list[str]
    deadline: str = Field(description="Only explicit deadline from request, or 'To Be Confirmed'.")
    acceptance_criteria: list[str]
    constraints: str = Field(description="Only explicit constraints from request, or 'To Be Confirmed'.")
    responsibilities: str = Field(description="Only explicit responsibilities from request, or 'To Be Confirmed'.")


class AIAnalysisDraft(BaseModel):
    """Strict structured-output schema parsed directly from the LLM provider."""

    model_config = ConfigDict(extra="forbid")

    project_title: str
    project_summary: str
    confirmed_requirements: list[ConfirmedRequirementDraft]
    unclear_requirements: list[UnclearRequirementDraft]
    missing_requirements: list[MissingRequirementDraft]
    deliverables: list[DeliverableDraft]
    clarification_questions: list[ClarificationQuestionDraft]
    project_brief: ProjectBriefDraft


# ── Validated Public API Response Models ─────────────────────────────────────


class ConfirmedRequirement(BaseModel):
    """Validated explicit requirement with verified verbatim source excerpt."""

    requirement: str = Field(..., min_length=2, max_length=2000)
    source_excerpt: str = Field(..., min_length=1, max_length=2000)
    importance: ImportanceLevel

    @field_validator("source_excerpt")
    @classmethod
    def require_non_blank_excerpt(cls, value: str) -> str:
        if not value or not value.strip():
            raise ValueError("CONFIRMED requirements must include a non-empty source_excerpt.")
        return value


class UnclearRequirement(BaseModel):
    """Validated vague requirement explaining what clarification is needed."""

    requirement: str = Field(..., min_length=2, max_length=2000)
    source_excerpt: str = Field(..., min_length=1, max_length=2000)
    issue: str = Field(..., min_length=3, max_length=2000)
    importance: ImportanceLevel

    @field_validator("source_excerpt")
    @classmethod
    def require_non_blank_excerpt(cls, value: str) -> str:
        if not value or not value.strip():
            raise ValueError("UNCLEAR requirements must include a non-empty source_excerpt.")
        return value


class MissingRequirement(BaseModel):
    """Validated omitted project detail with zero fabricated excerpts."""

    requirement: str = Field(..., min_length=2, max_length=2000)
    source_excerpt: None = None
    reason: str = Field(..., min_length=3, max_length=2000)
    importance: ImportanceLevel
    status_label: Literal["To Be Confirmed"] = TBC

    @model_validator(mode="before")
    @classmethod
    def normalize_empty_excerpt_and_reject_fabricated(cls, data: object) -> object:
        if isinstance(data, dict):
            raw_excerpt = data.get("source_excerpt")
            if raw_excerpt is None or (isinstance(raw_excerpt, str) and not raw_excerpt.strip()):
                data = {**data, "source_excerpt": None}
            else:
                raise ValueError("MISSING requirements cannot include a source_excerpt.")
        return data


class DeliverableItem(BaseModel):
    """Validated deliverable item returned by the analysis endpoint."""

    title: str = Field(..., min_length=2, max_length=200)
    description: str = Field(..., min_length=2, max_length=1500)
    status: DeliverableStatus = DeliverableStatus.PENDING
    origin: Literal["ai"] = "ai"


class ClarificationQuestion(BaseModel):
    """Validated prioritised clarification question for the client."""

    question: str = Field(..., min_length=5, max_length=800)
    priority: ClarificationPriority
    related_requirement: str | None = Field(default=None, max_length=240)
    origin: Literal["ai"] = "ai"


def _default_tbc(value: str | None) -> str:
    if value is None or not value.strip():
        return TBC
    return value.strip()


class ProjectBriefDetails(BaseModel):
    """Editable structured brief section with 'To Be Confirmed' fallbacks."""

    objective: str = TBC
    target_audience: str = TBC
    scope: list[str] = Field(default_factory=list)
    features: list[str] = Field(default_factory=list)
    content_requirements: list[str] = Field(default_factory=list)
    deadline: str = TBC
    acceptance_criteria: list[str] = Field(default_factory=list)
    constraints: str = TBC
    responsibilities: str = TBC

    @field_validator(
        "objective",
        "target_audience",
        "deadline",
        "constraints",
        "responsibilities",
        mode="before",
    )
    @classmethod
    def fill_blank_with_tbc(cls, value: str | None) -> str:
        return _default_tbc(value)


class AnalysisMetadata(BaseModel):
    """Audit metadata describing the provider, model, and verification outcome."""

    provider: str = Field(..., min_length=1, max_length=60)
    model: str = Field(..., min_length=1, max_length=120)
    prompt_version: str = Field(..., min_length=1, max_length=50)
    excerpt_validation_passed: bool
    regeneration_attempted: bool = False
    warnings: list[str] = Field(default_factory=list)


class ProjectBriefOutput(BaseModel):
    """Top-level validated response returned by POST /api/v1/analysis."""

    project_title: str = Field(..., min_length=2, max_length=200)
    project_summary: str = Field(..., min_length=5, max_length=4000)
    original_request: str = Field(..., min_length=10, max_length=20000)
    confirmed_requirements: list[ConfirmedRequirement] = Field(default_factory=list)
    unclear_requirements: list[UnclearRequirement] = Field(default_factory=list)
    missing_requirements: list[MissingRequirement] = Field(default_factory=list)
    deliverables: list[DeliverableItem] = Field(default_factory=list)
    clarification_questions: list[ClarificationQuestion] = Field(default_factory=list)
    project_brief: ProjectBriefDetails = Field(default_factory=ProjectBriefDetails)
    metadata: AnalysisMetadata


class BriefSuggestionRequest(BaseModel):
    """Input for optional AI suggestion on an unclear, missing, or technical brief field."""

    model_config = ConfigDict(extra="forbid")

    project_title: str = Field(..., min_length=2, max_length=200)
    original_request: str = Field(..., min_length=10, max_length=20000)
    category: Literal["unclear", "missing", "technical"]
    field_key: str = Field(..., min_length=1, max_length=80)
    item_label: str = Field(..., min_length=2, max_length=300)
    current_context: str = Field(default="", max_length=2000)

    @field_validator("project_title", "original_request", "item_label")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Field cannot be empty or whitespace-only.")
        return stripped


class BriefSuggestionAIOutput(BaseModel):
    """Structured LLM output for optional advisory suggestion."""

    model_config = ConfigDict(extra="forbid")

    suggestion: str = Field(
        ...,
        min_length=5,
        max_length=1200,
        description="Concise optional suggestion or wording the client can edit or ignore. Never invent prices, deadlines, or guarantees.",
    )
    suggested_question: str = Field(
        default="",
        max_length=400,
        description="Optional clarifying question suitable to ask the stakeholder if unresolved.",
    )
    rationale: str = Field(
        default="",
        max_length=400,
        description="Brief reason why this suggestion or decision may help clarify the project.",
    )


class BriefSuggestionResponse(BaseModel):
    """Public response for POST /api/v1/analysis/suggest."""

    suggestion: str
    suggested_question: str = ""
    rationale: str = ""
    status_label: Literal["AI SUGGESTED"] = "AI SUGGESTED"
    advisory_only: bool = True
    provider: str = "gemini"
    model: str = ""
