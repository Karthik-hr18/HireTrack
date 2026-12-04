"""Helpers for validating structured output returned by language models."""

import json
from typing import Any


def extract_json_object(text: str) -> dict[str, Any]:
    """Extract the first valid JSON object from a model response."""
    decoder = json.JSONDecoder()
    for start, character in enumerate(text):
        if character != "{":
            continue
        try:
            value, _ = decoder.raw_decode(text, start)
        except json.JSONDecodeError:
            continue
        if isinstance(value, dict):
            return value

    raise ValueError("AI response did not contain a valid JSON object.")
