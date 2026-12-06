import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { createScorecardSchema } from '@hiretrack/shared';
import { Application } from '../models/Application';
import { Job } from '../models/Job';
import { Resume } from '../models/Resume';
import {
  generateInterviewGuideWithAI,
  generateInterviewSummaryWithAI
} from '../services/aiClient';

const findApplication = async (id: string) => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return { error: 'Invalid application ID.', statusCode: 400 };
  }
  const application = await Application.findById(id);
  if (!application) {
    return { error: 'Application not found.', statusCode: 404 };
  }
  return { application };
};

const loadInterviewContext = async (application: InstanceType<typeof Application>) => {
  if (!application.resumeId) {
    throw Object.assign(new Error('Application has no linked resume.'), { statusCode: 409 });
  }
  const [resume, job] = await Promise.all([
    Resume.findById(application.resumeId),
    Job.findById(application.job)
  ]);
  if (!resume || resume.parsingStatus !== 'COMPLETED') {
    throw Object.assign(new Error('Resume parsing must complete before interview AI can run.'), { statusCode: 409 });
  }
  if (!job) {
    throw Object.assign(new Error('Associated job was not found.'), { statusCode: 404 });
  }
  return {
    resume,
    job,
    jobData: {
      title: job.title,
      description: job.description,
      requirements: job.requirements || '',
      minExperience: job.minExperience,
      maxExperience: job.maxExperience,
      analysis: job.aiAnalysis?.requirements || null
    }
  };
};

export const generateApplicationInterviewGuide = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const found = await findApplication(req.params.id);
    if ('error' in found) {
      const statusCode = found.statusCode ?? 400;
      return res.status(statusCode).json({
        message: found.error,
        code: statusCode === 404 ? 'NOT_FOUND' : 'BAD_REQUEST'
      });
    }

    const { application } = found;
    const force = req.query.force === 'true';
    if (application.interviewGuide && !force) {
      return res.status(200).json({ guide: application.interviewGuide, application });
    }

    const { resume, jobData } = await loadInterviewContext(application);
    const guide = await generateInterviewGuideWithAI({
      jobData,
      resumeData: resume.parsedProfile
    });

    application.interviewGuide = {
      ...guide,
      generatedAt: new Date()
    };
    await application.save();

    return res.status(200).json({ guide: application.interviewGuide, application });
  } catch (error) {
    return next(error);
  }
};

export const addApplicationInterviewScorecard = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required.', code: 'UNAUTHORIZED' });
    }
    const found = await findApplication(req.params.id);
    if ('error' in found) {
      const statusCode = found.statusCode ?? 400;
      return res.status(statusCode).json({
        message: found.error,
        code: statusCode === 404 ? 'NOT_FOUND' : 'BAD_REQUEST'
      });
    }

    const parsed = createScorecardSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: 'Scorecard validation failed.',
        code: 'BAD_REQUEST',
        errors: parsed.error.issues
      });
    }

    const scorecard = {
      _id: new mongoose.Types.ObjectId(),
      ...parsed.data,
      reviewerId: new mongoose.Types.ObjectId(req.user.id),
      submittedAt: new Date()
    };
    found.application.scorecards.push(scorecard);
    found.application.aiInterviewSummary = null;
    await found.application.save();

    return res.status(201).json({
      scorecard: found.application.scorecards[found.application.scorecards.length - 1],
      applicationId: found.application._id
    });
  } catch (error) {
    return next(error);
  }
};

export const generateApplicationInterviewSummary = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const found = await findApplication(req.params.id);
    if ('error' in found) {
      const statusCode = found.statusCode ?? 400;
      return res.status(statusCode).json({
        message: found.error,
        code: statusCode === 404 ? 'NOT_FOUND' : 'BAD_REQUEST'
      });
    }
    const { application } = found;

    if (application.scorecards.length < 1) {
      return res.status(400).json({
        message: 'Submit at least one structured scorecard before drafting a hiring summary.',
        code: 'SCORECARD_REQUIRED'
      });
    }
    if (application.aiInterviewSummary && req.query.force !== 'true') {
      return res.status(200).json({
        summary: application.aiInterviewSummary,
        application
      });
    }

    const { resume, jobData } = await loadInterviewContext(application);
    const scorecards = application.scorecards.map((scorecard) => ({
      stageName: scorecard.stageName,
      overallRecommendation: scorecard.overallRecommendation,
      criteriaRatings: scorecard.criteriaRatings,
      questionResponses: scorecard.questionResponses,
      overallNotes: scorecard.overallNotes,
      concernsOrGaps: scorecard.concernsOrGaps
    }));
    const summary = await generateInterviewSummaryWithAI({
      jobData,
      resumeData: resume.parsedProfile,
      scorecards
    });

    application.aiInterviewSummary = {
      ...summary,
      generatedAt: new Date()
    };
    await application.save();

    return res.status(200).json({ summary: application.aiInterviewSummary, application });
  } catch (error) {
    return next(error);
  }
};
