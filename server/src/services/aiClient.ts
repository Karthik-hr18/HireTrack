import {
  AiInterviewSummary,
  InterviewGuide,
  aiInterviewSummarySchema,
  interviewGuideSchema
} from '@hiretrack/shared';
import { getAIServiceConfig } from '../config/aiService';

interface InterviewAiResponse<T> {
  guide?: T;
  summary?: T;
}

// Allows the AI service's three 45-second provider attempts plus retry delays.
const MIN_INTERVIEW_REQUEST_TIMEOUT_MS = 150_000;

const postInterviewRequest = async <T>(
  path: string,
  payload: Record<string, unknown>,
  resultKey: 'guide' | 'summary',
  schema: { parse: (value: unknown) => T }
): Promise<T> => {
  const config = getAIServiceConfig();
  const timeoutMs = Math.max(config.timeoutMs, MIN_INTERVIEW_REQUEST_TIMEOUT_MS);
  const response = await fetch(`${config.baseUrl}/internal/interview/${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Internal-Service-Token': config.token
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs)
  });

  if (!response.ok) {
    throw new Error(`AI interview service failed (${response.status}).`);
  }

  const result = await response.json() as InterviewAiResponse<unknown>;
  return schema.parse(result[resultKey]);
};

export const generateInterviewGuideWithAI = (data: {
  jobData: Record<string, unknown>;
  resumeData: unknown;
}): Promise<InterviewGuide> => postInterviewRequest(
  'generate-guide',
  data,
  'guide',
  interviewGuideSchema
);

export const generateInterviewSummaryWithAI = (data: {
  jobData: Record<string, unknown>;
  resumeData: unknown;
  scorecards: unknown[];
}): Promise<AiInterviewSummary> => postInterviewRequest(
  'summarize',
  data,
  'summary',
  aiInterviewSummarySchema
);
