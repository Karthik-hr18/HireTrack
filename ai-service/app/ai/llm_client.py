"""Reusable Google Gemini client initialization."""

from functools import lru_cache

from google import genai

from app.core.config import get_settings


@lru_cache(maxsize=1)
def get_gemini_client() -> genai.Client:
    """Create one SDK client per process without making an API request."""
    settings = get_settings()
    return genai.Client(api_key=settings.gemini_api_key.get_secret_value())
