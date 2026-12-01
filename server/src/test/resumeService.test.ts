import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { createHash } from 'crypto';
import dotenv from 'dotenv';
import * as cloudinaryStorage from '../config/cloudinary';
import * as aiServiceClient from '../services/aiServiceClient';
import { Resume } from '../models/Resume';
import { User } from '../models/User';
import { getOrCreateResume } from '../services/resumeService';

dotenv.config();

describe('Resume upload deduplication', () => {
  let firstCandidateId: mongoose.Types.ObjectId;
  let secondCandidateId: mongoose.Types.ObjectId;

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
    await Resume.init();

    const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const [firstCandidate, secondCandidate] = await User.create([
      {
        firebaseUid: `resume-test-a-${uniqueSuffix}`,
        name: 'Resume Test Candidate A',
        email: `resume-test-a-${uniqueSuffix}@test-resume.com`,
        role: 'candidate'
      },
      {
        firebaseUid: `resume-test-b-${uniqueSuffix}`,
        name: 'Resume Test Candidate B',
        email: `resume-test-b-${uniqueSuffix}@test-resume.com`,
        role: 'candidate'
      }
    ]);

    firstCandidateId = firstCandidate._id;
    secondCandidateId = secondCandidate._id;
    await Resume.deleteMany({ candidateId: { $in: [firstCandidateId, secondCandidateId] } });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    vi.spyOn(aiServiceClient, 'parseResumeWithAI').mockResolvedValue({
      parsedProfile: {
        skills: [{ name: 'TypeScript', category: 'Programming Language' }],
        education: [],
        experience: [],
        projects: [],
        certifications: []
      },
      modelVersion: 'test-model'
    });
  });

  afterAll(async () => {
    await Resume.deleteMany({ candidateId: { $in: [firstCandidateId, secondCandidateId] } });
    await User.deleteMany({ _id: { $in: [firstCandidateId, secondCandidateId] } });
    await mongoose.connection.close();
  });

  it('creates a resume from file bytes and reuses it for the same candidate and content', async () => {
    const content = Buffer.from('%PDF-1.4 same resume');
    const upload = vi.spyOn(cloudinaryStorage, 'performCloudinaryUpload')
      .mockImplementation(async () => ({
        secure_url: 'https://storage.example/first.pdf',
        public_id: 'resume-first',
        asset_id: 'asset-first',
        resource_type: 'raw',
        type: 'upload'
      }));

    const created = await getOrCreateResume(firstCandidateId, content, 'first.pdf');
    const reused = await getOrCreateResume(firstCandidateId, content, 'renamed-resume.pdf');

    expect(created._id.toString()).toBe(reused._id.toString());
    expect(created.fileHash).toBe(createHash('sha256').update(content).digest('hex'));
    expect(created.parsingStatus).toBe('COMPLETED');
    expect(created.parsedProfile.skills).toHaveLength(1);
    expect(created.parsedProfile.skills[0].name).toBe('TypeScript');
    expect(created.parsedProfile.skills[0].category).toBe('Programming Language');
    expect(created.modelVersion).toBe('test-model');
    expect(upload).toHaveBeenCalledTimes(1);
    expect(await Resume.countDocuments({ candidateId: firstCandidateId })).toBe(1);
  });

  it('keeps identical files separate across candidates and creates a new record for changed bytes', async () => {
    const upload = vi.spyOn(cloudinaryStorage, 'performCloudinaryUpload')
      .mockImplementation(async (_buffer, filename) => ({
        secure_url: `https://storage.example/${filename}`,
        public_id: filename,
        asset_id: `asset-${filename}`,
        resource_type: 'raw',
        type: 'upload'
      }));
    const sameContent = Buffer.from('%PDF-1.4 shared content');
    const differentContent = Buffer.from('%PDF-1.4 changed content');

    const firstCandidateResume = await getOrCreateResume(
      firstCandidateId,
      sameContent,
      'same.pdf'
    );
    const secondCandidateResume = await getOrCreateResume(
      secondCandidateId,
      sameContent,
      'same.pdf'
    );
    const changedResume = await getOrCreateResume(
      firstCandidateId,
      differentContent,
      'changed.pdf'
    );

    expect(firstCandidateResume._id.toString()).not.toBe(secondCandidateResume._id.toString());
    expect(firstCandidateResume._id.toString()).not.toBe(changedResume._id.toString());
    expect(firstCandidateResume.fileHash).toBe(secondCandidateResume.fileHash);
    expect(firstCandidateResume.fileHash).not.toBe(changedResume.fileHash);
    expect(upload).toHaveBeenCalledTimes(3);
  });

  it('reuses the concurrently created document after a duplicate-key error', async () => {
    const content = Buffer.from('%PDF-1.4 concurrent upload');
    const fileHash = createHash('sha256').update(content).digest('hex');
    let winnerId = '';

    vi.spyOn(cloudinaryStorage, 'performCloudinaryUpload')
      .mockImplementationOnce(async () => {
        const winner = await Resume.create({
          candidateId: firstCandidateId,
          fileHash,
          fileUrl: 'https://storage.example/winner.pdf',
          publicId: 'winner-public-id',
          assetId: 'winner-asset-id',
          resourceType: 'raw',
          deliveryType: 'upload',
          parsingStatus: 'PENDING'
        });
        winnerId = winner._id.toString();

        return {
          secure_url: 'https://storage.example/losing-upload.pdf',
          public_id: 'loser-public-id',
          asset_id: 'loser-asset-id',
          resource_type: 'raw',
          type: 'upload'
        };
      });

    const result = await getOrCreateResume(firstCandidateId, content, 'race.pdf');

    expect(result._id.toString()).toBe(winnerId);
    expect(result.publicId).toBe('winner-public-id');
    expect(await Resume.countDocuments({ candidateId: firstCandidateId, fileHash })).toBe(1);
  });
});
