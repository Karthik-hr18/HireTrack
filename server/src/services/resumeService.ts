
import { createHash } from 'crypto';
import mongoose from 'mongoose';
import { performCloudinaryUpload } from '../config/cloudinary';
import { IResume, Resume } from '../models/Resume';
import { parseResumeWithAI } from './aiServiceClient';

const isDuplicateKeyError = (error: unknown): boolean => (
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === 11000
);

/**
 * Parses a resume using the Python AI service.
 *
 * Atomically claims PENDING resumes so simultaneous requests
 * cannot trigger duplicate parsing.
 */
const processResume = async (
  resume: IResume,
  fileBuffer: Buffer,
  filename: string
): Promise<IResume> => {
  const claimedResume = await Resume.findOneAndUpdate(
    {
      _id: resume._id,
      parsingStatus: 'PENDING'
    },
    {
      $set: { parsingStatus: 'PROCESSING' }
    },
    { new: true }
  );

  // Another request may already be processing this resume.
  if (!claimedResume) {
    const latestResume = await Resume.findById(resume._id);
    return latestResume || resume;
  }

  try {
    const result = await parseResumeWithAI(fileBuffer, filename);

    claimedResume.parsedProfile = result.parsedProfile;
    claimedResume.modelVersion = result.modelVersion;
    claimedResume.parsingStatus = 'COMPLETED';
    claimedResume.parsedAt = new Date();

    await claimedResume.save();

    return claimedResume;
  } catch (error) {
    console.error('Resume AI parsing failed:', error);

    claimedResume.parsingStatus = 'FAILED';
    await claimedResume.save();

    return claimedResume;
  }
};

export const getOrCreateResume = async (
  candidateId: mongoose.Types.ObjectId,
  fileBuffer: Buffer,
  filename: string
): Promise<IResume> => {
  const fileHash = createHash('sha256')
    .update(fileBuffer)
    .digest('hex');

  const ownership = { candidateId, fileHash };

  const existingResume = await Resume.findOne(ownership);

  if (existingResume) {
    // Retry parsing if this resume was previously created
    // but its parsing process was never started.
    if (existingResume.parsingStatus === 'PENDING') {
      return processResume(existingResume, fileBuffer, filename);
    }

    return existingResume;
  }

  const uploadResult = await performCloudinaryUpload(
    fileBuffer,
    filename
  );

  let resume: IResume;

  try {
    resume = await Resume.create({
      ...ownership,
      fileUrl: uploadResult.secure_url,
      publicId: uploadResult.public_id || '',
      assetId: uploadResult.asset_id || '',
      resourceType: uploadResult.resource_type || 'raw',
      deliveryType: uploadResult.type || 'upload',
      parsingStatus: 'PENDING'
    });
  } catch (error) {
    if (!isDuplicateKeyError(error)) {
      throw error;
    }

    const winningResume = await Resume.findOne(ownership);

    if (!winningResume) {
      throw error;
    }

    resume = winningResume;
  }

  // Parse both newly created resumes and PENDING records
  // recovered after a duplicate-key race.
  if (resume.parsingStatus === 'PENDING') {
    return processResume(resume, fileBuffer, filename);
  }

  return resume;
};
