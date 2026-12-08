import { z } from 'zod';

// Roles
export const UserRole = z.enum(['candidate', 'recruiter', 'admin']);
export type UserRoleType = z.infer<typeof UserRole>;

// Application Sources
export const ApplicationSource = z.enum([
  'careers_page',
  'linkedin',
  'naukri',
  'indeed',
  'referral',
  'campus',
  'agency',
  'direct',
  'recruiter_added',
  'other'
]);
export type ApplicationSourceType = z.infer<typeof ApplicationSource>;

// Pipeline Stages
export const PipelineStage = z.enum([
  'applied',
  'resume_screening',
  'technical_interview_scheduled',
  'technical_interview_completed',
  'hr_interview_scheduled',
  'hr_interview_completed',
  'offer',
  'hired',
  'rejected',
  'interview_scheduled',
  'interview_completed',
  'final_review'
]);
export type PipelineStageType = z.infer<typeof PipelineStage>;

// Rejection Reasons
export const RejectionReason = z.enum([
  'skills_mismatch',
  'experience_mismatch',
  'withdrew',
  'salary_expectations',
  'other'
]);
export type RejectionReasonType = z.infer<typeof RejectionReason>;

// Employment Status & Type
export const EmployeeStatus = z.enum([
  'active',
  'onboarding',
  'probation',
  'leave',
  'resigned',
  'terminated',
  'retired'
]);
export type EmployeeStatusType = z.infer<typeof EmployeeStatus>;

export const EmploymentType = z.enum([
  'full_time',
  'part_time',
  'contract',
  'internship',
  'remote'
]);
export type EmploymentTypeType = z.infer<typeof EmploymentType>;

// Auth Validation
export const RegisterSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters'),
  email: z.string().trim().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters')
});
export type RegisterInput = z.infer<typeof RegisterSchema>;

export const LoginSchema = z.object({
  email: z.string().trim().email('Invalid email address'),
  password: z.string().min(1, 'Password is required')
});
export type LoginInput = z.infer<typeof LoginSchema>;

export const ForgotPasswordSchema = z.object({
  email: z.string().trim().email('Invalid email address')
});
export type ForgotPasswordInput = z.infer<typeof ForgotPasswordSchema>;

export const ResetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters')
});
export type ResetPasswordInput = z.infer<typeof ResetPasswordSchema>;

// Admin managing Recruiter accounts
export const CreateRecruiterSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters'),
  email: z.string().trim().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters')
});
export type CreateRecruiterInput = z.infer<typeof CreateRecruiterSchema>;

export const UpdateRecruiterStatusSchema = z.object({
  isActive: z.boolean()
});
export type UpdateRecruiterStatusInput = z.infer<typeof UpdateRecruiterStatusSchema>;

// Job Validation
export const CreateJobSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters'),
  description: z.string().trim().min(10, 'Description must be at least 10 characters'),
  requirements: z.string().trim().optional(),
  location: z.string().trim().optional(),
  minExperience: z.number().nonnegative('Minimum experience cannot be negative').default(0),
  maxExperience: z.number().nonnegative('Maximum experience cannot be negative').default(0),
  vacancies: z.number().int().positive('Vacancies must be at least 1').default(1),
  requiredHeadcount: z.number().int().positive('Required headcount must be at least 1').default(5)
});
export type CreateJobInput = z.infer<typeof CreateJobSchema>;

export const UpdateJobSchema = CreateJobSchema.partial().extend({
  status: z.enum(['open', 'closed']).optional()
});
export type UpdateJobInput = z.infer<typeof UpdateJobSchema>;

// Application Validation (Expanded for professional candidates)
export const ApplySchema = z.object({
  jobId: z.string().min(1, 'Job ID is required'),
  source: ApplicationSource.default('careers_page'),
  phone: z.string().trim().min(10, 'Phone number must be at least 10 digits'),
  country: z.string().trim().min(2, 'Country must be at least 2 characters'),
  address: z.string().trim().min(5, 'Address must be at least 5 characters'),
  experience: z.number().nonnegative('Years of experience cannot be negative'),
  linkedinUrl: z.string().trim().url('Invalid LinkedIn Profile URL'),
  githubUrl: z.string().trim().url('Invalid GitHub URL').optional().or(z.literal('')),
  portfolioUrl: z.string().trim().url('Invalid Portfolio URL').optional().or(z.literal('')),
  coverLetter: z.string().trim().optional(),
  currentCompany: z.string().trim().optional(),
  currentTitle: z.string().trim().optional(),
  termsAccepted: z.boolean().refine(val => val === true, 'You must accept the terms and conditions')
});
export type ApplyInput = z.infer<typeof ApplySchema>;

export const RecruiterAddCandidateSchema = z.object({
  jobId: z.string().min(1, 'Job selection is required'),
  name: z.string().trim().min(2, 'Candidate name must be at least 2 characters'),
  email: z.string().trim().email('Invalid candidate email address'),
  source: ApplicationSource.default('referral'),
  phone: z.string().trim().min(10, 'Phone number must be at least 10 digits'),
  country: z.string().trim().min(2, 'Country must be at least 2 characters'),
  address: z.string().trim().min(5, 'Address must be at least 5 characters'),
  experience: z.number().nonnegative('Years of experience cannot be negative'),
  linkedinUrl: z.string().trim().url('Invalid LinkedIn Profile URL'),
  githubUrl: z.string().trim().url('Invalid GitHub URL').optional().or(z.literal('')),
  portfolioUrl: z.string().trim().url('Invalid Portfolio URL').optional().or(z.literal('')),
  coverLetter: z.string().trim().optional(),
  currentCompany: z.string().trim().optional(),
  currentTitle: z.string().trim().optional(),
  referrerName: z.string().trim().optional(),
  referrerEmail: z.string().trim().email('Invalid referrer email address').optional().or(z.literal('')),
  referralNotes: z.string().trim().optional()
});
export type RecruiterAddCandidateInput = z.infer<typeof RecruiterAddCandidateSchema>;

