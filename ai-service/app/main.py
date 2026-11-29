"""FastAPI application entry point."""

from fastapi import FastAPI

from app.api.routes import (
    candidate_matching,
    health,
    job_analysis,
    resume_parser,
)

app = FastAPI(title="HireTrack AI Service")

app.include_router(health.router)
app.include_router(job_analysis.router, prefix="/api")
app.include_router(resume_parser.router, prefix="/api")
app.include_router(candidate_matching.router, prefix="/api")
