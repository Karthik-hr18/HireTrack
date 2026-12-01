import mongoose, { Schema, Document } from 'mongoose';
import { AiProcessingStatus } from '@hiretrack/shared';

export type AiRequirementImportance = 'HIGH' | 'MEDIUM' | 'LOW';

export interface IJobAiSkill {
  name: string;
  importance: AiRequirementImportance;
  evidenceExpected: string;
}

export interface IJobAiRequirements {
  skills: IJobAiSkill[];
  qualifications: string[];
  experienceRequirements: string[];
}

export interface IJobAiAnalysis {
  status: AiProcessingStatus;
  requirements: IJobAiRequirements;
  modelVersion?: string;
  promptVersion?: string;
  analyzedAt?: Date;
}

export interface IJob extends Document {
  title: string;
  description: string;
  requirements?: string;
  location?: string;
  department?: string;
  applicantsCount?: number;
  minExperience: number;
  maxExperience: number;
  vacancies: number;
  requiredHeadcount: number;
  status: 'open' | 'closed';
  createdBy: mongoose.Types.ObjectId;
  deletedAt?: Date | null;
  aiAnalysis?: IJobAiAnalysis;
  createdAt: Date;
  updatedAt: Date;
}

const JobAiSkillSchema = new Schema<IJobAiSkill>(
  {
    name: { type: String, required: true, trim: true },
    importance: { type: String, required: true, enum: ['HIGH', 'MEDIUM', 'LOW'] },
    evidenceExpected: { type: String, required: true, trim: true }
  },
  { _id: false }
);

const JobAiRequirementsSchema = new Schema<IJobAiRequirements>(
  {
    skills: { type: [JobAiSkillSchema], default: [] },
    qualifications: { type: [String], default: [] },
    experienceRequirements: { type: [String], default: [] }
  },
  { _id: false }
);

const JobAiAnalysisSchema = new Schema<IJobAiAnalysis>(
  {
    status: {
      type: String,
      required: true,
      enum: ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'],
      default: 'PENDING'
    },
    requirements: {
      type: JobAiRequirementsSchema,
      default: () => ({ skills: [], qualifications: [], experienceRequirements: [] })
    },
    modelVersion: { type: String, trim: true },
    promptVersion: { type: String, trim: true },
    analyzedAt: { type: Date }
  },
  { _id: false }
);

const JobSchema: Schema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    requirements: { type: String, trim: true },
    location: { type: String, trim: true },
    department: { type: String, trim: true, default: 'General' },
    minExperience: { type: Number, default: 0, required: true },
    maxExperience: { type: Number, default: 0, required: true },
    vacancies: { type: Number, default: 1, required: true },
    requiredHeadcount: { type: Number, default: 5, required: true },
    status: { type: String, required: true, enum: ['open', 'closed'], default: 'open', index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    deletedAt: { type: Date, default: null },
    aiAnalysis: {
      type: JobAiAnalysisSchema,
      default: () => ({ status: 'PENDING' })
    }
  },
  {
    timestamps: true
  }
);

// Compound index for status/deletedAt to optimize job searches
JobSchema.index({ status: 1, deletedAt: 1 });
JobSchema.index({ title: 'text', description: 'text', location: 'text', department: 'text' });

export const Job = mongoose.model<IJob>('Job', JobSchema);
