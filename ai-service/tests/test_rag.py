import asyncio
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

from app.ai.llm_service import generate_text
from app.core.config import EMBEDDING_DIMENSIONS, EMBEDDING_MODEL, TEXT_MODEL
from app.services.rag_service import (
    embed_text,
    embed_texts_batch,
    generate_grounded_answer,
)


@patch("app.services.rag_service._get_client")
def test_embed_text_returns_384_dimensional_vector(mock_get_client):
    vector = [0.1] * EMBEDDING_DIMENSIONS
    mock_client = MagicMock()
    mock_client.embeddings.create.return_value = SimpleNamespace(
        data=[SimpleNamespace(embedding=vector)]
    )
    mock_get_client.return_value = mock_client

    result = embed_text("How many interview rounds are there?")

    assert result == vector
    assert len(result) == EMBEDDING_DIMENSIONS
    mock_client.embeddings.create.assert_called_once_with(
        model=EMBEDDING_MODEL,
        input="How many interview rounds are there?",
    )


@patch("app.services.rag_service._get_client")
def test_embed_text_rejects_unexpected_dimensions(mock_get_client):
    mock_client = MagicMock()
    mock_client.embeddings.create.return_value = SimpleNamespace(
        data=[SimpleNamespace(embedding=[0.1, 0.2, 0.3])]
    )
    mock_get_client.return_value = mock_client

    with pytest.raises(ValueError, match="384 dimensions"):
        embed_text("A query")


@patch("app.services.rag_service._get_client")
def test_embed_texts_batch_uses_same_model_for_each_chunk(mock_get_client):
    vectors = [[0.1] * EMBEDDING_DIMENSIONS, [0.2] * EMBEDDING_DIMENSIONS]
    mock_client = MagicMock()
    mock_client.embeddings.create.return_value = SimpleNamespace(
        data=[SimpleNamespace(embedding=vector) for vector in vectors]
    )
    mock_get_client.return_value = mock_client

    result = embed_texts_batch(["chunk one", "chunk two"])

    assert result == vectors
    assert all(len(vector) == EMBEDDING_DIMENSIONS for vector in result)
    mock_client.embeddings.create.assert_called_once_with(
        model=EMBEDDING_MODEL,
        input=["chunk one", "chunk two"],
    )


def test_generate_grounded_answer_returns_fallback_when_no_chunks():
    result = generate_grounded_answer("What is the secret password?", [])

    assert "don't have that specific information" in result["answer"].lower()
    assert result["citations"] == []


@patch("app.services.rag_service._get_client")
def test_generate_grounded_answer_includes_citations(mock_get_client):
    mock_client = MagicMock()
    mock_client.chat.completions.create.return_value = SimpleNamespace(
        choices=[
            SimpleNamespace(
                message=SimpleNamespace(
                    content="Our hiring process has four stages [Candidate Hiring FAQ, p. 2]."
                )
            )
        ]
    )
    mock_get_client.return_value = mock_client

    chunks = [
        {
            "sourceTitle": "Candidate Hiring FAQ",
            "pageNumber": 2,
            "text": "Our standard hiring process consists of four stages.",
        }
    ]
    result = generate_grounded_answer("How many stages are there?", chunks)

    assert "four stages" in result["answer"]
    assert len(result["citations"]) == 1
    assert result["citations"][0]["sourceTitle"] == "Candidate Hiring FAQ"
    assert result["citations"][0]["pageNumber"] == 2
    mock_client.chat.completions.create.assert_called_once()
    assert mock_client.chat.completions.create.call_args.kwargs["model"] == TEXT_MODEL


@patch("app.ai.llm_service.get_cloudflare_client")
def test_generate_text_uses_cloudflare_chat_completions(mock_get_client):
    mock_client = MagicMock()
    mock_client.chat.completions.create.return_value = SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content="Generated text"))]
    )
    mock_get_client.return_value = mock_client

    result = asyncio.run(
        generate_text("Summarize this text.", temperature=0.1, max_output_tokens=128)
    )

    assert result == "Generated text"
    mock_client.chat.completions.create.assert_called_once_with(
        model=TEXT_MODEL,
        messages=[{"role": "user", "content": "Summarize this text."}],
        temperature=0.1,
        max_tokens=128,
    )


@pytest.mark.parametrize("status_code", [429, 503])
def test_transient_provider_error_is_retried_with_a_bound(
    monkeypatch,
    status_code: int,
):
    from httpx import Request, Response
    from openai import APIStatusError

    from app.ai.llm_client import run_with_retries

    monkeypatch.setattr("app.ai.llm_client.time.sleep", lambda delay: None)
    request = Request("POST", "https://example.test/ai/v1/chat/completions")
    temporary_error = APIStatusError(
        "temporary",
        response=Response(status_code, request=request),
        body={"error": {"message": "temporary"}},
    )
    calls = 0

    def request_once():
        nonlocal calls
        calls += 1
        if calls < 3:
            raise temporary_error
        return "ok"

    assert run_with_retries(request_once) == "ok"
    assert calls == 3


@pytest.mark.parametrize("status_code", [401, 403, 404])
def test_auth_permission_and_model_errors_are_not_retried(
    monkeypatch,
    status_code: int,
):
    from httpx import Request, Response
    from openai import APIStatusError

    from app.ai.llm_client import CloudflareRequestError, run_with_retries

    monkeypatch.setattr("app.ai.llm_client.time.sleep", lambda delay: None)
    request = Request("POST", "https://example.test/ai/v1/chat/completions")
    provider_error = APIStatusError(
        "provider error",
        response=Response(status_code, request=request),
        body={"error": {"message": "provider error"}},
    )
    calls = 0

    def request_once():
        nonlocal calls
        calls += 1
        raise provider_error

    with pytest.raises(CloudflareRequestError, match=f"HTTP {status_code}"):
        run_with_retries(request_once)
    assert calls == 1


def test_network_errors_retry_only_a_bounded_number_of_times(monkeypatch):
    from httpx import Request
    from openai import APIConnectionError

    from app.ai.llm_client import CloudflareRequestError, run_with_retries

    monkeypatch.setattr("app.ai.llm_client.time.sleep", lambda delay: None)
    request = Request("POST", "https://example.test/ai/v1/embeddings")
    network_error = APIConnectionError(request=request)
    calls = 0

    def request_once():
        nonlocal calls
        calls += 1
        raise network_error

    with pytest.raises(CloudflareRequestError, match="temporary network errors"):
        run_with_retries(request_once)
    assert calls == 3


def test_exhausted_quota_is_not_retried(monkeypatch):
    from httpx import Request, Response
    from openai import APIStatusError

    from app.ai.llm_client import CloudflareRequestError, run_with_retries

    monkeypatch.setattr("app.ai.llm_client.time.sleep", lambda delay: None)
    request = Request("POST", "https://example.test/ai/v1/embeddings")
    quota_error = APIStatusError(
        "quota",
        response=Response(429, request=request),
        body={"error": {"code": "insufficient_quota", "message": "daily quota"}},
    )
    calls = 0

    def request_once():
        nonlocal calls
        calls += 1
        raise quota_error

    with pytest.raises(CloudflareRequestError, match="quota is exhausted"):
        run_with_retries(request_once)
    assert calls == 1
