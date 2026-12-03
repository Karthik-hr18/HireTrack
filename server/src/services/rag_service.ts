import { AssistantChatResponse } from '@hiretrack/shared';
import { KnowledgeChunk } from '../models/KnowledgeChunk';
import { embedRagQuery, generateRagAnswer } from './aiServiceClient';

const TOP_K = 4;
const MIN_SIMILARITY_THRESHOLD = 0.55;
const EMBEDDING_DIMENSIONS = 384;
const FALLBACK_MESSAGE =
  "I don't have that specific information in our hiring guides. Please reach out to our recruiting team for details.";

function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (
    vecA.length !== EMBEDDING_DIMENSIONS ||
    vecB.length !== EMBEDDING_DIMENSIONS
  ) {
    return 0;
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i += 1) {
    const a = vecA[i];
    const b = vecB[i];
    dotProduct += a * b;
    normA += a * a;
    normB += b * b;
  }

  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  return denominator === 0 ? 0 : dotProduct / denominator;
}

export async function askCandidateAssistant(
  question: string
): Promise<AssistantChatResponse> {
  // 1. Convert user question into a query vector
  const queryVector = await embedRagQuery(question);
  if (queryVector.length !== EMBEDDING_DIMENSIONS) {
    throw new Error('Candidate assistant query embedding must contain 384 dimensions.');
  }

  // 2. Hard-filter to candidate-scoped chunks only
  const candidateChunks = await KnowledgeChunk.find({ audience: 'candidate' })
    .select('sourceTitle pageNumber text embedding')
    .lean();

  if (candidateChunks.length === 0) {
    return { answer: FALLBACK_MESSAGE, citations: [] };
  }

  // 3. Score and pick top-K relevant passages above threshold
  const ranked = candidateChunks
    .map((chunk) => ({
      sourceTitle: chunk.sourceTitle,
      pageNumber: chunk.pageNumber,
      text: chunk.text,
      score: cosineSimilarity(queryVector, chunk.embedding),
    }))
    .filter((item) => item.score >= MIN_SIMILARITY_THRESHOLD)
    .sort((a, b) => b.score - a.score)
    .slice(0, TOP_K);

  // 4. Answerability gate: skip LLM generation if nothing matched
  if (ranked.length === 0) {
    return { answer: FALLBACK_MESSAGE, citations: [] };
  }

  // 5. Generate grounded answer with citations
  return generateRagAnswer(
    question,
    ranked.map(({ sourceTitle, pageNumber, text }) => ({
      sourceTitle,
      pageNumber,
      text,
    }))
  );
}