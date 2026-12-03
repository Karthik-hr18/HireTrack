import { NextFunction, Request, Response } from 'express';
import { assistantChatRequestSchema } from '@hiretrack/shared';
import { askCandidateAssistant } from '../services/rag_service';

export async function handleCandidateChat(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = assistantChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        message: parsed.error.issues[0]?.message || 'Invalid chat request.',
      });
      return;
    }

    const result = await askCandidateAssistant(parsed.data.question);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}