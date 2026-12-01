import mongoose, { Document, Schema } from 'mongoose';
import { AiProcessingStatus } from '@hiretrack/shared';

export interface IResumeSkill {
  name: string;
  category?: string;
  proficiency?: string;
  yearsOfExperience?: number;
}

export interface IResumeEducation {
  institution: string;
  degree?: string;
  fieldOfStudy?: string;
  startDate?: string;
  endDate?: string;
  description?: string;
}

export interface IResumeExperience {
  company: string;
  title: string;
  location?: string;
  startDate?: string;
  endDate?: string;
  description?: string;
  achievements: string[];
}

export interface IResumeProject {
  name: string;
  description?: string;
  technologies: string[];
  url?: string;
}

export interface IResumeCertification {
  name: string;
  issuingOrganization?: string;
  issueDate?: string;
  expirationDate?: string;
  credentialId?: string;
  credentialUrl?: string;
}

export interface IParsedResumeProfile {
  skills: IResumeSkill[];
  education: IResumeEducation[];
  experience: IResumeExperience[];
  projects: IResumeProject[];
  certifications: IResumeCertification[];
}

export interface IResume extends Document {
  candidateId: mongoose.Types.ObjectId;
  fileUrl: string;
  publicId?: string;
  assetId?: string;
  resourceType: string;
  deliveryType: string;
  fileHash: string;
  parsedProfile: IParsedResumeProfile;
  parsingStatus: AiProcessingStatus;
  modelVersion?: string;
  parsedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ResumeSkillSchema = new Schema<IResumeSkill>(
  {
    name: { type: String, required: true, trim: true },
    category: { type: String, trim: true },
    proficiency: { type: String, trim: true },
    yearsOfExperience: { type: Number, min: 0 }
  },
  { _id: false }
);

const ResumeEducationSchema = new Schema<IResumeEducation>(
  {
    institution: { type: String, required: true, trim: true },
    degree: { type: String, trim: true },
    fieldOfStudy: { type: String, trim: true },
    startDate: { type: String, trim: true },
    endDate: { type: String, trim: true },
    description: { type: String, trim: true }
  },
  { _id: false }
);

const ResumeExperienceSchema = new Schema<IResumeExperience>(
  {
    company: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    location: { type: String, trim: true },
    startDate: { type: String, trim: true },
    endDate: { type: String, trim: true },
    description: { type: String, trim: true },
    achievements: { type: [String], default: [] }
  },
  { _id: false }
);

const ResumeProjectSchema = new Schema<IResumeProject>(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    technologies: { type: [String], default: [] },
    url: { type: String, trim: true }
  },
  { _id: false }
);

const ResumeCertificationSchema = new Schema<IResumeCertification>(
  {
    name: { type: String, required: true, trim: true },
    issuingOrganization: { type: String, trim: true },
    issueDate: { type: String, trim: true },
    expirationDate: { type: String, trim: true },
    credentialId: { type: String, trim: true },
    credentialUrl: { type: String, trim: true }
  },
  { _id: false }
);

const ParsedResumeProfileSchema = new Schema<IParsedResumeProfile>(
  {
    skills: { type: [ResumeSkillSchema], default: [] },
    education: { type: [ResumeEducationSchema], default: [] },
    experience: { type: [ResumeExperienceSchema], default: [] },
    projects: { type: [ResumeProjectSchema], default: [] },
    certifications: { type: [ResumeCertificationSchema], default: [] }
  },
  { _id: false }
);

const ResumeSchema = new Schema<IResume>(
  {
    candidateId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    fileUrl: { type: String, required: true },
    publicId: { type: String, default: '' },
    assetId: { type: String, default: '' },
    resourceType: { type: String, required: true, default: 'raw' },
    deliveryType: { type: String, required: true, default: 'upload' },
    fileHash: {
      type: String,
      required: true,
      lowercase: true,
      match: /^[a-f0-9]{64}$/
    },
    parsedProfile: {
      type: ParsedResumeProfileSchema,
      default: () => ({})
    },
    parsingStatus: {
      type: String,
      required: true,
      enum: ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'],
      default: 'PENDING'
    },
    modelVersion: { type: String, trim: true },
    parsedAt: { type: Date }
  },
  {
    timestamps: true
  }
);

ResumeSchema.index({ candidateId: 1, fileHash: 1 }, { unique: true });

export const Resume = mongoose.model<IResume>('Resume', ResumeSchema);
