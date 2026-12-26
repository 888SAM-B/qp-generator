import mongoose from 'mongoose';
import {
  DOCUMENT_TYPE_VALUES,
  EMBEDDING_STATUS,
  EXTRACTION_METHOD,
} from '../constants/roles.js';

const contentChunkSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      required: true,
      index: true,
    },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      required: true,
      index: true,
    },
    documentType: {
      type: String,
      enum: DOCUMENT_TYPE_VALUES,
      required: true,
      index: true,
    },
    unit: {
      type: String,
      default: 'Unassigned',
      trim: true,
      index: true,
    },
    topic: {
      type: String,
      default: '',
      trim: true,
    },
    subtopic: {
      type: String,
      default: '',
      trim: true,
    },
    heading: {
      type: String,
      default: '',
      trim: true,
    },
    content: {
      type: String,
      required: true,
    },
    charCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    tokenEstimate: {
      type: Number,
      default: 0,
      min: 0,
    },
    pageNumber: {
      type: Number,
      default: null,
      min: 1,
    },
    pageEnd: {
      type: Number,
      default: null,
      min: 1,
    },
    slideNumber: {
      type: Number,
      default: null,
      min: 1,
    },
    chunkIndex: {
      type: Number,
      required: true,
      min: 0,
    },
    extractionMethod: {
      type: String,
      enum: [
        EXTRACTION_METHOD.NATIVE,
        EXTRACTION_METHOD.OCR,
        EXTRACTION_METHOD.HYBRID,
        EXTRACTION_METHOD.MANUAL,
      ],
      default: EXTRACTION_METHOD.NATIVE,
      required: true,
    },
    ocrConfidence: {
      type: Number,
      default: null,
    },
    uncertainUnit: {
      type: Boolean,
      default: false,
    },
    embeddingStatus: {
      type: String,
      enum: Object.values(EMBEDDING_STATUS),
      default: EMBEDDING_STATUS.PENDING,
      index: true,
    },
    embedding: {
      type: [Number],
      select: false,
      default: undefined,
    },
    embeddingModel: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.ownerId = String(ret.ownerId);
        ret.subjectId = String(ret.subjectId);
        ret.documentId = String(ret.documentId);
        delete ret._id;
        delete ret.__v;
        delete ret.embedding;
        return ret;
      },
    },
  }
);

contentChunkSchema.index({ documentId: 1, chunkIndex: 1 }, { unique: true });
contentChunkSchema.index({ ownerId: 1, subjectId: 1, documentType: 1, unit: 1 });
contentChunkSchema.index({ content: 'text', topic: 'text', heading: 'text', subtopic: 'text' });

export const ContentChunk = mongoose.model('ContentChunk', contentChunkSchema);
