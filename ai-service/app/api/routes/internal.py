"""Temporary internal route demonstrating service-token authentication."""

from fastapi import APIRouter, Depends

from app.core.security import require_internal_service_token

router = APIRouter(
    prefix="/internal",
    tags=["internal"],
    dependencies=[Depends(require_internal_service_token)],
)


@router.get("/ping")
def internal_ping() -> dict[str, str]:
    """Confirm an authenticated internal request is accepted."""
    return {"status": "ok"}
