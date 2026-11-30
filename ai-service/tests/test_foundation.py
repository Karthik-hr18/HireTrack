import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError

from app.core.config import Settings, get_settings
from app.main import app


@pytest.fixture
def configured_client(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setenv("GEMINI_MODEL", "test-gemini-model")
    monkeypatch.setenv("INTERNAL_SERVICE_TOKEN", "test-internal-token")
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


def test_settings_require_nonblank_credentials() -> None:
    with pytest.raises(ValidationError) as error:
        Settings(
            _env_file=None,
            gemini_api_key=SecretStr(" "),
            gemini_model=" ",
            internal_service_token=SecretStr(" "),
        )

    assert len(error.value.errors()) == 3


def test_settings_validation_does_not_expose_secret_values() -> None:
    settings = Settings(
        _env_file=None,
        gemini_api_key=SecretStr("test-gemini-key"),
        gemini_model="test-model",
        internal_service_token=SecretStr("test-internal-token"),
    )

    assert "test-gemini-key" not in repr(settings)
    assert "test-internal-token" not in repr(settings)
