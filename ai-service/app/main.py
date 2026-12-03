"""FastAPI application entry point."""

from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI

from app.ai.llm_client import get_cloudflare_client
from app.api.routes import health, internal
from app.core.config import get_settings
from app.core.logging import configure_logging


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Validate configuration and initialize the reusable SDK client on startup."""
    configure_logging()
    get_settings()
    get_cloudflare_client()
    yield


app = FastAPI(
    title="HireTrack AI Service",
    version="0.1.0",
    lifespan=lifespan,
)

app.include_router(health.router)
app.include_router(internal.router)
