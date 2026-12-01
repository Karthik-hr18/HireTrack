"""Protected internal AI processing endpoints."""

import logging
from app.ai.job_analyzer import analyze_job
from app.ai.matching_service import assess_candidate_match

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel

from app.ai.resume_parser import process_resume
from app.core.config import get_settings
from app.core.security import require_internal_service_token

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/internal",
    tags=["internal"],
    dependencies=[Depends(require_internal_service_token)],
)


class ResumeParseResponse(BaseModel):
    parsedProfile: dict
    modelVersion: str


@router.get("/ping")
def internal_ping() -> dict[str, str]:
    return {"status": "ok"}


@router.post("/resume/parse", response_model=ResumeParseResponse)
async def parse_resume(
    file: UploadFile = File(...),
) -> ResumeParseResponse:

    try:
        file_bytes = await file.read()

        parsed_profile = await process_resume(
            filename=file.filename or "resume.pdf",
            file_bytes=file_bytes,
        )

        settings = get_settings()

        return ResumeParseResponse(
            parsedProfile=parsed_profile.model_dump(),
            modelVersion=settings.gemini_model,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    except Exception as exc:
        logger.exception("Resume parsing failed.")

        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Resume AI processing failed.",
        ) from exc

    finally:
        await file.close()


class JobAnalysisRequest(BaseModel):
    title: str
    description: str
    requirements: str = ""
    minExperience: int
    maxExperience: int


class JobAnalysisResponse(BaseModel):
    analysis: dict
    modelVersion: str


@router.post(
    "/job/analyze",
    response_model=JobAnalysisResponse
)
async def analyze_job_endpoint(
    request: JobAnalysisRequest
) -> JobAnalysisResponse:

    try:
        analysis = await analyze_job(
            title=request.title,
            description=request.description,
            requirements=request.requirements,
            min_experience=request.minExperience,
            max_experience=request.maxExperience
        )

        settings = get_settings()

        return JobAnalysisResponse(
            analysis=analysis.model_dump(),
            modelVersion=settings.gemini_model
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc)
        ) from exc

    except Exception as exc:
        logger.exception("Job analysis failed.")

        raise HTTPException(
            status_code=502,
            detail="AI job analysis failed."
        ) from exc

class CandidateMatchRequest(BaseModel):
    jobTitle: str
    resumeProfile: dict
    jobAnalysis: dict


class CandidateMatchResponse(BaseModel):
    assessment: dict
    modelVersion: str
    promptVersion: str
@router.post("/candidate/match", response_model=CandidateMatchResponse)
async def match_candidate(
    request: CandidateMatchRequest,
):
    try:
        result = await assess_candidate_match(
            resume_profile=request.resumeProfile,
            job_analysis=request.jobAnalysis,
            job_title=request.jobTitle,
        )

        settings = get_settings()

        return CandidateMatchResponse(
            assessment=result.model_dump(),
            modelVersion=settings.gemini_model,
            promptVersion="candidate-matching-v1",
        )

    except ValueError as error:
        raise HTTPException(
            status_code=502,
            detail=str(error),
        ) from error