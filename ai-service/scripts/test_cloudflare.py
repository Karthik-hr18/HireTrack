
"""Manually test Cloudflare Workers AI text generation."""

import asyncio
import sys
from pathlib import Path

AI_SERVICE_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AI_SERVICE_ROOT))

from app.ai.llm_service import generate_text
from app.services.rag_service import embed_text


async def main():

    prompt = """
    You are a technical assistant.

    Explain the difference between SQL and NoSQL databases.

    Give exactly three bullet points.
    Keep the explanation simple and technically accurate.
    """

    print("Sending prompt to Cloudflare Workers AI...\n")

    try:
        response = await generate_text(
            prompt=prompt,
            temperature=0.2,
            max_output_tokens=500,
        )

        print("Cloudflare Workers AI response:\n")
        print(response)
        vector = embed_text("HireTrack hiring guide embedding smoke test.")
        print(f"Embedding model returned {len(vector)} dimensions.")

    except Exception as exc:
        print(f"Cloudflare Workers AI smoke test failed ({type(exc).__name__}).")
        raise SystemExit(1) from None


if __name__ == "__main__":
    asyncio.run(main())
