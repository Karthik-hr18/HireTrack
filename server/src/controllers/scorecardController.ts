import { Request, Response, NextFunction } from 'express';
import { Scorecard } from '../models/Scorecard';
import { Interview } from '../models/Interview';
import { Application } from '../models/Application';
import { ActivityLog } from '../models/ActivityLog';
import { ConductInterviewScorecardSchema } from '@hiretrack/shared';
import mongoose from 'mongoose';
import { generateAndCacheInterviewSummary } from '../services/applicationInterviewService';
import type { IApplicationScorecard } from '../models/Application';

export const submitScorecard = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required', code: 'UNAUTHORIZED' });
    }

    const { id } = req.params; // Interview ID
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid Interview ID', code: 'BAD_REQUEST' });
    }

    const validatedData = ConductInterviewScorecardSchema.parse(req.body);
    const { 
      recommendation, 
      comments, 
      ratings,
      questionResponses,
      concernsOrGaps,
      communication,
      cultureFit,
      salaryExpectation,
      salaryOffered 
    } = validatedData;

    // Check if Interview exists
    const interview = await Interview.findById(id);
    if (!interview) {
      return res.status(404).json({ message: 'Interview panel not found', code: 'NOT_FOUND' });
    }

    if (req.user.role !== 'admin' && req.user.role !== 'recruiter') {
      return res.status(403).json({
        message: 'Only recruiters and admins can submit an interview scorecard.',
        code: 'FORBIDDEN'
      });
    }

    // Verify status is scheduled
    if (interview.status !== 'scheduled') {
      return res.status(400).json({
        message: 'This interview scorecard has already been submitted or completed.',
        code: 'BAD_REQUEST'
      });
    }

    // Retrieve related Application and Candidate
    const application = await Application.findById(interview.application).populate('candidate');
    if (!application) {
      return res.status(404).json({ message: 'Application profile not found', code: 'NOT_FOUND' });
    }

    // Validate recommendation matches interview type
    if (interview.type === 'technical') {
      if (recommendation !== 'pass' && recommendation !== 'reject') {
        return res.status(400).json({
          message: 'Technical scorecard recommendation must be either "pass" or "reject".',
          code: 'BAD_REQUEST'
        });
      }
    } else if (interview.type === 'hr') {
      if (recommendation !== 'hire' && recommendation !== 'reject') {
        return res.status(400).json({
          message: 'HR scorecard recommendation must be either "hire" or "reject".',
          code: 'BAD_REQUEST'
        });
      }
    }

    const candidateUser = application.candidate as unknown as { email?: string; name?: string };
    const currentStage = application.stage;

    // Create the Scorecard document
    const scorecard = await Scorecard.create({
      interview: interview._id,
      recommendation,
      comments,
      ratings: ratings || {},
      communication,
      cultureFit,
      salaryExpectation,
      salaryOffered,
      submittedBy: new mongoose.Types.ObjectId(req.user.id)
    });

    const criterionRatings = [
      {
        criterion: 'Technical & Problem Solving',
        score: ratings?.technical ?? 3,
        evidenceNote: ''
      },
      {
        criterion: 'Communication & Articulation',
        score: communication ?? 3,
        evidenceNote: ''
      },
      {
        criterion: 'Culture Alignment & Collaboration',
        score: cultureFit ?? 3,
        evidenceNote: ''
      }
    ];
    const structuredScorecard: IApplicationScorecard = {
      _id: new mongoose.Types.ObjectId(),
      reviewerId: new mongoose.Types.ObjectId(req.user.id),
      stageName: interview.type === 'technical' ? 'Technical Interview' : 'HR Interview',
      overallRecommendation: recommendation === 'reject' ? 'no_hire' : 'hire',
      criteriaRatings: criterionRatings,
      questionResponses,
      overallNotes: comments,
      concernsOrGaps,
      submittedAt: new Date()
    };
    application.scorecards.push(structuredScorecard);
    application.aiInterviewSummary = null;
    application.aiInterviewSummaryStatus = 'PENDING';
    application.aiInterviewSummaryError = null;

    // Mark Interview as completed
    interview.status = 'completed';
    await interview.save();

    let nextStage: string;

    // Process pipeline stage transitions based on interview type and scorecard result
    if (interview.type === 'technical') {
      if (recommendation === 'reject') {
        nextStage = 'rejected';
        application.stage = 'rejected';
        application.rejectionReason = 'skills_mismatch';
        application.rejectionNote = comments;

        // Log mock rejection email
        console.log(`\n======================================================`);
        console.log(`✉️ MOCK EMAIL DISPATCH FOR: ${candidateUser?.email || 'unknown@candidate.com'}`);
        console.log(`Subject: Application Update - HireTrack`);
        console.log(`Dear ${candidateUser?.name || 'Candidate'},`);
        console.log(`Thank you for your interest in the position. We have decided to pursue other candidatures at this time.`);
        console.log(`======================================================\n`);
      } else {
        // 'pass'
        nextStage = 'technical_interview_completed';
        application.stage = 'technical_interview_completed';
      }
    } else {
      // 'hr'
      if (recommendation === 'reject') {
        nextStage = 'rejected';
        application.stage = 'rejected';
        application.rejectionReason = 'skills_mismatch';
        application.rejectionNote = comments;

        // Log mock rejection email
        console.log(`\n======================================================`);
        console.log(`✉️ MOCK EMAIL DISPATCH FOR: ${candidateUser?.email || 'unknown@candidate.com'}`);
        console.log(`Subject: Application Update - HireTrack`);
        console.log(`Dear ${candidateUser?.name || 'Candidate'},`);
        console.log(`Thank you for interviewing. We regret to inform you that we will not be moving forward with your application.`);
        console.log(`======================================================\n`);
      } else {
        // 'hire'
        nextStage = 'offer';
        application.stage = 'offer';

        // Log mock offer email
        console.log(`\n======================================================`);
        console.log(`✉️ MOCK EMAIL DISPATCH FOR: ${candidateUser?.email || 'unknown@candidate.com'}`);
        console.log(`Subject: Offer of Employment - HireTrack`);
        console.log(`Dear ${candidateUser?.name || 'Candidate'},`);
        console.log(`We are excited to extend an offer of employment. Details have been updated in your candidate portal.`);
        console.log(`======================================================\n`);
      }
    }

    await application.save();

    // Log the stage change activity log
    await ActivityLog.create({
      entityType: 'application',
      entityId: application._id,
      action: 'stage_changed',
      actor: new mongoose.Types.ObjectId(req.user.id),
      metadata: { from: currentStage, to: nextStage }
    });

    // Log the scorecard submission activity log
    await ActivityLog.create({
      entityType: 'application',
      entityId: application._id,
      action: 'scorecard_submitted',
      actor: new mongoose.Types.ObjectId(req.user.id),
      metadata: { interviewId: interview._id, recommendation, interviewType: interview.type }
    });

    const populatedScorecard = await Scorecard.findById(scorecard._id)
      .populate('submittedBy', 'name email role')
      .populate({
        path: 'interview',
        populate: { path: 'application', select: 'stage' }
      });

    let summaryGenerated = false;
    try {
      await generateAndCacheInterviewSummary(application);
      summaryGenerated = true;
    } catch (summaryError) {
      console.error('AI interview summary generation failed after scorecard submission:', summaryError);
      application.aiInterviewSummaryStatus = 'FAILED';
      application.aiInterviewSummaryError = 'The scorecard was saved, but the AI summary could not be generated.';
      await application.save();
    }

    const responseData = populatedScorecard?.toObject() ?? scorecard.toObject();
    return res.status(201).json({
      ...responseData,
      summaryGenerated,
      summaryError: application.aiInterviewSummaryError,
      aiInterviewSummary: application.aiInterviewSummary
    });
  } catch (error) {
    return next(error);
  }
};
