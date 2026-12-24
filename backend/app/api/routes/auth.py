"""Authenticated identity inspection route (Phase 4.4)."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.auth import AuthenticatedUser, get_current_user

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


@router.get(
    "/me",
    response_model=AuthenticatedUser,
    summary="Return the verified authenticated user identity",
)
def read_current_user(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> AuthenticatedUser:
    """Return user claims derived strictly from the verified Supabase Bearer JWT."""
    return current_user
