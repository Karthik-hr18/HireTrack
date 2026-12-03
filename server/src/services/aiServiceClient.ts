import { getAIServiceConfig } from '../config/aiService';

export interface ParsedResumeProfile {
  skills: {
    name: string;
    category?: string;
    proficiency?: string;
    yearsOfExperience?: number;
  }[];

  education: {
    institution: string;
    degree?: string;
    fieldOfStudy?: string;
    startDate?: string;
    endDate?: string;
    description?: string;
  }[];

  experience: {
    company: string;
    title: string;
    location?: string;
    startDate?: string;
    endDate?: string;
    description?: string;
    achievements: string[];
  }[];

  projects: {
    name: string;
    description?: string;
    technologies: string[];
    url?: string;
  }[];

  certifications: {
    name: string;
    issuingOrganization?: string;
    issueDate?: string;
    expirationDate?: string;
    credentialId?: string;
    credentialUrl?: string;
  }[];
}

interface ResumeParseResponse {
  parsedProfile: ParsedResumeProfile;
  modelVersion: string;
}

export const parseResumeWithAI = async (
  fileBuffer: Buffer,
  filename: string
): Promise<ResumeParseResponse> => {
  const config = getAIServiceConfig();

  const formData = new FormData();

 const mimeType = filename.toLowerCase().endsWith('.docx')
  ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  : 'application/pdf';

const fileBlob = new Blob(
  [new Uint8Array(fileBuffer)],
  { type: mimeType }
);

  formData.append('file', fileBlob, filename);

  const response = await fetch(
    `${config.baseUrl}/internal/resume/parse`,
    {
      method: 'POST',
      headers: {
        'X-Internal-Service-Token': config.token
      },
      body: formData,
      signal: AbortSignal.timeout(config.timeoutMs)
    }
  );

  if (!response.ok) {
    const errorText = await response.text();

    throw new Error(
      `AI service failed (${response.status}): ${errorText}`
    );
  }

  const result = await response.json() as ResumeParseResponse;

  if (!result.parsedProfile || !result.modelVersion) {
    throw new Error('Invalid response received from AI service.');
  }

  return result;
};

export interface JobAnalysisResult {
  skills: {
    name: string;
    importance: 'HIGH' | 'MEDIUM' | 'LOW';
    evidenceExpected: string;
  }[];
  qualifications: string[];
  experienceRequirements: string[];
}

export interface JobAnalysisResponse {
  analysis: JobAnalysisResult;
  modelVersion: string;
}

export const analyzeJobWithAI = async (job: {
  title: string;
  description: string;
  requirements?: string;
  minExperience: number;
  maxExperience: number;
}): Promise<JobAnalysisResponse> => {
  const config = getAIServiceConfig();

  const response = await fetch(
    `${config.baseUrl}/internal/job/analyze`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Service-Token': config.token
      },
      body: JSON.stringify({
        title: job.title,
        description: job.description,
        requirements: job.requirements || '',
        minExperience: job.minExperience,
        maxExperience: job.maxExperience
      }),
      signal: AbortSignal.timeout(config.timeoutMs)
    }
  );

  if (!response.ok) {
    const errorBody = await response.text();

    throw new Error(
      `AI job analysis failed (${response.status}): ${errorBody}`
    );
  }

  return await response.json() as JobAnalysisResponse;
};

export interface CandidateMatchResult {
  matchedSkills: string[];
  missingEvidence: string[];
  explanation: string;
}

export interface CandidateMatchResponse {
  assessment: CandidateMatchResult;
  modelVersion: string;
  promptVersion: string;
}

export const matchCandidateWithAI = async (data: {
  jobTitle: string;
  resumeProfile: unknown;
  jobAnalysis: unknown;
}): Promise<CandidateMatchResponse> => {
  const config = getAIServiceConfig();

  const response = await fetch(
    `${config.baseUrl}/internal/candidate/match`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Service-Token': config.token
      },
      body: JSON.stringify({
        jobTitle: data.jobTitle,
        resumeProfile: data.resumeProfile,
        jobAnalysis: data.jobAnalysis
      }),
      signal: AbortSignal.timeout(config.timeoutMs)
    }
  );

  if (!response.ok) {
    const errorBody = await response.text();

    throw new Error(
      `Candidate matching failed (${response.status}): ${errorBody}`
    );
  }

  return await response.json() as CandidateMatchResponse;
};
export interface RagChunkInput {
  sourceTitle: string;
  pageNumber: number;
  text: string;
}

export interface RagCitationOutput {
  sourceTitle: string;
  pageNumber: number;
  snippet?: string;
}

export interface RagAnswerOutput {
  answer: string;
  citations: RagCitationOutput[];
}

export async function embedRagQuery(text: string): Promise<number[]> {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const aiServiceToken = process.env.AI_SERVICE_TOKEN || '';

  const response = await fetch(`${aiServiceUrl}/internal/rag/embed`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Internal-Service-Token': aiServiceToken,
    },
    body: JSON.stringify({ text }),
  });

  if (!response.ok) {
    throw new Error(`AI embed service failed with status ${response.status}`);
  }

  const data = (await response.json()) as { embedding: number[] };
  return data.embedding;
}

export async function generateRagAnswer(
  question: string,
  chunks: RagChunkInput[]
): Promise<RagAnswerOutput> {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const aiServiceToken = process.env.AI_SERVICE_TOKEN || '';

  const response = await fetch(`${aiServiceUrl}/internal/rag/answer`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Internal-Service-Token': aiServiceToken,
    },
    body: JSON.stringify({ question, chunks }),
  });

  if (!response.ok) {
    throw new Error(`AI answer service failed with status ${response.status}`);
  }

  return (await response.json()) as RagAnswerOutput;
}