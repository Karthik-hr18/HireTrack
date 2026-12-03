import { Router } from 'express';
import { handleCandidateChat } from '../controllers/assistantController';

const router = Router();

router.post('/chat', handleCandidateChat);

export default router;