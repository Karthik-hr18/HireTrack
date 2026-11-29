"""Resume parsing API routes."""

from fastapi import APIRouter

router = APIRouter(prefix="/resumes", tags=["resume parsing"])
