"""Orchestrates live AI analysis, exact source-excerpt checks, and one controlled retry."""

from __future__ import annotations

import logging

from pydantic import ValidationError

from app.schemas.brief import (
    AIAnalysisDraft,
    AnalysisMetadata,
    ClarificationQuestion,
    ConfirmedRequirement,
    DeliverableItem,
    MissingRequirement,
    ProjectBriefDetails,
    ProjectBriefOutput,
    ProjectRequestInput,
    UnclearRequirement,
)
from app.services.ai.base import (
    AIProviderInvalidResponseError,
    RequirementAnalysisProvider,
    SourceExcerptValidationError,
)
from app.services.ai.prompt_templates import PROMPT_VERSION
from app.services.ai.validator import validate_analysis_excerpts

logger = logging.getLogger("briefready.ai.service")


def _assemble_output(
    *,
    payload: ProjectRequestInput,
    draft: AIAnalysisDraft,
    provider: RequirementAnalysisProvider,
    regeneration_attempted: bool,
) -> ProjectBriefOutput:
    """Convert a verified AIAnalysisDraft into the validated public response schema."""
    title = (draft.project_title or payload.project_title or "Untitled Project").strip()
    if len(title) < 2:
        title = "Untitled Project"

    brief = ProjectBriefDetails(
        objective=draft.project_brief.objective,
        target_audience=draft.project_brief.target_audience,
        scope=[item.strip() for item in draft.project_brief.scope if item.strip()],
        features=[item.strip() for item in draft.project_brief.features if item.strip()],
        content_requirements=[
            item.strip() for item in draft.project_brief.content_requirements if item.strip()
        ],
        deadline=draft.project_brief.deadline,
        acceptance_criteria=[
            item.strip() for item in draft.project_brief.acceptance_criteria if item.strip()
        ],
        constraints=draft.project_brief.constraints,
        responsibilities=draft.project_brief.responsibilities,
    )

    confirmed = [
        ConfirmedRequirement(
            requirement=item.requirement.strip(),
            source_excerpt=item.source_excerpt,
            importance=item.importance,
        )
        for item in draft.confirmed_requirements
    ]

    unclear = [
        UnclearRequirement(
            requirement=item.requirement.strip(),
            source_excerpt=item.source_excerpt,
            issue=item.issue.strip(),
            importance=item.importance,
        )
        for item in draft.unclear_requirements
    ]

    missing = [
        MissingRequirement(
            requirement=item.requirement.strip(),
            source_excerpt=None,
            reason=item.reason.strip(),
            importance=item.importance,
        )
        for item in draft.missing_requirements
    ]

    deliverables = [
        DeliverableItem(
            title=item.title.strip(),
            description=item.description.strip(),
            status="pending",
            origin="ai",
        )
        for item in draft.deliverables
    ]

    questions = [
        ClarificationQuestion(
            question=item.question.strip(),
            priority=item.priority,
            related_requirement=(item.related_requirement.strip() if item.related_requirement else None),
            origin="ai",
        )
        for item in draft.clarification_questions
    ]

    warnings: list[str] = []
    if regeneration_attempted:
        warnings.append(
            "One controlled retry was required to ensure every source excerpt matched verbatim."
        )

    return ProjectBriefOutput(
        project_title=title[:200],
        project_summary=draft.project_summary.strip(),
        original_request=payload.original_request,
        confirmed_requirements=confirmed,
        unclear_requirements=unclear,
        missing_requirements=missing,
        deliverables=deliverables,
        clarification_questions=questions,
        project_brief=brief,
        metadata=AnalysisMetadata(
            provider=provider.provider_name,
            model=provider.model_name or "unknown",
            prompt_version=PROMPT_VERSION,
            excerpt_validation_passed=True,
            regeneration_attempted=regeneration_attempted,
            warnings=warnings,
        ),
    )


async def analyze_project_request(
    payload: ProjectRequestInput,
    provider: RequirementAnalysisProvider,
) -> ProjectBriefOutput:
    """Run real LLM analysis with strict verbatim source-excerpt verification and 1 retry."""
    draft = await provider.analyze_request(payload)
    report = validate_analysis_excerpts(draft, payload.original_request)
    regeneration_attempted = False

    if not report.is_valid:
        regeneration_attempted = True
        logger.warning(
            "Source excerpt validation failed on initial attempt (issues=%d, provider=%s, model=%s); attempting 1 retry",
            len(report.issues),
            provider.provider_name,
            provider.model_name,
        )
        feedback = report.format_feedback()
        draft = await provider.analyze_request(payload, correction_feedback=feedback)
        report = validate_analysis_excerpts(draft, payload.original_request)

        if not report.is_valid:
            logger.error(
                "Source excerpt validation failed after retry (issues=%d, provider=%s, model=%s)",
                len(report.issues),
                provider.provider_name,
                provider.model_name,
            )
            raise SourceExcerptValidationError(
                "The AI response failed verbatim source excerpt validation after one retry. "
                "No unverified requirements were accepted. Please try again."
            )

    try:
        return _assemble_output(
            payload=payload,
            draft=draft,
            provider=provider,
            regeneration_attempted=regeneration_attempted,
        )
    except ValidationError as exc:
        logger.warning("Final ProjectBriefOutput validation failed (type=%s)", type(exc).__name__)
        raise AIProviderInvalidResponseError(
            "The AI response did not satisfy BriefReady's output validation rules."
        ) from exc
