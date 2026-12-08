import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { Application } from '../models/Application';
import { Job } from '../models/Job';
import { Resume } from '../models/Resume';
import {
  addApplicationInterviewScorecard,
  generateApplicationInterviewGuide,
  generateApplicationInterviewSummary
} from '../controllers/applicationInterviewController';
import {
  generateInterviewGuideWithAI,
  generateInterviewSummaryWithAI
} from '../services/aiClient';

vi.mock('../models/Application', () => ({ Application: { findById: vi.fn() } }));
vi.mock('../models/Job', () => ({ Job: { findById: vi.fn() } }));
vi.mock('../models/Resume', () => ({ Resume: { findById: vi.fn() } }));
vi.mock('../services/aiClient', () => ({
  generateInterviewGuideWithAI: vi.fn(),
  generateInterviewSummaryWithAI: vi.fn()
}));

const applicationId = '507f1f77bcf86cd799439011';
const next: NextFunction = () => {};
const validBody = {
  overallRecommendation: 'hire',
  criteriaRatings: [{ criterion: 'Problem solving', score: 4, evidenceNote: 'Explained tradeoffs.' }],
  questionResponses: [{ questionId: 'q1', score: 4, answerNote: 'Clear answer.' }],
  overallNotes: 'The candidate gave clear and detailed answers.'
};

const makeApplication = () => ({
  _id: applicationId,
  resumeId: '507f1f77bcf86cd799439012',
  job: '507f1f77bcf86cd799439013',
  interviewGuide: null,
  aiInterviewSummary: null,
  aiInterviewSummaryStatus: null as 'PENDING' | 'COMPLETED' | 'FAILED' | null,
  aiInterviewSummaryError: null as string | null,
  scorecards: [] as Array<Record<string, unknown>>,
  save: vi.fn().mockResolvedValue(undefined)
});

const makeResponse = () => {
  const response = {
    statusCode: 0,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    }
  };
  return response;
};

const makeRequest = (overrides: Partial<Request> = {}) => ({
  params: { id: applicationId },
  query: {},
  body: {},
  user: { id: '507f1f77bcf86cd799439014', role: 'recruiter' },
  ...overrides
}) as unknown as Request;

describe('application interview controllers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('generates and caches a guide from job and parsed resume data', async () => {
    const application = makeApplication();
    vi.mocked(Application.findById).mockResolvedValue(application as never);
    vi.mocked(Resume.findById).mockResolvedValue({
      parsingStatus: 'COMPLETED',
      parsedProfile: { skills: [{ name: 'Node.js' }] }
    } as never);
    vi.mocked(Job.findById).mockResolvedValue({
      title: 'Backend Engineer',
      description: 'Build APIs',
      minExperience: 1,
      maxExperience: 4
    } as never);
    vi.mocked(generateInterviewGuideWithAI).mockResolvedValue({
      questions: [],
      focusAreas: [],
      generatedAt: new Date().toISOString()
    } as never);

    const response = makeResponse();
    await generateApplicationInterviewGuide(makeRequest(), response as unknown as Response, next);

    expect(generateInterviewGuideWithAI).toHaveBeenCalledWith(expect.objectContaining({
      jobData: expect.objectContaining({ title: 'Backend Engineer' }),
      resumeData: { skills: [{ name: 'Node.js' }] }
    }));
    expect(application.save).toHaveBeenCalledOnce();
    expect(response.statusCode).toBe(200);
  });

  it('rejects invalid scorecards before saving them', async () => {
    const application = makeApplication();
    vi.mocked(Application.findById).mockResolvedValue(application as never);

    const response = makeResponse();
    await addApplicationInterviewScorecard(
      makeRequest({ body: { ...validBody, criteriaRatings: [] } }),
      response as unknown as Response,
      next
    );

    expect(response.statusCode).toBe(400);
    expect(application.save).not.toHaveBeenCalled();
  });

  it('stores a valid structured scorecard on the application', async () => {
    const application = makeApplication();
    vi.mocked(Application.findById).mockResolvedValue(application as never);
    vi.mocked(Resume.findById).mockResolvedValue({
      parsingStatus: 'COMPLETED',
      parsedProfile: { skills: [{ name: 'Node.js' }] }
    } as never);
    vi.mocked(Job.findById).mockResolvedValue({
      title: 'Backend Engineer',
      description: 'Build APIs',
      minExperience: 1,
      maxExperience: 4
    } as never);
    vi.mocked(generateInterviewSummaryWithAI).mockResolvedValue({
      executiveSummary: 'The candidate demonstrated relevant experience.',
      keyStrengths: ['Problem solving'],
      risksAndGaps: [],
      recommendedDecision: 'hire',
      decisionRationale: 'The interview evidence supports a hire.',
      generatedAt: new Date().toISOString()
    });

    const response = makeResponse();
    await addApplicationInterviewScorecard(
      makeRequest({ body: validBody }),
      response as unknown as Response,
      next
    );

    expect(application.scorecards).toHaveLength(1);
    expect(application.scorecards[0]).toMatchObject({
      overallRecommendation: 'hire',
      questionResponses: [{ questionId: 'q1', score: 4 }]
    });
    expect(generateInterviewSummaryWithAI).toHaveBeenCalledOnce();
    expect(application.aiInterviewSummaryStatus).toBe('COMPLETED');
    expect(application.save).toHaveBeenCalledTimes(2);
    expect(response.statusCode).toBe(201);
    expect(response.body).toMatchObject({ summaryGenerated: true });
  });

  it('requires a saved scorecard before requesting a summary', async () => {
    const application = makeApplication();
    vi.mocked(Application.findById).mockResolvedValue(application as never);

    const response = makeResponse();
    await generateApplicationInterviewSummary(makeRequest(), response as unknown as Response, next);

    expect(response.statusCode).toBe(400);
    expect(generateInterviewSummaryWithAI).not.toHaveBeenCalled();
  });
});
