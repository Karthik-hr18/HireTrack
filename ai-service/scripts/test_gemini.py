
"""Manually test Gemini text generation."""

import asyncio

from app.ai.llm_service import generate_text


async def main():

    prompt = """
    You are a technical assistant.

    Explain the difference between SQL and NoSQL databases.

    Give exactly three bullet points.
    Keep the explanation simple and technically accurate.
    """

    print("Sending prompt to Gemini...\n")

    try:
        response = await generate_text(
            prompt=prompt,
            temperature=0.2,
            max_output_tokens=500,
        )

        print("Gemini response:\n")
        print(response)

    except Exception as exc:
        print(f"Gemini test failed: {exc}")


if __name__ == "__main__":
    asyncio.run(main())
