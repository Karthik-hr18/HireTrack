
"""Reusable Cloudflare Workers AI text generation service."""

import asyncio
import logging

from app.ai.llm_client import (
    CloudflareRequestError,
    get_cloudflare_client,
    run_with_retries,
)
from app.core.config import TEXT_MODEL


logger = logging.getLogger(__name__)


class AIProviderError(Exception):
    """Raised when the configured AI provider fails to generate a response."""


async def generate_text(
    prompt: str,
    temperature: float = 0.2,
    max_output_tokens: int = 2048,
) -> str:
    """
    Generate text using the configured Cloudflare Workers AI model.

    Args:
        prompt: Instructions or input text sent to the model.
        temperature: Controls response randomness.
        max_output_tokens: Maximum number of generated tokens.

    Returns:
        Generated text as a string.

    Raises:
        ValueError: If the prompt is empty.
        AIProviderError: If the provider fails to generate a response.
    """

    if not prompt or not prompt.strip():
        raise ValueError("Prompt cannot be empty.")

    client = get_cloudflare_client()

    try:
        response = await asyncio.to_thread(
            run_with_retries,
            lambda: client.chat.completions.create(
                model=TEXT_MODEL,
                messages=[{"role": "user", "content": prompt}],
                temperature=temperature,
                max_tokens=max_output_tokens,
            ),
        )

        generated_text = (
            response.choices[0].message.content
            if response.choices
            else None
        )

        if not isinstance(generated_text, str) or not generated_text.strip():
            raise AIProviderError(
                "Cloudflare Workers AI returned an invalid or empty text response."
            )

        return generated_text.strip()

    except AIProviderError:
        raise

    except CloudflareRequestError as exc:
        logger.error("Cloudflare Workers AI text generation failed: %s", exc)
        raise AIProviderError(str(exc)) from None

    except Exception as exc:
        logger.error(
            "Cloudflare Workers AI text generation failed (%s).",
            type(exc).__name__,
        )

        raise AIProviderError(
            "Unable to generate a response from Cloudflare Workers AI."
        ) from None
