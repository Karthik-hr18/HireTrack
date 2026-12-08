import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { createScorecardSchema } from '@hiretrack/shared';
import { Application } from '../models/Application';
import {
  generateInterviewGuideWithAI
} from '../services/aiClient';
import {
  generateAndCacheInterviewSummary,
  loadInterviewContext
} from '../services/applicationInterviewService';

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
    found.application.aiInterviewSummaryStatus = 'PENDING';
    found.application.aiInterviewSummaryError = null;
    await found.application.save();

    let summaryGenerated = false;
    try {
      await generateAndCacheInterviewSummary(found.application);
      summaryGenerated = true;
    } catch (summaryError) {
      console.error('AI interview summary generation failed after scorecard submission:', summaryError);
      found.application.aiInterviewSummaryStatus = 'FAILED';
      found.application.aiInterviewSummaryError = 'The scorecard was saved, but the AI summary could not be generated.';
      await found.application.save();
    }

    return res.status(201).json({
      scorecard: found.application.scorecards[found.application.scorecards.length - 1],
      applicationId: found.application._id,
      summaryGenerated,
      summaryError: found.application.aiInterviewSummaryError,
      summary: found.application.aiInterviewSummary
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

    application.aiInterviewSummaryStatus = 'PENDING';
    application.aiInterviewSummaryError = null;
    await application.save();
    try {
      await generateAndCacheInterviewSummary(application);
    } catch (error) {
      application.aiInterviewSummaryStatus = 'FAILED';
      application.aiInterviewSummaryError = 'The AI summary could not be generated. Try again from the Conduct Interview workspace.';
      await application.save();
      return next(error);
    }

    return res.status(200).json({ summary: application.aiInterviewSummary, application });
  } catch (error) {
    return next(error);
  }
};
