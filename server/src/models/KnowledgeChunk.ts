import mongoose, { Document, Schema } from 'mongoose';

export interface IKnowledgeChunk extends Document {
  documentId: string;
  audience: 'candidate' | 'internal';
  sourceTitle: string;
  pageNumber: number;
  chunkIndex: number;
  text: string;
  embedding: number[];
  createdAt: Date;
  updatedAt: Date;
}

const knowledgeChunkSchema = new Schema<IKnowledgeChunk>(
  {
    documentId: { type: String, required: true, index: true },
    audience: {
      type: String,
      enum: ['candidate', 'internal'],
      required: true,
      index: true,
    },
    sourceTitle: { type: String, required: true },
    pageNumber: { type: Number, required: true },
    chunkIndex: { type: Number, required: true },
    text: { type: String, required: true },
    embedding: { type: [Number], required: true },
  },
  {
    timestamps: true,
    collection: 'knowledgechunks_bge_small_en_v1_5',
  }
);

export const KnowledgeChunk = mongoose.model<IKnowledgeChunk>(
  'KnowledgeChunk',
  knowledgeChunkSchema
);