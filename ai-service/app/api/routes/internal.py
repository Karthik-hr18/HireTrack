"""Protected internal AI processing endpoints."""

import logging
from app.ai.job_analyzer import analyze_job
from app.ai.matching_service import assess_candidate_match
from app.ai.interview_service import (
    InterviewGuide,
    InterviewSummary,
    SubmittedScorecard,
    generate_interview_guide,
    generate_interview_summary,
)

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel, ConfigDict, Field
from typing import Any

from app.ai.resume_parser import process_resume
from app.core.config import TEXT_MODEL
from app.core.security import require_internal_service_token
from app.services.rag_service import embed_text, generate_grounded_answer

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

        return ResumeParseResponse(
            parsedProfile=parsed_profile.model_dump(),
            modelVersion=TEXT_MODEL,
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

        return JobAnalysisResponse(
            analysis=analysis.model_dump(),
            modelVersion=TEXT_MODEL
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

        return CandidateMatchResponse(
            assessment=result.model_dump(),
            modelVersion=TEXT_MODEL,
            promptVersion="candidate-matching-v1",
        )

    except ValueError as error:
        raise HTTPException(
            status_code=502,
            detail=str(error),
        ) from error


class InterviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    jobData: dict[str, Any]
    resumeData: dict[str, Any]


class InterviewGuideRequest(InterviewRequest):
    pass


class InterviewGuideResponse(BaseModel):
    guide: InterviewGuide


class InterviewSummaryRequest(InterviewRequest):
    scorecards: list[SubmittedScorecard] = Field(min_length=1)


class InterviewSummaryResponse(BaseModel):
    summary: InterviewSummary


@router.post(
    "/interview/generate-guide",
    response_model=InterviewGuideResponse,
)
async def create_interview_guide(
    request: InterviewGuideRequest,
) -> InterviewGuideResponse:
    try:
        guide = await generate_interview_guide(
            job_data=request.jobData,
            resume_data=request.resumeData,
        )
        return InterviewGuideResponse(guide=guide)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Interview guide generation failed.",
        ) from exc
    except Exception as exc:
        logger.exception("Interview guide generation failed.")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Interview guide generation failed.",
        ) from exc


@router.post(
    "/interview/summarize",
    response_model=InterviewSummaryResponse,
)
async def summarize_interview(
    request: InterviewSummaryRequest,
) -> InterviewSummaryResponse:
    try:
        summary = await generate_interview_summary(
            job_data=request.jobData,
            resume_data=request.resumeData,
            scorecards=request.scorecards,
        )
        return InterviewSummaryResponse(summary=summary)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Interview summary generation failed.",
        ) from exc
    except Exception as exc:
        logger.exception("Interview summary generation failed.")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Interview summary generation failed.",
        ) from exc


class EmbedRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=4000)


class EmbedResponse(BaseModel):
    embedding: list[float]


class RagChunkPayload(BaseModel):
    sourceTitle: str
    pageNumber: int
    text: str


class RagAnswerRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=800)
    chunks: list[RagChunkPayload] = Field(default_factory=list)


class RagCitationPayload(BaseModel):
    sourceTitle: str
    pageNumber: int
    snippet: str | None = None


class RagAnswerResponse(BaseModel):
    answer: str
    citations: list[RagCitationPayload] = Field(default_factory=list)


@router.post("/rag/embed", response_model=EmbedResponse)
async def create_rag_embedding(payload: EmbedRequest) -> EmbedResponse:
    vector = embed_text(payload.text)
    return EmbedResponse(embedding=vector)


@router.post("/rag/answer", response_model=RagAnswerResponse)
async def create_rag_answer(payload: RagAnswerRequest) -> RagAnswerResponse:
    result = generate_grounded_answer(
        question=payload.question,
        chunks=[chunk.model_dump() for chunk in payload.chunks],
    )
    return RagAnswerResponse(**result)