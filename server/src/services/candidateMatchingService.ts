
import mongoose from 'mongoose';
import { Application } from '../models/Application';
import { Resume } from '../models/Resume';
import { Job } from '../models/Job';
import { matchCandidateWithAI } from './aiServiceClient';

const PROMPT_VERSION = 'candidate-matching-v1';

const normalize = (value: string): string =>
  value.trim().toLowerCase();

export const processCandidateMatching = async (
  applicationId: mongoose.Types.ObjectId
): Promise<void> => {
  // Atomically claim this application for matching.
  const claimedApplication = await Application.findOneAndUpdate(
    {
      _id: applicationId,
      'aiMatching.status': 'PENDING'
    },
    {
      $set: {
        'aiMatching.status': 'PROCESSING',
        'aiMatching.matchedSkills': [],
        'aiMatching.missingEvidence': [],
        'aiMatching.explanation': ''
      }
    },
    { new: true }
  );

  if (!claimedApplication) {
    return;
  }

  try {
    if (!claimedApplication.resumeId) {
      throw new Error('Application does not have an associated resume.');
    }

    const [resume, job] = await Promise.all([
      Resume.findById(claimedApplication.resumeId),
      Job.findById(claimedApplication.job)
    ]);

    if (!resume) {
      throw new Error('Associated resume was not found.');
    }

    if (!job) {
      throw new Error('Associated job was not found.');
    }

    if (resume.parsingStatus !== 'COMPLETED') {
      throw new Error('Resume parsing has not completed.');
    }

    if (
      !job.aiAnalysis ||
      job.aiAnalysis.status !== 'COMPLETED'
    ) {
      throw new Error('Job analysis has not completed.');
    }

    const requiredSkills = job.aiAnalysis.requirements.skills;

    const result = await matchCandidateWithAI({
      jobTitle: job.title,
      resumeProfile: resume.parsedProfile,
      jobAnalysis: job.aiAnalysis.requirements
    });

    // Only accept skills that actually exist in the job requirements.
    const requiredSkillMap = new Map(
      requiredSkills.map(skill => [
        normalize(skill.name),
        skill
      ])
    );

    const returnedMatchedSkills = new Set(
      result.assessment.matchedSkills
        .filter((skill): skill is string => typeof skill === 'string')
        .map(normalize)
    );

    const matchedSkills = requiredSkills
      .filter(skill => returnedMatchedSkills.has(normalize(skill.name)))
      .map(skill => skill.name);

    const missingSkills = requiredSkills
      .filter(skill => !returnedMatchedSkills.has(normalize(skill.name)))
      .map(skill => skill.name);

    // Calculate a deterministic weighted skill-evidence score.
    const weights = {
      HIGH: 3,
      MEDIUM: 2,
      LOW: 1
    };

    const totalWeight = requiredSkills.reduce(
      (total, skill) => total + weights[skill.importance],
      0
    );

    const matchedWeight = requiredSkills
      .filter(skill => matchedSkills.includes(skill.name))
      .reduce(
        (total, skill) => total + weights[skill.importance],
        0
      );

    const score = totalWeight > 0
      ? Math.round((matchedWeight / totalWeight) * 100)
      : 0;

    // Keep additional evidence gaps from the AI response,
    // but do not duplicate skill gaps.
    const additionalMissingEvidence = (
      result.assessment.missingEvidence || []
    )
      .filter((item): item is string => typeof item === 'string')
      .map(item => item.trim())
      .filter(Boolean)
      .filter(
        item => !missingSkills.some(
          skill => normalize(skill) === normalize(item)
        )
      );

    await Application.updateOne(
      { _id: applicationId },
      {
        $set: {
          'aiMatching.status': 'COMPLETED',
          'aiMatching.score': score,
          'aiMatching.matchedSkills': matchedSkills,
          'aiMatching.missingEvidence': [
            ...missingSkills,
            ...additionalMissingEvidence
          ],
          'aiMatching.explanation': result.assessment.explanation,
          'aiMatching.modelVersion': result.modelVersion,
          'aiMatching.promptVersion': result.promptVersion || PROMPT_VERSION,
          'aiMatching.assessedAt': new Date()
        }
      }
    );

  } catch (error) {
    console.error('Candidate-job matching failed:', error);

    await Application.updateOne(
      { _id: applicationId },
      {
        $set: {
          'aiMatching.status': 'FAILED',
          'aiMatching.explanation':
            'AI matching could not be completed. The assessment can be retried later.',
          'aiMatching.promptVersion': PROMPT_VERSION
        }
      }
    );
  }
};
