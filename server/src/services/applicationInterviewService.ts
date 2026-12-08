import { Application } from '../models/Application';
import { Job } from '../models/Job';
import { Resume } from '../models/Resume';
import { generateInterviewSummaryWithAI } from './aiClient';

export const loadInterviewContext = async (
  application: InstanceType<typeof Application>
) => {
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

export const generateAndCacheInterviewSummary = async (
  application: InstanceType<typeof Application>
) => {
  if (application.scorecards.length < 1) {
    throw Object.assign(new Error('Submit at least one structured scorecard before drafting a hiring summary.'), {
      statusCode: 400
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
  application.aiInterviewSummaryStatus = 'COMPLETED';
  application.aiInterviewSummaryError = null;
  await application.save();
  return application.aiInterviewSummary;
};