export const RejectApplicationSchema = z.object({
  rejectionReason: RejectionReason,
  rejectionNote: z.string().trim().optional()
});
export type RejectApplicationInput = z.infer<typeof RejectApplicationSchema>;

// Interview Validation
export const ScheduleInterviewSchema = z.object({
  applicationId: z.string().min(1, 'Application ID is required'),
  interviewerId: z.string().min(1, 'Interviewer ID is required'),
  scheduledAt: z.string().datetime({ message: 'Invalid datetime format (ISO 8601)' }),
  type: z.enum(['technical', 'hr']).default('technical')
});
export type ScheduleInterviewInput = z.infer<typeof ScheduleInterviewSchema>;

// Scorecard Validation
export const SubmitScorecardSchema = z.object({
  recommendation: z.string().trim().min(1, 'Recommendation is required'),
  comments: z.string().trim().min(1, 'Comments are required'),
  ratings: z.record(z.string(), z.number()).optional().nullable(),
  communication: z.number().min(1).max(5).optional(),
  cultureFit: z.number().min(1).max(5).optional(),
  salaryExpectation: z.number().nonnegative().optional(),
  salaryOffered: z.number().nonnegative().optional()
});
export type SubmitScorecardInput = z.infer<typeof SubmitScorecardSchema>;

// AI-generated interview guide
export const interviewQuestionItemSchema = z.object({
  id: z.string(),
  competency: z.enum([
    'Technical & Problem Solving',
    'Communication & Articulation',
    'Culture Alignment & Collaboration',
    'Role-Specific Depth',
  ]),
  question: z.string(),
  targetReason: z.string(),
  rubricCues: z.object({
    weak_1: z.string(),
    meetsBar_3: z.string(),
    exceptional_5: z.string(),
  }),
});

export const interviewGuideSchema = z.object({
  questions: z.array(interviewQuestionItemSchema).min(4).max(8),
  focusAreas: z.array(z.string()),
  generatedAt: z.string(),
});

export type InterviewQuestionItem = z.infer<typeof interviewQuestionItemSchema>;
export type InterviewGuide = z.infer<typeof interviewGuideSchema>;

// Structured interviewer evaluation
export const scorecardRecommendationSchema = z.enum([
  'strong_hire',
  'hire',
  'no_hire',
  'strong_no_hire',
]);

export const criterionRatingSchema = z.object({
  criterion: z.string().min(1),
  score: z.number().int().min(1).max(5),
  evidenceNote: z.string().max(400).optional().default(''),
});

export const questionResponseRatingSchema = z.object({
  questionId: z.string().min(1),
  score: z.number().int().min(1).max(5),
  answerNote: z.string().max(400).optional().default(''),
});

export const ConductInterviewScorecardSchema = SubmitScorecardSchema.extend({
  questionResponses: z.array(questionResponseRatingSchema).optional().default([]),
  concernsOrGaps: z.string().max(600).optional().default(''),
});

export const createScorecardSchema = z.object({
  stageName: z.string().min(1).default('Technical Interview'),
  overallRecommendation: scorecardRecommendationSchema,
  criteriaRatings: z.array(criterionRatingSchema).min(1),
  questionResponses: z.array(questionResponseRatingSchema).optional().default([]),
  overallNotes: z.string().trim().min(10, 'Please provide detailed interviewer observations.'),
  concernsOrGaps: z.string().max(600).optional().default(''),
});

export type ScorecardRecommendation = z.infer<typeof scorecardRecommendationSchema>;
export type CriterionRating = z.infer<typeof criterionRatingSchema>;
export type QuestionResponseRating = z.infer<typeof questionResponseRatingSchema>;
export type CreateScorecardInput = z.infer<typeof createScorecardSchema>;
export type ConductInterviewScorecardInput = z.infer<typeof ConductInterviewScorecardSchema>;

// AI-generated interview summary draft
export const aiInterviewSummarySchema = z.object({
  executiveSummary: z.string(),
  keyStrengths: z.array(z.string()),
  risksAndGaps: z.array(z.string()),
  recommendedDecision: scorecardRecommendationSchema,
  decisionRationale: z.string(),
  generatedAt: z.string(),
});

export type AiInterviewSummary = z.infer<typeof aiInterviewSummarySchema>;

export const assistantCitationSchema = z.object({
  sourceTitle: z.string().min(1),
  pageNumber: z.number().int().positive(),
  snippet: z.string().optional(),
});

export const assistantChatRequestSchema = z.object({
  question: z
    .string()
    .trim()
    .min(1, 'Please enter a question.')
    .max(800, 'Question must be 800 characters or fewer.'),
});

export const assistantChatResponseSchema = z.object({
  answer: z.string().min(1),
  citations: z.array(assistantCitationSchema).default([]),
});

export type AssistantCitation = z.infer<typeof assistantCitationSchema>;
export type AssistantChatRequest = z.infer<typeof assistantChatRequestSchema>;
export type AssistantChatResponse = z.infer<typeof assistantChatResponseSchema>;
