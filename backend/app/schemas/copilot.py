"""Pydantic v2 schemas for BriefReady AI — Intelligent Project Co-Pilot (homepage)."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

PriorityLevel = Literal["HIGH", "MEDIUM", "LOW"]
RequirementCategory = Literal[
    "CONFIRMED",
    "INFERRED",
    "UNCLEAR",
    "MISSING",
    "CONFLICTING",
    "RECOMMENDED",
    "ACCEPTED_RECOMMENDATION",
    "REJECTED_RECOMMENDATION",
]
QuestionStatus = Literal["PENDING", "ANSWERED", "SKIPPED"]
RecommendationStatus = Literal["PENDING", "ACCEPTED", "REJECTED", "MODIFIED"]
TaskExecutionStatus = Literal["PENDING", "IN_PROGRESS", "COMPLETED", "REQUIRES_ATTENTION", "UNSUPPORTED"]
CoPilotStatusLabel = Literal[
    "IDLE",
    "ANALYSING",
    "AWAITING_CLARIFICATION",
    "AWAITING_APPROVAL",
    "READY_FOR_EXECUTION",
    "IN_PROGRESS",
    "COMPLETED",
    "REQUIRES_ATTENTION",
]
DeliverableType = Literal[
    "technical_spec",
    "architecture_design",
    "database_schema",
    "api_spec",
    "ui_ux_requirements",
    "testing_plan",
    "implementation_code",
    "implementation_guide",
]
StageId = Literal[
    "understanding",
    "objectives",
    "requirements",
    "missing_detection",
    "recommendations",
    "project_plan",
    "execution_prep",
]


# ── Core Domain Items ────────────────────────────────────────────────────────


class CoPilotRequirementItem(BaseModel):
    id: str = Field(..., min_length=1, max_length=80)
    text: str = Field(..., min_length=1, max_length=600)
    importance: PriorityLevel = "MEDIUM"
    source_excerpt: str = Field(default="", max_length=600)
    issue: str = Field(default="", max_length=500)
    status: RequirementCategory = "CONFIRMED"


class CoPilotConflictItem(BaseModel):
    id: str = Field(..., min_length=1, max_length=80)
    topic: str = Field(..., min_length=1, max_length=160)
    statement_a: str = Field(..., min_length=1, max_length=400)
    statement_b: str = Field(..., min_length=1, max_length=400)
    explanation: str = Field(..., min_length=1, max_length=500)
    resolution_question: str = Field(default="", max_length=400)
    resolved: bool = False


class CoPilotSummary(BaseModel):
    project_title: str = Field(..., min_length=1, max_length=160)
    project_category: str = Field(..., min_length=1, max_length=100)
    purpose: str = Field(default="", max_length=600)
    main_objective: str = Field(default="", max_length=600)
    problem_being_solved: str = Field(default="", max_length=600)
    intended_users: list[str] = Field(default_factory=list, max_length=15)
    expected_outcome: str = Field(default="", max_length=600)
    key_functionality: list[str] = Field(default_factory=list, max_length=25)
    constraints: list[str] = Field(default_factory=list, max_length=15)


class CoPilotClarificationQuestion(BaseModel):
    id: str = Field(..., min_length=1, max_length=80)
    question: str = Field(..., min_length=3, max_length=450)
    why_it_matters: str = Field(default="", max_length=400)
    priority: PriorityLevel = "MEDIUM"
    optional: bool = False
    suggested_answers: list[str] = Field(default_factory=list, max_length=8)
    related_area: str = Field(default="scope", max_length=80)
    answer: str = Field(default="", max_length=1500)
    status: QuestionStatus = "PENDING"


class CoPilotRecommendation(BaseModel):
    id: str = Field(..., min_length=1, max_length=80)
    title: str = Field(..., min_length=2, max_length=160)
    reason: str = Field(..., min_length=2, max_length=600)
    expected_benefit: str = Field(default="", max_length=450)
    priority: PriorityLevel = "MEDIUM"
    implementation_approach: str = Field(default="", max_length=600)
    status: RecommendationStatus = "PENDING"
    user_note: str = Field(default="", max_length=600)
    explanation: str = Field(default="", max_length=1500)


class CoPilotTaskItem(BaseModel):
    id: str = Field(..., min_length=1, max_length=80)
    title: str = Field(..., min_length=2, max_length=200)
    description: str = Field(default="", max_length=600)
    dependencies: list[str] = Field(default_factory=list, max_length=10)
    priority: PriorityLevel = "MEDIUM"
    acceptance_criteria: list[str] = Field(default_factory=list, max_length=8)


class CoPilotPlanPhase(BaseModel):
    phase_number: int = Field(ge=1, le=20)
    title: str = Field(..., min_length=2, max_length=160)
    goal: str = Field(default="", max_length=450)
    deliverables: list[str] = Field(default_factory=list, max_length=12)
    tasks: list[CoPilotTaskItem] = Field(default_factory=list, max_length=12)


class CoPilotProjectPlan(BaseModel):
    project_title: str = Field(..., min_length=1, max_length=160)
    overview: str = Field(default="", max_length=1200)
    problem_statement: str = Field(default="", max_length=800)
    main_objectives: list[str] = Field(default_factory=list, max_length=12)
    target_users: list[str] = Field(default_factory=list, max_length=12)
    confirmed_requirements: list[str] = Field(default_factory=list, max_length=30)
    core_features: list[str] = Field(default_factory=list, max_length=30)
    accepted_recommendations: list[str] = Field(default_factory=list, max_length=25)
    technical_architecture: str = Field(default="", max_length=1500)
    recommended_technologies: list[str] = Field(default_factory=list, max_length=20)
    phases: list[CoPilotPlanPhase] = Field(default_factory=list, max_length=10)
    dependencies: list[str] = Field(default_factory=list, max_length=20)
    potential_challenges: list[str] = Field(default_factory=list, max_length=15)
    security_considerations: list[str] = Field(default_factory=list, max_length=15)
    testing_requirements: list[str] = Field(default_factory=list, max_length=15)
    expected_deliverables: list[str] = Field(default_factory=list, max_length=20)
    completion_criteria: list[str] = Field(default_factory=list, max_length=15)
    version: int = Field(default=1, ge=1, le=200)
    change_log: list[str] = Field(default_factory=list, max_length=30)


class CoPilotExecutionTask(BaseModel):
    id: str = Field(..., min_length=1, max_length=80)
    title: str = Field(..., min_length=2, max_length=160)
    description: str = Field(default="", max_length=400)
    deliverable_type: DeliverableType | None = None
    supported: bool = True
    status: TaskExecutionStatus = "PENDING"
    limitation_note: str = Field(default="", max_length=400)
    deliverable_id: str | None = None


class CoPilotDeliverable(BaseModel):
    id: str = Field(..., min_length=1, max_length=80)
    deliverable_type: DeliverableType
    title: str = Field(..., min_length=2, max_length=180)
    summary: str = Field(default="", max_length=600)
    filename: str = Field(..., min_length=2, max_length=120)
    language: str = Field(default="markdown", max_length=30)
    content: str = Field(..., min_length=1, max_length=35000)
    generated_at: str
    version: int = Field(default=1, ge=1, le=50)
    capability_note: str = Field(
        default="Generated artifact ready for review, editing, copy, or download. External systems were not modified.",
        max_length=300,
    )


class CoPilotConversationTurn(BaseModel):
    role: Literal["user", "assistant"]
    message: str = Field(..., min_length=1, max_length=8000)
    timestamp: str
    action_summary: str = Field(default="", max_length=300)


class CoPilotSessionState(BaseModel):
    model_config = ConfigDict(extra="ignore")

    session_id: str = Field(..., min_length=1, max_length=80)
    status: CoPilotStatusLabel = "AWAITING_CLARIFICATION"
    original_input: str = Field(..., min_length=1, max_length=25000)
    plan_approved: bool = False
    summary: CoPilotSummary
    confirmed_requirements: list[CoPilotRequirementItem] = Field(default_factory=list, max_length=40)
    inferred_intentions: list[CoPilotRequirementItem] = Field(default_factory=list, max_length=30)
    unclear_requirements: list[CoPilotRequirementItem] = Field(default_factory=list, max_length=30)
    missing_requirements: list[CoPilotRequirementItem] = Field(default_factory=list, max_length=30)
    conflicts: list[CoPilotConflictItem] = Field(default_factory=list, max_length=15)
    clarifications: list[CoPilotClarificationQuestion] = Field(default_factory=list, max_length=20)
    recommendations: list[CoPilotRecommendation] = Field(default_factory=list, max_length=20)
    plan: CoPilotProjectPlan
    execution_tasks: list[CoPilotExecutionTask] = Field(default_factory=list, max_length=20)
    deliverables: list[CoPilotDeliverable] = Field(default_factory=list, max_length=25)
    history: list[CoPilotConversationTurn] = Field(default_factory=list, max_length=60)
    revision_notes: list[str] = Field(default_factory=list, max_length=30)
    completed_stages: list[StageId] = Field(default_factory=list, max_length=10)
    sufficient_information: bool = False
    provider_name: str = "gemini"
    model_name: str = ""
    updated_at: str = ""


# ── AI Structured Output Drafts (Passed to Gemini response_schema) ───────────


class _DraftRequirement(BaseModel):
    text: str
    importance: PriorityLevel
    source_excerpt: str
    issue: str


class _DraftConflict(BaseModel):
    topic: str
    statement_a: str
    statement_b: str
    explanation: str
    resolution_question: str


class CoPilotUnderstandDraft(BaseModel):
    project_title: str
    project_category: str
    purpose: str
    main_objective: str
    problem_being_solved: str
    intended_users: list[str]
    expected_outcome: str
    key_functionality: list[str]
    constraints: list[str]
    confirmed_requirements: list[_DraftRequirement]


class _DraftQuestion(BaseModel):
    question: str
    why_it_matters: str
    priority: PriorityLevel
    optional: bool
    suggested_answers: list[str]
    related_area: str


class CoPilotGapsDraft(BaseModel):
    inferred_intentions: list[_DraftRequirement]
    unclear_requirements: list[_DraftRequirement]
    missing_requirements: list[_DraftRequirement]
    conflicts: list[_DraftConflict]
    clarifications: list[_DraftQuestion]
    sufficient_information: bool


class _DraftRecommendation(BaseModel):
    title: str
    reason: str
    expected_benefit: str
    priority: PriorityLevel
    implementation_approach: str


class _DraftTask(BaseModel):
    title: str
    description: str
    dependencies: list[str]
    priority: PriorityLevel
    acceptance_criteria: list[str]


class _DraftPhase(BaseModel):
    phase_number: int
    title: str
    goal: str
    deliverables: list[str]
    tasks: list[_DraftTask]


class CoPilotPlanAndRecsDraft(BaseModel):
    recommendations: list[_DraftRecommendation]
    overview: str
    problem_statement: str
    main_objectives: list[str]
    target_users: list[str]
    core_features: list[str]
    technical_architecture: str
    recommended_technologies: list[str]
    phases: list[_DraftPhase]
    dependencies: list[str]
    potential_challenges: list[str]
    security_considerations: list[str]
    testing_requirements: list[str]
    expected_deliverables: list[str]
    completion_criteria: list[str]


class CoPilotRevisionDraft(BaseModel):
    assistant_reply: str
    action_summary: str
    changes_made: list[str]
    summary: CoPilotSummary
    confirmed_requirements: list[_DraftRequirement]
    inferred_intentions: list[_DraftRequirement]
    unclear_requirements: list[_DraftRequirement]
    missing_requirements: list[_DraftRequirement]
    conflicts: list[_DraftConflict]
    follow_up_questions: list[_DraftQuestion]
    new_recommendations: list[_DraftRecommendation]
    sufficient_information: bool
    overview: str
    problem_statement: str
    main_objectives: list[str]
    target_users: list[str]
    core_features: list[str]
    technical_architecture: str
    recommended_technologies: list[str]
    phases: list[_DraftPhase]
    dependencies: list[str]
    potential_challenges: list[str]
    security_considerations: list[str]
    testing_requirements: list[str]
    expected_deliverables: list[str]
    completion_criteria: list[str]


class CoPilotExplainDraft(BaseModel):
    explanation: str
    when_essential: str
    tradeoffs: list[str]


class CoPilotDeliverableDraft(BaseModel):
    title: str
    summary: str
    filename: str
    language: str
    content: str


# ── API Request / Response Envelopes ─────────────────────────────────────────


class CoPilotAnalyzeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    raw_input: str = Field(..., min_length=5, max_length=25000)
    session_id: str | None = Field(default=None, max_length=80)

    @field_validator("raw_input")
    @classmethod
    def check_non_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("Please describe your project idea with at least 5 characters.")
        return cleaned


class CoPilotSummaryEditInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_title: str | None = Field(default=None, max_length=160)
    project_category: str | None = Field(default=None, max_length=100)
    purpose: str | None = Field(default=None, max_length=600)
    main_objective: str | None = Field(default=None, max_length=600)
    problem_being_solved: str | None = Field(default=None, max_length=600)
    intended_users: list[str] | None = Field(default=None, max_length=15)
    expected_outcome: str | None = Field(default=None, max_length=600)
    key_functionality: list[str] | None = Field(default=None, max_length=25)
    constraints: list[str] | None = Field(default=None, max_length=15)


class CoPilotClarificationAnswerItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: str = Field(..., min_length=1, max_length=80)
    answer: str = Field(default="", max_length=1500)
    status: Literal["ANSWERED", "SKIPPED"] = "ANSWERED"


class CoPilotConverseRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    session_state: CoPilotSessionState
    message: str = Field(default="", max_length=8000)
    action_type: Literal[
        "chat",
        "clarification_answer",
        "clarification_batch",
        "skip_question",
        "edit_summary",
        "recommendation_decision",
        "revise_plan",
    ] = "chat"
    question_id: str | None = Field(default=None, max_length=80)
    clarification_answers: list[CoPilotClarificationAnswerItem] | None = Field(
        default=None, max_length=20
    )
    recommendation_id: str | None = Field(default=None, max_length=80)
    recommendation_decision: Literal["ACCEPT", "REJECT", "MODIFY"] | None = None
    recommendation_note: str = Field(default="", max_length=600)
    summary_edits: CoPilotSummaryEditInput | None = None


class CoPilotExplainRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    session_state: CoPilotSessionState
    recommendation_id: str = Field(..., min_length=1, max_length=80)


class CoPilotExecuteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    session_state: CoPilotSessionState
    deliverable_type: DeliverableType | None = None
    request_text: str = Field(default="", max_length=2000)
    target_deliverable_id: str | None = Field(default=None, max_length=80)
    revision_instruction: str = Field(default="", max_length=2000)


class CoPilotConverseResponse(BaseModel):
    assistant_reply: str
    action_summary: str
    changes_made: list[str] = Field(default_factory=list)
    session_state: CoPilotSessionState


class CoPilotExplainResponse(BaseModel):
    recommendation_id: str
    explanation: str
    when_essential: str
    tradeoffs: list[str]
    session_state: CoPilotSessionState


class CoPilotExecuteResponse(BaseModel):
    executed: bool
    unsupported_reason: str = ""
    assistant_message: str
    deliverable: CoPilotDeliverable | None = None
    session_state: CoPilotSessionState
    metadata: dict[str, Any] = Field(default_factory=dict)


AssistTaskHint = Literal[
    "auto",
    "general_qa",
    "draft_communication",
    "code_debug",
    "cost_timeline",
    "summarize_rewrite",
    "platform_help",
]

AssistRoleContext = Literal["visitor", "client", "freelancer"]


class CoPilotAssistTurn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    message: str = Field(..., min_length=1, max_length=6000)


class CoPilotAssistRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query: str = Field(..., min_length=1, max_length=25000)
    task_hint: AssistTaskHint = "auto"
    role_context: AssistRoleContext = "visitor"
    history: list[CoPilotAssistTurn] = Field(default_factory=list, max_length=12)
    project_context: str = Field(default="", max_length=4000)

    @field_validator("query")
    @classmethod
    def check_query(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Please enter a question or task for BRIEF-AI.")
        return cleaned


class CoPilotAssistDraft(BaseModel):
    answer: str = Field(..., min_length=1, max_length=16000)
    detected_mode: Literal[
        "general_qa",
        "draft_communication",
        "code_debug",
        "cost_timeline",
        "summarize_rewrite",
        "platform_help",
        "brief_scoping",
    ] = "general_qa"
    suggested_followups: list[str] = Field(default_factory=list, max_length=5)
    should_offer_brief_analysis: bool = False
    limitations_note: str = Field(default="", max_length=800)


class CoPilotAssistResponse(BaseModel):
    answer: str
    detected_mode: str
    suggested_followups: list[str] = Field(default_factory=list)
    should_offer_brief_analysis: bool = False
    limitations_note: str = ""
    model_name: str = ""
    timestamp: str = ""
