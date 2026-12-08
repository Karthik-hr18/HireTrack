import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { Request, Response } from 'express';
import { User } from '../models/User';
import { Job } from '../models/Job';
import { Application } from '../models/Application';
import { Interview } from '../models/Interview';
import { Scorecard } from '../models/Scorecard';
import { Resume } from '../models/Resume';
import { ActivityLog } from '../models/ActivityLog';
import { submitScorecard } from '../controllers/scorecardController';
import { generateInterviewSummaryWithAI } from '../services/aiClient';

vi.mock('../services/aiClient', () => ({
  generateInterviewGuideWithAI: vi.fn(),
  generateInterviewSummaryWithAI: vi.fn()
}));

const createSubmittedScorecard = (
  overallRecommendation: 'hire' | 'no_hire',
  overallNotes: string,
  communicationAndCultureScore = 4
) => ({
  stageName: 'Technical Interview',
  overallRecommendation,
  criteriaRatings: [
    { criterion: 'Technical & Problem Solving', score: 4, evidenceNote: 'Explained tradeoffs.' },
    { criterion: 'Communication & Articulation', score: communicationAndCultureScore, evidenceNote: '' },
    { criterion: 'Culture Alignment & Collaboration', score: communicationAndCultureScore, evidenceNote: '' },
    { criterion: 'Role-Specific Depth', score: 4, evidenceNote: '' }
  ],
  questionResponses: [],
  overallNotes,
  concernsOrGaps: ''
});

dotenv.config();

