import { Request, Response, NextFunction } from 'express';
import { Job } from '../models/Job';
import { Application } from '../models/Application';
import { ActivityLog } from '../models/ActivityLog';
import { CreateJobSchema, UpdateJobSchema } from '@hiretrack/shared';
import { analyzeJobWithAI } from '../services/aiServiceClient';
import mongoose from 'mongoose';

const processJobAnalysis = async (job: InstanceType<typeof Job>) => {
  job.aiAnalysis = {
    status: 'PROCESSING',
    requirements: {
      skills: [],
      qualifications: [],
      experienceRequirements: []
    }
  };

  await job.save();

  try {
    const result = await analyzeJobWithAI({
      title: job.title,
      description: job.description,
      requirements: job.requirements,
      minExperience: job.minExperience,
      maxExperience: job.maxExperience
    });

    job.aiAnalysis = {
      status: 'COMPLETED',
      requirements: result.analysis,
      modelVersion: result.modelVersion,
      promptVersion: 'job-analysis-v2',
      analyzedAt: new Date()
    };

  } catch (error) {
    console.error('Job AI analysis failed:', error);

    job.aiAnalysis = {
      status: 'FAILED',
      requirements: {
        skills: [],
        qualifications: [],
        experienceRequirements: []
      },
      promptVersion: 'job-analysis-v2'
    };
  }

  await job.save();
};

export const createJob = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required', code: 'UNAUTHORIZED' });
    }

    const validatedData = CreateJobSchema.parse(req.body);

    const job = await Job.create({
      ...validatedData,
      status: 'open',
      createdBy: new mongoose.Types.ObjectId(req.user.id),
      deletedAt: null
    });

    await processJobAnalysis(job);

    // Write to ActivityLog
    await ActivityLog.create({
      entityType: 'job',
      entityId: job._id,
      action: 'job_created',
      actor: new mongoose.Types.ObjectId(req.user.id),
      metadata: { title: job.title }
    });

    return res.status(201).json(job);
  } catch (error) {
    return next(error);
  }
};

export const getPublicJobs = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || 100, 100);
    const skip = (page - 1) * limit;
    const cursor = req.query.cursor as string | undefined;

    const query: Record<string, unknown> = {
      status: 'open',
      deletedAt: null
    };

    if (cursor && mongoose.Types.ObjectId.isValid(cursor)) {
      query._id = { $lt: new mongoose.Types.ObjectId(cursor) };
    }

    if (req.query.search && typeof req.query.search === 'string' && req.query.search.trim()) {
      query.$text = { $search: req.query.search.trim() };
    }

    const [jobs, total] = await Promise.all([
      Job.find(query)
        .sort({ createdAt: -1, _id: -1 }) // Stable secondary sort on _id prevents page jitter
        .skip(cursor ? 0 : skip)
        .limit(limit)
        .populate('createdBy', 'name email role'),
      Job.countDocuments(query)
    ]);

    let resultJobs: unknown[] = jobs;
    if (req.query.includeCounts === 'true') {
      const counts = await Application.aggregate([
        { $group: { _id: '$job', count: { $sum: 1 } } }
      ]);
      const countMap = new Map(counts.map((c) => [c._id?.toString(), c.count]));
      resultJobs = jobs.map((j) => {
        const obj = j.toObject();
        return { ...obj, candidateCount: countMap.get(j._id.toString()) || 0 };
      });
    }

    const lastJob = jobs[jobs.length - 1];
    const nextCursor = lastJob ? lastJob._id.toString() : null;

    return res.status(200).json({
      jobs: resultJobs,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      nextCursor,
      hasMore: cursor ? jobs.length === limit : (page * limit < total)
    });
  } catch (error) {
    return next(error);
  }
};

export const getManageJobs = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || 25, 100);
    const skip = (page - 1) * limit;

    const query: Record<string, unknown> = {
      deletedAt: null
    };

    if (req.query.status === 'open' || req.query.status === 'closed') {
      query.status = req.query.status;
    }

    if (req.query.search && typeof req.query.search === 'string' && req.query.search.trim()) {
      query.$text = { $search: req.query.search.trim() };
    }

    const [jobs, total] = await Promise.all([
      Job.find(query)
        .sort({ createdAt: -1, _id: -1 }) // Stable secondary sort on _id prevents page jitter
        .skip(skip)
        .limit(limit)
        .populate('createdBy', 'name email role'),
      Job.countDocuments(query)
    ]);

    return res.status(200).json({
      jobs,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    });
  } catch (error) {
    return next(error);
  }
};

