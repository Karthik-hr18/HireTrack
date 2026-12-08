import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config/aiService', () => ({
  getAIServiceConfig: () => ({
    baseUrl: 'https://ai-service.example',
    token: 'test-internal-token',
    timeoutMs: 120000
  })
}));

import {
  generateInterviewGuideWithAI,
  generateInterviewSummaryWithAI
} from '../services/aiClient';

const question = {
  id: 'question-1',
  competency: 'Technical & Problem Solving' as const,
  question: 'How would you debug a slow API?',
  targetReason: 'Assess diagnostic approach.',
  rubricCues: {
    weak_1: 'No structured approach.',
    meetsBar_3: 'Identifies likely bottlenecks.',
    exceptional_5: 'Uses evidence and explains tradeoffs.'
  }
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('interview AI service client', () => {
  it('sends guide inputs to the internal endpoint and validates the response', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      guide: {
        questions: [question, { ...question, id: 'q2' }, { ...question, id: 'q3' }, { ...question, id: 'q4' }],
        focusAreas: ['API reliability'],
        generatedAt: new Date().toISOString()
      }
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const guide = await generateInterviewGuideWithAI({
      jobData: { title: 'Backend Engineer' },
      resumeData: { skills: [{ name: 'Node.js' }] }
    });

    expect(guide.questions).toHaveLength(4);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://ai-service.example/internal/interview/generate-guide'
    );
    expect(fetchMock.mock.calls[0][1].headers['X-Internal-Service-Token']).toBe('test-internal-token');
    expect(timeoutSpy).toHaveBeenCalledWith(150_000);
  });

  it('validates summary response structure before returning it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      summary: {
        executiveSummary: 'Strong API engineering evidence.',
        keyStrengths: ['Node.js'],
        risksAndGaps: [],
        recommendedDecision: 'hire',
        decisionRationale: 'Ratings meet the bar.',
        generatedAt: new Date().toISOString()
      }
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })));

    const summary = await generateInterviewSummaryWithAI({
      jobData: { title: 'Backend Engineer' },
      resumeData: {},
      scorecards: [{ overallRecommendation: 'hire' }]
    });

    expect(summary.recommendedDecision).toBe('hire');
  });

  it('rejects malformed AI service output', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ guide: { questions: [], focusAreas: [], generatedAt: 'now' } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )));

    await expect(generateInterviewGuideWithAI({ jobData: {}, resumeData: {} })).rejects.toThrow();
  });
});
