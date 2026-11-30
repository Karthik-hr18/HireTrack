"""Dependencies for authenticating internal service calls."""

import hmac
from typing import Annotated

from fastapi import Depends, Header, HTTPException, status

from app.core.config import Settings, get_settings


def require_internal_service_token(
    supplied_token: Annotated[
        str | None,
        Header(alias="X-Internal-Service-Token"),
    ] = None,
    settings: Settings = Depends(get_settings),
) -> None:
    """Reject internal requests unless their token matches the configured secret."""
    expected_token = settings.internal_service_token.get_secret_value()
    if supplied_token is None or not hmac.compare_digest(
        supplied_token.encode("utf-8"),
        expected_token.encode("utf-8"),
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized",
        )