describe('Scorecard Submission & Collapsed Hiring Decision Tests', () => {
  let adminId: string;
  let recruiterId: string;
  let candidateId: string;
  let jobId: string;
  let application1Id: string;
  let application2Id: string;
  let application3Id: string;
  let resumeId: string;
  let interview1Id: string;
  let interview2Id: string;
  let interview3Id: string;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;
    if (!mongoUri) {
      throw new Error('Test aborted: MONGO_URI is not defined in environment variables.');
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    await mongoose.connect(mongoUri, { dbName: 'hiretrack_test' });

    // Seed test users
    const admin = await User.create({
      firebaseUid: 'uid_admin_scorecard',
      name: 'Scorecard Admin',
      email: 'admin@test-scorecard.com',
      role: 'admin',
      isActive: true,
      isEmailVerified: true
    });
    adminId = admin._id.toString();

    const recruiter = await User.create({
      firebaseUid: 'uid_recruiter_scorecard',
      name: 'Scorecard Recruiter',
      email: 'recruiter@test-scorecard.com',
      role: 'recruiter',
      isActive: true,
      isEmailVerified: true
    });
    recruiterId = recruiter._id.toString();

    const candidate = await User.create({
      firebaseUid: 'uid_candidate_scorecard',
      name: 'Scorecard Candidate',
      email: 'candidate@test-scorecard.com',
      role: 'candidate',
      isActive: true,
      isEmailVerified: true
    });
    candidateId = candidate._id.toString();

    const resume = await Resume.create({
      candidateId: candidate._id,
      fileUrl: 'https://cloudinary.com/test-resume.pdf',
      fileHash: 'a'.repeat(64),
      parsingStatus: 'COMPLETED',
      parsedProfile: {
        skills: [{ name: 'TypeScript' }],
        education: [],
        experience: [],
        projects: [],
        certifications: []
      }
    });
    resumeId = resume._id.toString();
    vi.mocked(generateInterviewSummaryWithAI).mockResolvedValue({
      executiveSummary: 'Candidate showed relevant experience during the interview.',
      keyStrengths: ['Problem solving'],
      risksAndGaps: [],
      recommendedDecision: 'hire',
      decisionRationale: 'The submitted scorecard supports a hire.',
      generatedAt: new Date().toISOString()
    });

    const job = await Job.create({
      title: 'Senior Software Engineer',
      description: 'Role details',
      requirements: 'Qualifications',
      location: 'Remote',
      status: 'open',
      minExperience: 2,
      maxExperience: 5,
      createdBy: admin._id
    });
    jobId = job._id.toString();

    // App 1 (Technical Interview)
    const app1 = await Application.create({
      candidate: candidate._id,
      job: job._id,
      source: 'careers_page',
      stage: 'technical_interview_scheduled',
      resumeUrl: 'https://cloudinary.com/dummy1.pdf',
      resumeId: resume._id,
      resumeSnapshotAt: new Date(),
      phone: '9876543210',
      country: 'India',
      address: 'Test Addr',
      experience: 3,
      linkedinUrl: 'https://linkedin.com/in/testcandidate',
      termsAccepted: true
    });
    application1Id = app1._id.toString();

    const int1 = await Interview.create({
      application: app1._id,
      interviewer: admin._id,
      type: 'technical',
      scheduledAt: new Date(),
      status: 'scheduled'
    });
    interview1Id = int1._id.toString();

    // App 2 (HR Interview - Pass/Hire)
    const app2 = await Application.create({
      candidate: candidate._id,
      job: job._id,
      source: 'careers_page',
      stage: 'hr_interview_scheduled',
      resumeUrl: 'https://cloudinary.com/dummy2.pdf',
      resumeId: resume._id,
      resumeSnapshotAt: new Date(),
      phone: '9876543210',
      country: 'India',
      address: 'Test Addr',
      experience: 3,
      linkedinUrl: 'https://linkedin.com/in/testcandidate',
      termsAccepted: true
    });
    application2Id = app2._id.toString();

    const int2 = await Interview.create({
      application: app2._id,
      interviewer: admin._id,
      type: 'hr',
      scheduledAt: new Date(),
      status: 'scheduled'
    });
    interview2Id = int2._id.toString();

    // App 3 (HR Interview - Reject)
    const app3 = await Application.create({
      candidate: candidate._id,
      job: job._id,
      source: 'careers_page',
      stage: 'hr_interview_scheduled',
      resumeUrl: 'https://cloudinary.com/dummy3.pdf',
      resumeId: resume._id,
      resumeSnapshotAt: new Date(),
      phone: '9876543210',
      country: 'India',
      address: 'Test Addr',
      experience: 3,
      linkedinUrl: 'https://linkedin.com/in/testcandidate',
      termsAccepted: true
    });
    application3Id = app3._id.toString();

    const int3 = await Interview.create({
      application: app3._id,
      interviewer: admin._id,
      type: 'hr',
      scheduledAt: new Date(),
      status: 'scheduled'
    });
    interview3Id = int3._id.toString();
  });

  afterAll(async () => {
    await User.deleteMany({ email: /@test-scorecard\.com$/ });
    await Job.deleteMany({ _id: jobId });
    await Application.deleteMany({ candidate: candidateId });
    await Interview.deleteMany({ interviewer: adminId });
    await Scorecard.deleteMany({ interviewer: adminId });
    await Resume.deleteMany({ _id: resumeId });
    await ActivityLog.deleteMany({});
    await mongoose.connection.close();
  });

  it('1. Technical Interview Scorecard (Recommendation: Pass) - Should transition application to technical_interview_completed', async () => {
    const req = {
      user: { id: adminId, email: 'admin@test-scorecard.com', role: 'admin', isEmailVerified: true },
      params: { id: interview1Id },
      body: createSubmittedScorecard('hire', 'Excellent coding structure and algorithm optimization skills.')
    } as unknown as Request;

    let responseStatus = 0;
    let responseData: Record<string, unknown> = {};

    const res = {
      status: (status: number) => {
        responseStatus = status;
        return {
          json: (data: Record<string, unknown>) => {
            responseData = data;
          }
        };
      }
    } as unknown as Response;

    await submitScorecard(req, res, () => {});

    expect(responseStatus).toBe(201);
    expect(responseData).toHaveProperty('_id');
    expect(responseData.recommendation).toBe('pass');

    // Verify interview status updated to completed
    const updatedInt = await Interview.findById(interview1Id);
    expect(updatedInt!.status).toBe('completed');

    // Verify application stage transitioned to technical_interview_completed
    const updatedApp = await Application.findById(application1Id);
    expect(updatedApp!.stage).toBe('technical_interview_completed');
    expect(updatedApp!.scorecards).toHaveLength(1);
    expect(updatedApp!.aiInterviewSummaryStatus).toBe('COMPLETED');
    expect(updatedApp!.aiInterviewSummary?.executiveSummary).toContain('relevant experience');
  });

  it('2. HR Interview Scorecard (Recommendation: Hire) - Should transition application to offer', async () => {
    const req = {
      user: { id: adminId, email: 'admin@test-scorecard.com', role: 'admin', isEmailVerified: true },
      params: { id: interview2Id },
      body: createSubmittedScorecard('hire', 'Great collaboration and communication, verified expectations.', 5)
    } as unknown as Request;

    let responseStatus = 0;
    let responseData: Record<string, unknown> = {};

    const res = {
      status: (status: number) => {
        responseStatus = status;
        return {
          json: (data: Record<string, unknown>) => {
            responseData = data;
          }
        };
      }
    } as unknown as Response;

    await submitScorecard(req, res, () => {});

    expect(responseStatus).toBe(201);
    expect(responseData.recommendation).toBe('hire');
    expect(responseData.communication).toBe(5);

    // Verify application stage transitioned to offer
    const updatedApp = await Application.findById(application2Id);
    expect(updatedApp!.stage).toBe('offer');
  });

  it('3. HR Interview Scorecard (Recommendation: Reject) - Should transition application to rejected', async () => {
    const req = {
      user: { id: adminId, email: 'admin@test-scorecard.com', role: 'admin', isEmailVerified: true },
      params: { id: interview3Id },
      body: createSubmittedScorecard('no_hire', 'Expectations do not align with role requirements.')
    } as unknown as Request;

    let responseStatus = 0;
    let responseData: Record<string, unknown> = {};

    const res = {
      status: (status: number) => {
        responseStatus = status;
        return {
          json: (data: Record<string, unknown>) => {
            responseData = data;
          }
        };
      }
    } as unknown as Response;

    await submitScorecard(req, res, () => {});

    expect(responseStatus).toBe(201);
    expect(responseData.recommendation).toBe('reject');

    // Verify application stage transitioned to rejected
    const updatedApp = await Application.findById(application3Id);
    expect(updatedApp!.stage).toBe('rejected');
    expect(updatedApp!.rejectionReason).toBe('skills_mismatch');
  });

  it('4. Allows a recruiter to conduct an assigned interview and drafts the summary', async () => {
    const recruiterInterview = await Interview.create({
      application: application1Id,
      interviewer: adminId,
      type: 'technical',
      scheduledAt: new Date(),
      status: 'scheduled'
    });
    const req = {
      user: { id: recruiterId, email: 'recruiter@test-scorecard.com', role: 'recruiter', isEmailVerified: true },
      params: { id: recruiterInterview._id.toString() },
      body: createSubmittedScorecard('hire', 'Recruiter assessment with sufficient evidence.')
    } as unknown as Request;

    let responseStatus = 0;
    let responseData: Record<string, unknown> = {};

    const res = {
      status: (status: number) => {
        responseStatus = status;
        return {
          json: (data: Record<string, unknown>) => {
            responseData = data;
          }
        };
      }
    } as unknown as Response;

    await submitScorecard(req, res, () => {});

    expect(responseStatus).toBe(201);
    expect(responseData.summaryGenerated).toBe(true);
    const updatedApp = await Application.findById(application1Id);
    expect(updatedApp!.scorecards).toHaveLength(2);
  });
});
