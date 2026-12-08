import { Router } from 'express';
import { scheduleInterview, getAdminInterviews } from '../controllers/interviewController';
import { submitScorecard } from '../controllers/scorecardController';
import { authenticate, authorize, requireVerifiedEmail } from '../middleware/auth';

const router = Router();

// Routes for managing interviews (Recruiters & Admins)
router.post('/', authenticate, requireVerifiedEmail, authorize('recruiter', 'admin'), scheduleInterview);
router.get('/mine', authenticate, authorize('recruiter', 'admin'), getAdminInterviews);

// Scorecard submission by recruiters and administrators
router.post('/:id/scorecard', authenticate, requireVerifiedEmail, authorize('recruiter', 'admin'), submitScorecard);

export default router;
