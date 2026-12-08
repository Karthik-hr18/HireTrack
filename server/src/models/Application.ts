import mongoose, { Schema, Document } from 'mongoose';
import {
  AiInterviewSummary,
  AiProcessingStatus,
  ApplicationScorecardEntity,
  InterviewGuide,
  ApplicationSourceType,
  PipelineStageType,
  RejectionReasonType,
  QuestionResponseRating
} from '@hiretrack/shared';

export interface IApplicationNote {
  author: mongoose.Types.ObjectId;
  text: string;
  createdAt: Date;
}

export interface IEmploymentInfo {
  employeeId: string;
  joiningDate?: Date;
  managerName?: string;
  office?: string;
  workLocation?: string;
  employmentType?: string;
  employmentStatus?: string;
  probationEndDate?: Date;
  shift?: string;
}

export interface IApplicationAiMatching {
  status: AiProcessingStatus;
  score?: number;
  matchedSkills: string[];
  missingEvidence: string[];
  explanation?: string;
  modelVersion?: string;
  promptVersion?: string;
  assessedAt?: Date;
}

export interface IApplicationInterviewGuide extends Omit<InterviewGuide, 'generatedAt'> {
  generatedAt: Date;
}

export interface IApplicationScorecard extends Omit<
  ApplicationScorecardEntity,
  '_id' | 'reviewerId' | 'submittedAt'
> {
  _id: mongoose.Types.ObjectId;
  reviewerId: mongoose.Types.ObjectId;
  submittedAt: Date;
  questionResponses: QuestionResponseRating[];
}

export interface IApplicationAiInterviewSummary extends Omit<AiInterviewSummary, 'generatedAt'> {
  generatedAt: Date;
}

export interface IApplication extends Document {
  candidate: mongoose.Types.ObjectId;
  job: mongoose.Types.ObjectId;
  source: ApplicationSourceType;
  stage: PipelineStageType;
  resumeUrl: string;
  cloudinaryPublicId?: string;
  cloudinaryAssetId?: string;
  cloudinaryResourceType?: string;
  cloudinaryType?: string;
  resumeId?: mongoose.Types.ObjectId;
  resumeSnapshotAt: Date;
  aiMatching?: IApplicationAiMatching;
  interviewGuide: IApplicationInterviewGuide | null;
  scorecards: IApplicationScorecard[];
  aiInterviewSummary: IApplicationAiInterviewSummary | null;
  aiInterviewSummaryStatus?: 'PENDING' | 'COMPLETED' | 'FAILED' | null;
  aiInterviewSummaryError?: string | null;
  phone: string;
  country: string;
  address: string;
  experience: number;
  linkedinUrl: string;
  githubUrl?: string;
  portfolioUrl?: string;
  coverLetter?: string;
  currentCompany?: string;
  currentTitle?: string;
  termsAccepted: boolean;
  referrerName?: string;
  referrerEmail?: string;
  referralNotes?: string;
  rejectionReason?: RejectionReasonType | null;
  rejectionNote?: string | null;
  employment?: IEmploymentInfo;
  notes: IApplicationNote[];
  createdAt: Date;
  updatedAt: Date;
}

const EmploymentSchema = new Schema({
  employeeId: { type: String, trim: true },
  joiningDate: { type: Date, default: Date.now },
  managerName: { type: String, trim: true, default: 'Hiring Manager' },
  office: { type: String, trim: true, default: 'Headquarters' },
  workLocation: { type: String, trim: true, default: 'Main Office' },
  employmentType: {
    type: String,
    enum: ['full_time', 'part_time', 'contract', 'internship', 'remote'],
    default: 'full_time'
  },
  employmentStatus: {
    type: String,
    enum: ['active', 'onboarding', 'probation', 'leave', 'resigned', 'terminated', 'retired'],
    default: 'active'
  },
  probationEndDate: { type: Date },
  shift: { type: String, default: 'Day (9 AM - 6 PM)' }
});

const ApplicationNoteSchema = new Schema({
  author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, required: true, trim: true },
  createdAt: { type: Date, required: true, default: Date.now }
});

const ApplicationAiMatchingSchema = new Schema<IApplicationAiMatching>(
  {
    status: {
      type: String,
      required: true,
      enum: ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'],
      default: 'PENDING'
    },
    score: { type: Number },
    matchedSkills: { type: [String], default: [] },
    missingEvidence: { type: [String], default: [] },
    explanation: { type: String, default: '' },
    modelVersion: { type: String, trim: true },
    promptVersion: { type: String, trim: true },
    assessedAt: { type: Date }
  },
  { _id: false }
);

const InterviewQuestionSchema = new Schema(
  {
    id: { type: String, required: true },
    competency: {
      type: String,
      required: true,
      enum: [
        'Technical & Problem Solving',
        'Communication & Articulation',
        'Culture Alignment & Collaboration',
        'Role-Specific Depth'
      ]
    },
    question: { type: String, required: true },
    targetReason: { type: String, required: true },
    rubricCues: {
      weak_1: { type: String, required: true },
      meetsBar_3: { type: String, required: true },
      exceptional_5: { type: String, required: true }
    }
  },
  { _id: false }
);

