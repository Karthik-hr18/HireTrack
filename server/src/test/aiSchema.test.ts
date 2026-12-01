import { describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { Application } from '../models/Application';
import { Job } from '../models/Job';
import { Resume } from '../models/Resume';

describe('AI integration schemas', () => {
  it('defaults job analysis separately from recruiter-entered job requirements', () => {
    const job = new Job({
      title: 'Engineer',
      description: 'Build software',
      requirements: 'Existing recruiter-entered requirements',
      createdBy: new mongoose.Types.ObjectId()
    });

    expect(job.aiAnalysis?.status).toBe('PENDING');
    expect(job.aiAnalysis?.requirements.skills).toEqual([]);
    expect(job.requirements).toBe('Existing recruiter-entered requirements');
  });

  it('keeps new resume and matching references optional on existing applications', () => {
    expect(Application.schema.path('resumeId').options.ref).toBe('Resume');

    const application = new Application({
      candidate: new mongoose.Types.ObjectId(),
      job: new mongoose.Types.ObjectId(),
      source: 'careers_page',
      resumeUrl: 'https://resumes.example/resume.pdf',
      phone: '1234567890',
      country: 'India',
      address: 'Bengaluru',
      experience: 2,
      linkedinUrl: 'https://linkedin.com/in/candidate',
      termsAccepted: true
    });

    expect(application.resumeId).toBeUndefined();
    expect(application.aiMatching?.status).toBe('PENDING');
    expect(application.aiMatching?.matchedSkills).toEqual([]);
  });

  it('references candidates through User and enforces candidate-scoped file hash uniqueness', () => {
    expect(Resume.schema.path('candidateId').options.ref).toBe('User');
    expect(Resume.schema.indexes()).toContainEqual([
      { candidateId: 1, fileHash: 1 },
      { unique: true, background: true }
    ]);

    const resume = new Resume({
      candidateId: new mongoose.Types.ObjectId(),
      fileUrl: 'https://resumes.example/resume.pdf',
      fileHash: 'a'.repeat(64)
    });

    expect(resume.parsingStatus).toBe('PENDING');
    expect(resume.validateSync()).toBeUndefined();
  });
});
