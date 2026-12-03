"""Validated environment configuration."""

from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    """Runtime settings loaded from environment variables and ai-service/.env."""

    gemini_api_key: SecretStr
    gemini_model: str
    internal_service_token: SecretStr
    gemini_embedding_model: str = "gemini-embedding-001"

    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("gemini_model")
    @classmethod
    def validate_gemini_model(cls, value: str) -> str:
        model = value.strip()
        if not model:
            raise ValueError("GEMINI_MODEL must not be blank")
        return model

    @field_validator("gemini_api_key", "internal_service_token")
    @classmethod
    def validate_secret(cls, value: SecretStr) -> SecretStr:
        if not value.get_secret_value().strip():
            raise ValueError("Secret configuration values must not be blank")
        return value


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return one validated settings instance per process."""
    return Settings()
