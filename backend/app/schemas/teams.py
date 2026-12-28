"""Strict Pydantic v2 schemas for Freelancer Teams, Collaboration & Private Chat."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


def _opt_https_url(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if not cleaned.lower().startswith("https://"):
        raise ValueError("URL must start with https://")
    if len(cleaned) > 500:
        raise ValueError("URL is too long.")
    return cleaned


def _clean_str_list(values: list[str], max_items: int = 20, max_len: int = 80) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for raw in values[:max_items]:
        s = str(raw).strip()[:max_len]
        if s and s.lower() not in seen:
            seen.add(s.lower())
            out.append(s)
    return out


class TeamCreateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(..., min_length=2, max_length=120)
    description: str = Field(default="", max_length=3000)
    public_intro: str = Field(default="", max_length=1500)
    logo_url: str | None = None
    primary_categories: list[str] = Field(default_factory=list, max_length=12)
    specializations: list[str] = Field(default_factory=list, max_length=20)
    skills: list[str] = Field(default_factory=list, max_length=30)
    expertise_areas: list[str] = Field(default_factory=list, max_length=20)
    preferred_project_categories: list[str] = Field(default_factory=list, max_length=12)
    is_public: bool = True

    @field_validator("name")
    @classmethod
    def check_name(cls, v: str) -> str:
        s = v.strip()
        if len(s) < 2:
            raise ValueError("Team name must be at least 2 characters.")
        return s

    @field_validator("logo_url")
    @classmethod
    def check_logo(cls, v: str | None) -> str | None:
        return _opt_https_url(v)

    @field_validator(
        "primary_categories",
        "specializations",
        "skills",
        "expertise_areas",
        "preferred_project_categories",
    )
    @classmethod
    def clean_lists(cls, v: list[str]) -> list[str]:
        return _clean_str_list(v)


class TeamUpdateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=3000)
    public_intro: str | None = Field(default=None, max_length=1500)
    logo_url: str | None = None
    primary_categories: list[str] | None = None
    specializations: list[str] | None = None
    skills: list[str] | None = None
    expertise_areas: list[str] | None = None
    preferred_project_categories: list[str] | None = None
    availability_status: Literal["AVAILABLE", "LIMITED", "UNAVAILABLE"] | None = None
    is_public: bool | None = None

    @field_validator("logo_url")
    @classmethod
    def check_logo(cls, v: str | None) -> str | None:
        return _opt_https_url(v)


class TeamArchiveInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Literal["ARCHIVE", "DELETE"] = "ARCHIVE"


class TeamInviteInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    invited_user_id: UUID
    message: str = Field(default="", max_length=600)


class DecisionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["ACCEPTED", "DECLINED"]
    note: str = Field(default="", max_length=500)


class MemberRemoveInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(default="", max_length=500)


class LeadershipTransferRequestInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    to_user_id: UUID
    note: str = Field(default="", max_length=600)


class TeamProjectOfferInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    team_id: UUID
    note: str = Field(default="", max_length=1000)


class TeamRosterProposalInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["PROPOSE", "DECLINE"]
    member_ids: list[UUID] = Field(default_factory=list, max_length=25)
    role_labels: dict[str, str] = Field(default_factory=dict)
    note: str = Field(default="", max_length=1000)

    @field_validator("role_labels")
    @classmethod
    def clean_labels(cls, v: dict[str, str]) -> dict[str, str]:
        return {str(k)[:64]: str(val).strip()[:120] for k, val in list(v.items())[:25]}


class TeamTaskCreateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=2, max_length=200)
    description: str = Field(default="", max_length=2000)
    assigned_to_user_id: UUID | None = None
    priority: Literal["LOW", "MEDIUM", "HIGH"] = "MEDIUM"
    due_date: str | None = Field(default=None, max_length=10)


class TeamTaskUpdateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    assigned_to_user_id: UUID | None = None
    priority: Literal["LOW", "MEDIUM", "HIGH"] | None = None
    status: Literal[
        "TODO", "IN_PROGRESS", "SUBMITTED_TO_LEADER", "CHANGES_REQUESTED", "APPROVED"
    ] | None = None
    due_date: str | None = Field(default=None, max_length=10)
    submission_note: str | None = Field(default=None, max_length=2000)
    submission_url: str | None = None
    leader_review_note: str | None = Field(default=None, max_length=1000)

    @field_validator("submission_url")
    @classmethod
    def check_url(cls, v: str | None) -> str | None:
        return _opt_https_url(v)


class TeamMessageInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    body: str = Field(..., min_length=1, max_length=4000)
    assignment_id: UUID | None = None

    @field_validator("body")
    @classmethod
    def check_body(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("Message cannot be empty.")
        return s


class TeamClientMessageInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    body: str = Field(..., min_length=1, max_length=4000)

    @field_validator("body")
    @classmethod
    def check_body(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("Message cannot be empty.")
        return s


class TeamDeliverableCreateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=2, max_length=200)
    summary: str = Field(default="", max_length=3000)
    delivery_url: str | None = None

    @field_validator("delivery_url")
    @classmethod
    def check_url(cls, v: str | None) -> str | None:
        return _opt_https_url(v)


class TeamDeliverableReviewInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["APPROVED", "REVISION_REQUESTED"]
    client_feedback: str = Field(default="", max_length=2000)