export const getJobById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid Job ID', code: 'BAD_REQUEST' });
    }

    const job = await Job.findOne({ _id: id, deletedAt: null }).populate('createdBy', 'name email role');
    if (!job) {
      return res.status(404).json({ message: 'Job posting not found', code: 'NOT_FOUND' });
    }

    // Gating for closed jobs
    if (job.status === 'closed') {
      const isStaff = req.user && (req.user.role === 'recruiter' || req.user.role === 'admin');
      if (!isStaff) {
        return res.status(404).json({ message: 'Job posting is currently closed', code: 'NOT_FOUND' });
      }
    }

    return res.status(200).json(job);
  } catch (error) {
    return next(error);
  }
};

export const updateJob = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required', code: 'UNAUTHORIZED' });
    }

    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid Job ID', code: 'BAD_REQUEST' });
    }

    const validatedData = UpdateJobSchema.parse(req.body);

    const job = await Job.findOne({ _id: id, deletedAt: null });
    if (!job) {
      return res.status(404).json({ message: 'Job posting not found', code: 'NOT_FOUND' });
    }

    // Row-level ownership check (IDOR protection): non-admin recruiters can only modify their own job postings
    const isOwner = job.createdBy && job.createdBy.toString() === req.user.id;
    const isAdmin = req.user.role === 'admin';
    if (!isOwner && !isAdmin) {
      return res.status(403).json({
        message: 'You are not authorized to modify job postings owned by other recruiters',
        code: 'FORBIDDEN_OWNERSHIP'
      });
    }

    const previousStatus = job.status;
    const shouldReanalyze =
      (validatedData.title !== undefined &&
        validatedData.title !== job.title) ||
      (validatedData.description !== undefined &&
        validatedData.description !== job.description) ||
      (validatedData.requirements !== undefined &&
        validatedData.requirements !== job.requirements) ||
      (validatedData.minExperience !== undefined &&
        validatedData.minExperience !== job.minExperience) ||
      (validatedData.maxExperience !== undefined &&
        validatedData.maxExperience !== job.maxExperience);

    // Apply updates
    Object.assign(job, validatedData);
    await job.save();

    if (shouldReanalyze) {
      await processJobAnalysis(job);
    }

    // Log update action
    const metadata: Record<string, unknown> = { title: job.title };
    if (validatedData.status && validatedData.status !== previousStatus) {
      metadata.statusChange = { from: previousStatus, to: validatedData.status };
    }

    await ActivityLog.create({
      entityType: 'job',
      entityId: job._id,
      action: 'job_updated',
      actor: new mongoose.Types.ObjectId(req.user.id),
      metadata
    });

    const updatedJob = await Job.findById(job._id).populate('createdBy', 'name email role');
    return res.status(200).json(updatedJob);
  } catch (error) {
    return next(error);
  }
};

export const deleteJob = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required', code: 'UNAUTHORIZED' });
    }

    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid Job ID', code: 'BAD_REQUEST' });
    }

    const job = await Job.findOne({ _id: id, deletedAt: null });
    if (!job) {
      return res.status(404).json({ message: 'Job posting not found', code: 'NOT_FOUND' });
    }

    // Row-level ownership check (IDOR protection): non-admin recruiters can only delete their own job postings
    const isOwner = job.createdBy && job.createdBy.toString() === req.user.id;
    const isAdmin = req.user.role === 'admin';
    if (!isOwner && !isAdmin) {
      return res.status(403).json({
        message: 'You are not authorized to delete job postings owned by other recruiters',
        code: 'FORBIDDEN_OWNERSHIP'
      });
    }

    job.deletedAt = new Date();
    await job.save();

    // Log soft delete action
    await ActivityLog.create({
      entityType: 'job',
      entityId: job._id,
      action: 'job_deleted',
      actor: new mongoose.Types.ObjectId(req.user.id),
      metadata: { title: job.title }
    });

    return res.status(200).json(job);
  } catch (error) {
    return next(error);
  }
};
