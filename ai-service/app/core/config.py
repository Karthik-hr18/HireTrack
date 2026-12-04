"""Validated environment configuration."""

from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_FILE = Path(__file__).resolve().parents[2] / ".env"
TEXT_MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct"
EMBEDDING_MODEL = "@cf/baai/bge-small-en-v1.5"
EMBEDDING_DIMENSIONS = 384


class Settings(BaseSettings):
    """Runtime settings loaded from environment variables and ai-service/.env."""

    cloudflare_account_id: str
    cloudflare_api_token: SecretStr
    internal_service_token: SecretStr

    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cloudflare_base_url(self) -> str:
        return (
            "https://api.cloudflare.com/client/v4/accounts/"
            f"{self.cloudflare_account_id}/ai/v1"
        )

    @field_validator("cloudflare_account_id")
    @classmethod
    def validate_account_id(cls, value: str) -> str:
        account_id = value.strip()
        if not account_id:
            raise ValueError("CLOUDFLARE_ACCOUNT_ID must not be blank")
        return account_id

    @field_validator("cloudflare_api_token", "internal_service_token")
    @classmethod
    def validate_secret(cls, value: SecretStr) -> SecretStr:
        if not value.get_secret_value().strip():
            raise ValueError("Secret configuration values must not be blank")
        return value


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return one validated settings instance per process."""
    return Settings()
