import mongoose, { Schema, Document } from 'mongoose';
import {
  AiProcessingStatus,
  ApplicationSourceType,
  PipelineStageType,
  RejectionReasonType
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
