import {
  AiInterviewSummary,
  CriterionRating,
  InterviewGuide,
  QuestionResponseRating,
  ScorecardRecommendation,
  UserRoleType,
  PipelineStageType,
  ApplicationSourceType,
  RejectionReasonType
} from './validation';

export interface UserSummary {
  _id?: string;
  id?: string;
  name: string;
  email: string;
  role: UserRoleType;
  isActive?: boolean;
  isEmailVerified?: boolean;
}

export interface EmploymentInfo {
  employeeId: string;
  joiningDate?: Date | string;
  managerName?: string;
  managerId?: string;
  office?: string;
  workLocation?: string;
  employmentType?: 'full_time' | 'part_time' | 'contract' | 'internship' | 'remote';
  employmentStatus?: 'active' | 'onboarding' | 'probation' | 'leave' | 'resigned' | 'terminated' | 'retired';
  probationEndDate?: Date | string;
  shift?: string;
}

export interface JobEntity {
  _id: string;
  title: string;
  description: string;
  requirements?: string;
  location?: string;
  department?: string;
  minExperience: number;
  maxExperience: number;
  vacancies: number;
  requiredHeadcount: number;
  currentEmployees?: number;
  hiringProgress?: number;
  staffingStatus?: 'fully_staffed' | 'overstaffed' | 'need_resourcing';
  status: 'open' | 'closed';
  aiAnalysis?: JobAiAnalysis;
  createdBy?: UserSummary | string;
  candidateCount?: number;
  deletedAt?: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export type JobPosting = JobEntity;

export interface ApplicationEntity {
  _id: string;
  job: JobEntity | string;
  candidateName?: string;
  candidateEmail?: string;
  candidate?: UserSummary | string;
  source: ApplicationSourceType;
  stage: PipelineStageType;
  phone: string;
  country: string;
  address: string;
  experience: number;
  resumeUrl: string;
  resumeId?: string;
  aiMatching?: ApplicationAiMatching;
  interviewGuide?: InterviewGuide | null;
  aiInterviewSummary?: AiInterviewSummary | null;
  aiInterviewSummaryStatus?: 'PENDING' | 'COMPLETED' | 'FAILED' | null;
  aiInterviewSummaryError?: string | null;
  linkedinUrl: string;
  githubUrl?: string;
  portfolioUrl?: string;
  coverLetter?: string;
  currentCompany?: string;
  currentTitle?: string;
  rejectionReason?: RejectionReasonType;
  rejectionNote?: string;
  referrerName?: string;
  referrerEmail?: string;
  referralNotes?: string;
  employment?: EmploymentInfo;
  interviews?: InterviewEntity[];
  scorecards?: Array<ScorecardEntity | ApplicationScorecardEntity>;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export type AiProcessingStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export interface JobAiSkill {
  name: string;
  importance: 'HIGH' | 'MEDIUM' | 'LOW';
  evidenceExpected: string;
}

export interface JobAiAnalysis {
  status: AiProcessingStatus;
  requirements: {
    skills: JobAiSkill[];
    qualifications: string[];
    experienceRequirements: string[];
  };
  modelVersion?: string;
  promptVersion?: string;
  analyzedAt?: Date | string;
}

export interface ApplicationAiMatching {
  status: AiProcessingStatus;
  score?: number;
  matchedSkills: string[];
  missingEvidence: string[];
  explanation?: string;
  modelVersion?: string;
  promptVersion?: string;
  assessedAt?: Date | string;
}

export interface ApplicationScorecardEntity {
  _id?: string;
  reviewerId: UserSummary | string;
  stageName: string;
  overallRecommendation: ScorecardRecommendation;
  criteriaRatings: CriterionRating[];
  questionResponses: QuestionResponseRating[];
  overallNotes: string;
  concernsOrGaps: string;
  submittedAt: Date | string;
}

export interface ResumeSkill {
  name: string;
  category?: string;
  proficiency?: string;
  yearsOfExperience?: number;
}

export interface ResumeEducation {
  institution: string;
  degree?: string;
  fieldOfStudy?: string;
  startDate?: string;
  endDate?: string;
  description?: string;
}

export interface ResumeExperience {
  company: string;
  title: string;
  location?: string;
  startDate?: string;
  endDate?: string;
  description?: string;
  achievements: string[];
}

export interface ResumeProject {
  name: string;
  description?: string;
  technologies: string[];
  url?: string;
}

export interface ResumeCertification {
  name: string;
  issuingOrganization?: string;
  issueDate?: string;
  expirationDate?: string;
  credentialId?: string;
  credentialUrl?: string;
}

export interface ResumeEntity {
  _id: string;
  candidateId: string;
  fileUrl: string;
  publicId?: string;
  assetId?: string;
  resourceType: string;
  deliveryType: string;
  fileHash: string;
  parsedProfile: {
    skills: ResumeSkill[];
    education: ResumeEducation[];
    experience: ResumeExperience[];
    projects: ResumeProject[];
    certifications: ResumeCertification[];
  };
  parsingStatus: AiProcessingStatus;
  modelVersion?: string;
  parsedAt?: Date | string;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface InterviewEntity {
  _id: string;
  application: ApplicationEntity | string;
  interviewer: UserSummary | string;
  scheduledAt: Date | string;
  type: 'technical' | 'hr';
  status: 'scheduled' | 'completed' | 'cancelled';
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface ScorecardEntity {
  _id: string;
  interview?: string;
  application: ApplicationEntity | string;
  evaluator: UserSummary | string;
  recommendation: 'strong_hire' | 'hire' | 'no_hire' | 'strong_no_hire' | string;
  comments: string;
  communication?: number;
  cultureFit?: number;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface MetricCard {
  key: string;
  label: string;
  value: string | number;
  changePercent?: number;
  changeLabel?: string;
  status?: 'healthy' | 'warning' | 'neutral';
  iconName?: string;
}

export interface MonthlyTrendData {
  month: string;
  apps?: number;
  applications?: number;
  hires?: number;
}