const InterviewGuideSchema = new Schema<IApplicationInterviewGuide>(
  {
    questions: {
      type: [InterviewQuestionSchema],
      default: [],
      validate: {
        validator: (questions: unknown[]) => questions.length >= 4 && questions.length <= 8,
        message: 'Interview guide must contain between 4 and 8 questions.'
      }
    },
    focusAreas: { type: [String], default: [] },
    generatedAt: { type: Date, required: true, default: Date.now }
  },
  { _id: false }
);

const CriterionRatingSchema = new Schema(
  {
    criterion: { type: String, required: true, minlength: 1 },
    score: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: {
        validator: Number.isInteger,
        message: 'Criterion score must be an integer.'
      }
    },
    evidenceNote: { type: String, default: '', maxlength: 400 }
  },
  { _id: false }
);

const QuestionResponseRatingSchema = new Schema(
  {
    questionId: { type: String, required: true, minlength: 1 },
    score: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: {
        validator: Number.isInteger,
        message: 'Question response score must be an integer.'
      }
    },
    answerNote: { type: String, default: '', maxlength: 400 }
  },
  { _id: false }
);

const ApplicationScorecardSchema = new Schema<IApplicationScorecard>(
  {
    reviewerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    stageName: { type: String, required: true, default: 'Technical Interview', minlength: 1 },
    overallRecommendation: {
      type: String,
      enum: ['strong_hire', 'hire', 'no_hire', 'strong_no_hire'],
      required: true
    },
    criteriaRatings: {
      type: [CriterionRatingSchema],
      required: true,
      validate: {
        validator: (ratings: unknown[]) => ratings.length >= 1,
        message: 'At least one criterion rating is required.'
      }
    },
    questionResponses: { type: [QuestionResponseRatingSchema], default: [] },
    overallNotes: { type: String, required: true, minlength: 10, trim: true },
    concernsOrGaps: { type: String, default: '', maxlength: 600 },
    submittedAt: { type: Date, default: Date.now }
  },
  { _id: true }
);

const AiInterviewSummarySchema = new Schema<IApplicationAiInterviewSummary>(
  {
    executiveSummary: { type: String, required: true },
    keyStrengths: { type: [String], default: [] },
    risksAndGaps: { type: [String], default: [] },
    recommendedDecision: {
      type: String,
      enum: ['strong_hire', 'hire', 'no_hire', 'strong_no_hire'],
      required: true
    },
    decisionRationale: { type: String, required: true },
    generatedAt: { type: Date, required: true, default: Date.now }
  },
  { _id: false }
);

const ApplicationSchema: Schema = new Schema(
  {
    candidate: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    job: { type: Schema.Types.ObjectId, ref: 'Job', required: true },
    source: {
      type: String,
      required: true,
      enum: ['careers_page', 'linkedin', 'naukri', 'indeed', 'referral', 'campus', 'agency', 'direct', 'recruiter_added', 'other'],
      index: true
    },
    stage: {
      type: String,
      required: true,
      enum: [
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
      ],
      default: 'applied'
    },
    resumeUrl: { type: String, required: true },
    cloudinaryPublicId: { type: String, default: '' },
    cloudinaryAssetId: { type: String, default: '' },
    cloudinaryResourceType: { type: String, default: 'raw' },
    cloudinaryType: { type: String, default: 'upload' },
    resumeId: { type: Schema.Types.ObjectId, ref: 'Resume' },
    resumeSnapshotAt: { type: Date, required: true, default: Date.now },
    aiMatching: {
      type: ApplicationAiMatchingSchema,
      default: () => ({ status: 'PENDING' })
    },
    interviewGuide: { type: InterviewGuideSchema, default: null },
    scorecards: { type: [ApplicationScorecardSchema], default: [] },
    aiInterviewSummary: { type: AiInterviewSummarySchema, default: null },
    aiInterviewSummaryStatus: {
      type: String,
      enum: ['PENDING', 'COMPLETED', 'FAILED'],
      default: null
    },
    aiInterviewSummaryError: { type: String, default: null, maxlength: 300 },
    phone: { type: String, required: true },
    country: { type: String, required: true },
    address: { type: String, required: true },
    experience: { type: Number, required: true, default: 0 },
    linkedinUrl: { type: String, required: true },
    githubUrl: { type: String, default: '' },
    portfolioUrl: { type: String, default: '' },
    coverLetter: { type: String, default: '' },
    currentCompany: { type: String, default: '' },
    currentTitle: { type: String, default: '' },
    termsAccepted: { type: Boolean, required: true },
    referrerName: { type: String, default: '' },
    referrerEmail: { type: String, default: '' },
    referralNotes: { type: String, default: '' },
    rejectionReason: {
      type: String,
      enum: ['skills_mismatch', 'experience_mismatch', 'withdrew', 'salary_expectations', 'other'],
      default: null
    },
    rejectionNote: { type: String, default: null },
    employment: { type: EmploymentSchema, default: null },
    notes: [ApplicationNoteSchema]
  },
  {
    timestamps: true
  }
);

// Indexes
ApplicationSchema.index({ job: 1, stage: 1 });
ApplicationSchema.index({ currentCompany: 'text', currentTitle: 'text', coverLetter: 'text' });

export const Application = mongoose.model<IApplication>('Application', ApplicationSchema);
