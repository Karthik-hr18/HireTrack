"""Reusable Cloudflare Workers AI OpenAI-compatible client."""

from functools import lru_cache
import logging
import random
import time
from collections.abc import Callable
from typing import TypeVar

from openai import APIConnectionError, APIStatusError, OpenAI

from app.core.config import get_settings

logger = logging.getLogger(__name__)
T = TypeVar("T")
MAX_ATTEMPTS = 3
RETRYABLE_STATUSES = {408, 409, 429, 500, 502, 503, 504}


class CloudflareRequestError(RuntimeError):
    """Sanitized provider error that never includes request credentials or content."""


def _is_exhausted_quota(error: APIStatusError) -> bool:
    body = error.body
    if not isinstance(body, dict):
        return False

    error_details = [body.get("error"), body.get("errors")]
    error_text_parts = []
    for details in error_details:
        entries = details if isinstance(details, list) else [details]
        for entry in entries:
            if isinstance(entry, dict):
                error_text_parts.extend(
                    str(entry.get(key, "")).lower()
                    for key in ("code", "type", "message")
                )
            elif isinstance(entry, str):
                error_text_parts.append(entry.lower())
    error_text = " ".join(error_text_parts)
    return any(
        marker in error_text
        for marker in (
            "insufficient_quota",
            "quota_exceeded",
            "daily quota",
            "daily limit",
            "monthly quota",
            "quota limit",
            "quota exhausted",
            "exceeded your quota",
            "daily neuron",
            "neuron limit",
        )
    )


def _retry_delay(attempt: int, error: APIStatusError | None = None) -> float:
    if error is not None:
        retry_after = error.response.headers.get("retry-after")
        if retry_after:
            try:
                return min(max(float(retry_after), 0.0), 5.0)
            except ValueError:
                pass
    return min(0.5 * (2**attempt), 2.0) + random.uniform(0.0, 0.25)


def run_with_retries(operation: Callable[[], T]) -> T:
    """Retry transient provider failures at most twice after the initial request."""
    for attempt in range(MAX_ATTEMPTS):
        try:
            return operation()
        except APIConnectionError:
            if attempt == MAX_ATTEMPTS - 1:
                raise CloudflareRequestError(
                    "Cloudflare Workers AI request failed after temporary network errors."
                ) from None
            logger.warning(
                "Cloudflare Workers AI network request failed; retrying (attempt %s/%s).",
                attempt + 1,
                MAX_ATTEMPTS,
            )
            time.sleep(_retry_delay(attempt))
        except APIStatusError as error:
            status_code = error.status_code
            if status_code == 429 and _is_exhausted_quota(error):
                raise CloudflareRequestError(
                    "Cloudflare Workers AI quota is exhausted (HTTP 429)."
                ) from None

            if status_code not in RETRYABLE_STATUSES:
                raise CloudflareRequestError(
                    f"Cloudflare Workers AI request failed with HTTP {status_code}."
                ) from None

            if attempt == MAX_ATTEMPTS - 1:
                raise CloudflareRequestError(
                    "Cloudflare Workers AI request failed after temporary provider errors."
                ) from None

            logger.warning(
                "Cloudflare Workers AI returned HTTP %s; retrying (attempt %s/%s).",
                status_code,
                attempt + 1,
                MAX_ATTEMPTS,
            )
            time.sleep(_retry_delay(attempt, error))


@lru_cache(maxsize=1)
def get_cloudflare_client() -> OpenAI:
    """Create one SDK client per process without making an API request."""
    settings = get_settings()
    return OpenAI(
        api_key=settings.cloudflare_api_token.get_secret_value(),
        base_url=settings.cloudflare_base_url,
        timeout=45.0,
        max_retries=0,
    )
