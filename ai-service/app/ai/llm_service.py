
"""Reusable Gemini text generation service."""

import logging

from google.genai import types

from app.ai.llm_client import get_gemini_client
from app.core.config import get_settings


logger = logging.getLogger(__name__)


class GeminiGenerationError(Exception):
    """Raised when Gemini fails to generate a usable response."""


async def generate_text(
    prompt: str,
    temperature: float = 0.2,
    max_output_tokens: int = 2048,
) -> str:
    """
    Generate text using the configured Gemini model.

    Args:
        prompt: Instructions or input text sent to Gemini.
        temperature: Controls response randomness.
        max_output_tokens: Maximum number of generated tokens.

    Returns:
        Generated text as a string.

    Raises:
        ValueError: If the prompt is empty.
        GeminiGenerationError: If Gemini generation fails.
    """

    if not prompt or not prompt.strip():
        raise ValueError("Prompt cannot be empty.")

    settings = get_settings()
    client = get_gemini_client()

    try:
        response = await client.aio.models.generate_content(
            model=settings.gemini_model,
            contents=prompt,
            config=types.GenerateContentConfig(
                temperature=temperature,
                max_output_tokens=max_output_tokens,
            ),
        )

        generated_text = response.text

        if not generated_text or not generated_text.strip():
            raise GeminiGenerationError(
                "Gemini returned an empty response."
            )

        return generated_text.strip()

    except GeminiGenerationError:
        raise

    except Exception as exc:
        logger.exception("Gemini text generation failed.")

        raise GeminiGenerationError(
            "Unable to generate a response from Gemini."
        ) from exc
