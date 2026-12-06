import httpx
import pytest

from fastapi.testclient import TestClient
from openai import OpenAI
from pydantic import SecretStr, ValidationError

from app.ai import llm_client
from app.ai.interview_service import InterviewGuide, InterviewSummary
from app.ai.job_analyzer import JobAnalysis
from app.api.routes import internal
from app.core.config import (
    EMBEDDING_DIMENSIONS,
    EMBEDDING_MODEL,
    TEXT_MODEL,
    Settings,
    get_settings,
)
from app.main import app


@pytest.fixture
def configured_client(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "test-account-id")
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "test-cloudflare-token")
    monkeypatch.setenv("INTERNAL_SERVICE_TOKEN", "test-internal-token")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    get_settings.cache_clear()

    with TestClient(app) as client:
        yield client

    get_settings.cache_clear()


def test_health_endpoint_is_public_and_returns_success(configured_client: TestClient) -> None:
    response = configured_client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_internal_endpoint_rejects_missing_or_incorrect_token(
    configured_client: TestClient,
) -> None:
    assert configured_client.get("/internal/ping").status_code == 401
    assert configured_client.get(
        "/internal/ping",
        headers={"X-Internal-Service-Token": "incorrect"},
    ).status_code == 401


def test_internal_endpoint_accepts_configured_token(
    configured_client: TestClient,
) -> None:
    response = configured_client.get(
        "/internal/ping",
        headers={"X-Internal-Service-Token": "test-internal-token"},
    )

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_interview_guide_endpoint_is_protected_and_unwraps_response(
    configured_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    guide = InterviewGuide.model_validate(
        {
            "questions": [
                {
                    "id": f"q{index}",
                    "competency": "Technical & Problem Solving",
                    "question": f"Question {index}?",
                    "targetReason": "Assess relevant experience",
                    "rubricCues": {
                        "weak_1": "Weak",
                        "meetsBar_3": "Adequate",
                        "exceptional_5": "Strong",
                    },
                }
                for index in range(1, 5)
            ],
            "focusAreas": ["API design"],
            "generatedAt": "2026-12-06T00:00:00Z",
        }
    )

    async def fake_generate_guide(**_kwargs: object) -> InterviewGuide:
        return guide

    monkeypatch.setattr(internal, "generate_interview_guide", fake_generate_guide)
    body = {"jobData": {"title": "Engineer"}, "resumeData": {"skills": ["Python"]}}

    assert configured_client.post(
        "/internal/interview/generate-guide", json=body
    ).status_code == 401
    response = configured_client.post(
        "/internal/interview/generate-guide",
        headers={"X-Internal-Service-Token": "test-internal-token"},
        json=body,
    )

    assert response.status_code == 200
    assert set(response.json()) == {"guide"}
    assert len(response.json()["guide"]["questions"]) == 4


def test_interview_summary_endpoint_filters_legacy_scorecard_fields(
    configured_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    received: dict[str, object] = {}
    summary = InterviewSummary.model_validate(
        {
            "executiveSummary": "Relevant evidence supports the recommendation.",
            "keyStrengths": ["Problem solving"],
            "risksAndGaps": [],
            "recommendedDecision": "hire",
            "decisionRationale": "Submitted scores meet the role criteria.",
            "generatedAt": "2026-12-06T00:00:00Z",
        }
    )

    async def fake_generate_summary(**kwargs: object) -> InterviewSummary:
        received.update(kwargs)
        return summary

    monkeypatch.setattr(internal, "generate_interview_summary", fake_generate_summary)
    response = configured_client.post(
        "/internal/interview/summarize",
        headers={"X-Internal-Service-Token": "test-internal-token"},
        json={
            "jobData": {"title": "Engineer"},
            "resumeData": {},
            "scorecards": [
                {
                    "stageName": "Technical Interview",
                    "overallRecommendation": "hire",
                    "criteriaRatings": [{"criterion": "Problem solving", "score": 4}],
                    "overallNotes": "Provided detailed and relevant examples.",
                    "comments": "LEGACY_RAW_COMMENT",
                    "reviewerId": "LEGACY_RAW_REVIEWER",
                    "ratings": {"legacy": 1},
                }
            ],
        },
    )

    assert response.status_code == 200
    assert set(response.json()) == {"summary"}
    card = received["scorecards"][0]
    assert set(card.model_dump()) == {
        "stageName",
        "overallRecommendation",
        "criteriaRatings",
        "questionResponses",
        "overallNotes",
        "concernsOrGaps",
    }


def test_rag_embedding_endpoint_returns_embedding(
    configured_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(internal, "embed_text", lambda text: [0.1] * 384)

    response = configured_client.post(
        "/internal/rag/embed",
        headers={"X-Internal-Service-Token": "test-internal-token"},
        json={"text": "Hiring process"},
    )

    assert response.status_code == 200
    assert response.json() == {"embedding": [0.1] * 384}


def test_rag_answer_endpoint_returns_grounded_answer(
    configured_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        internal,
        "generate_grounded_answer",
        lambda question, chunks: {
            "answer": "Apply through the careers page.",
            "citations": [
                {
                    "sourceTitle": "Hiring Guide",
                    "pageNumber": 1,
                    "snippet": "Applications are submitted online.",
                }
            ],
        },
    )

    response = configured_client.post(
        "/internal/rag/answer",
        headers={"X-Internal-Service-Token": "test-internal-token"},
        json={
            "question": "How do I apply?",
            "chunks": [
                {
                    "sourceTitle": "Hiring Guide",
                    "pageNumber": 1,
                    "text": "Applications are submitted online.",
                }
            ],
        },
    )

    assert response.status_code == 200
    assert response.json() == {
        "answer": "Apply through the careers page.",
        "citations": [
            {
                "sourceTitle": "Hiring Guide",
                "pageNumber": 1,
                "snippet": "Applications are submitted online.",
            }
        ],
    }


def test_job_analysis_endpoint_accepts_job_details(
    configured_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    received: dict[str, object] = {}

    async def fake_analyze_job(**kwargs: object) -> JobAnalysis:
        received.update(kwargs)
        return JobAnalysis()

    monkeypatch.setattr(internal, "analyze_job", fake_analyze_job)

    response = configured_client.post(
        "/internal/job/analyze",
        headers={"X-Internal-Service-Token": "test-internal-token"},
        json={
            "title": "Software Engineer",
            "description": "Build software",
            "requirements": "Python",
            "minExperience": 1,
            "maxExperience": 5,
        },
    )

    assert response.status_code == 200
    assert received == {
        "title": "Software Engineer",
        "description": "Build software",
        "requirements": "Python",
        "min_experience": 1,
        "max_experience": 5,
    }
    assert response.json()["modelVersion"] == TEXT_MODEL


def test_settings_require_nonblank_credentials() -> None:
    with pytest.raises(ValidationError) as error:
        Settings(
            _env_file=None,
            cloudflare_account_id=" ",
            cloudflare_api_token=SecretStr(" "),
            internal_service_token=SecretStr(" "),
        )

    assert len(error.value.errors()) == 3


def test_settings_validation_does_not_expose_secret_values() -> None:
    settings = Settings(
        _env_file=None,
        cloudflare_account_id="test-account-id",
        cloudflare_api_token=SecretStr("test-cloudflare-token"),
        internal_service_token=SecretStr("test-internal-token"),
    )

    assert settings.cloudflare_base_url == (
        "https://api.cloudflare.com/client/v4/accounts/test-account-id/ai/v1"
    )
    assert "test-cloudflare-token" not in repr(settings)
    assert "test-internal-token" not in repr(settings)


def test_workers_ai_models_and_embedding_dimension_are_fixed() -> None:
    assert TEXT_MODEL == "@cf/meta/llama-4-scout-17b-16e-instruct"
    assert EMBEDDING_MODEL == "@cf/baai/bge-small-en-v1.5"
    assert EMBEDDING_DIMENSIONS == 384


def test_openai_sdk_uses_cloudflare_bearer_auth_and_account_endpoint(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "test-account-id")
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "test-cloudflare-token")
    monkeypatch.setenv("INTERNAL_SERVICE_TOKEN", "test-internal-token")
    get_settings.cache_clear()
    llm_client.get_cloudflare_client.cache_clear()
    captured: dict[str, str] = {}

    def handle_request(request: httpx.Request) -> httpx.Response:
        captured["authorization"] = request.headers["authorization"]
        captured["url"] = str(request.url)
        return httpx.Response(
            200,
            request=request,
            json={
                "id": "test-response",
                "object": "chat.completion",
                "created": 1,
                "model": TEXT_MODEL,
                "choices": [
                    {
                        "index": 0,
                        "message": {"role": "assistant", "content": "ok"},
                        "finish_reason": "stop",
                    }
                ],
            },
        )

    http_client = httpx.Client(transport=httpx.MockTransport(handle_request))
    sdk_openai = OpenAI
    monkeypatch.setattr(
        llm_client,
        "OpenAI",
        lambda **kwargs: sdk_openai(http_client=http_client, **kwargs),
    )

    try:
        client = llm_client.get_cloudflare_client()
        response = client.chat.completions.create(
            model=TEXT_MODEL,
            messages=[{"role": "user", "content": "test"}],
        )
        assert response.choices[0].message.content == "ok"
        assert captured["authorization"] == "Bearer test-cloudflare-token"
        assert captured["url"] == (
            "https://api.cloudflare.com/client/v4/accounts/"
            "test-account-id/ai/v1/chat/completions"
        )
        client.close()
    finally:
        llm_client.get_cloudflare_client.cache_clear()
        get_settings.cache_clear()
        http_client.close()
