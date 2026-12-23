"""Deterministic exact source-excerpt validation for BriefReady."""

from __future__ import annotations

from dataclasses import dataclass, field

from app.schemas.brief import AIAnalysisDraft


@dataclass(frozen=True)
class ExcerptValidationIssue:
    """Single source-excerpt validation failure."""

    bucket: str
    index: int
    requirement: str
    excerpt: str | None
    reason: str


@dataclass
class ExcerptValidationReport:
    """Aggregated outcome of validating every excerpt against original_request."""

    issues: list[ExcerptValidationIssue] = field(default_factory=list)

    @property
    def is_valid(self) -> bool:
        return len(self.issues) == 0

    def format_feedback(self) -> str:
        """Build targeted correction feedback for a single controlled retry."""
        lines = [
            "Your previous JSON failed strict source_excerpt verification against the exact original client request.",
            "Fix every listed issue without paraphrasing, correcting grammar, or inventing quotes:",
        ]
        for issue in self.issues:
            if issue.bucket == "missing_requirements":
                lines.append(
                    f"- missing_requirements[{issue.index}] ({issue.requirement}): {issue.reason}. Set source_excerpt to null."
                )
            else:
                lines.append(
                    f"- {issue.bucket}[{issue.index}] ({issue.requirement}): {issue.reason}. "
                    f"Copy an EXACT character-for-character substring from the client request, "
                    f"or move the item to missing_requirements with source_excerpt=null if it was not stated."
                )
        return "\n".join(lines)


def is_exact_substring(excerpt: str | None, original_request: str) -> bool:
    """Return True strictly when excerpt is non-blank and appears verbatim in original_request."""
    if not excerpt or not excerpt.strip():
        return False
    return excerpt in original_request


def validate_analysis_excerpts(
    draft: AIAnalysisDraft,
    original_request: str,
) -> ExcerptValidationReport:
    """Verify verbatim source excerpts for CONFIRMED/UNCLEAR and null excerpts for MISSING."""
    issues: list[ExcerptValidationIssue] = []

    for idx, item in enumerate(draft.confirmed_requirements):
        if not is_exact_substring(item.source_excerpt, original_request):
            issues.append(
                ExcerptValidationIssue(
                    bucket="confirmed_requirements",
                    index=idx,
                    requirement=item.requirement,
                    excerpt=item.source_excerpt,
                    reason="source_excerpt is empty or not an exact verbatim substring of original_request",
                )
            )

    for idx, item in enumerate(draft.unclear_requirements):
        if not is_exact_substring(item.source_excerpt, original_request):
            issues.append(
                ExcerptValidationIssue(
                    bucket="unclear_requirements",
                    index=idx,
                    requirement=item.requirement,
                    excerpt=item.source_excerpt,
                    reason="source_excerpt is empty or not an exact verbatim substring of original_request",
                )
            )

    for idx, item in enumerate(draft.missing_requirements):
        if item.source_excerpt is not None and item.source_excerpt.strip():
            issues.append(
                ExcerptValidationIssue(
                    bucket="missing_requirements",
                    index=idx,
                    requirement=item.requirement,
                    excerpt=item.source_excerpt,
                    reason="missing_requirements must not contain a source_excerpt",
                )
            )

    return ExcerptValidationReport(issues=issues)
