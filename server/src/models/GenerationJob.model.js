import mongoose from 'mongoose';
import {
  GENERATION_MODE_VALUES,
  JOB_STATUS,
  JOB_STATUS_VALUES,
} from '../constants/generation.js';

const stageHistorySchema = new mongoose.Schema(
  {
    stage: { type: String, enum: JOB_STATUS_VALUES, required: true },
    message: { type: String, default: '' },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const generationJobSchema = new mongoose.Schema(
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
    paperId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'QuestionPaper',
      default: null,
    },
    patternId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ExaminationPattern',
      required: true,
    },
    syllabusDocumentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      default: null,
    },
    sourceDocumentIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Document' }],
      default: [],
    },
    mode: {
      type: String,
      enum: GENERATION_MODE_VALUES,
      required: true,
    },
    title: { type: String, default: '' },
    idempotencyKey: {
      type: String,
      default: '',
      index: true,
    },
    inputConfiguration: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    status: {
      type: String,
      enum: JOB_STATUS_VALUES,
      default: JOB_STATUS.QUEUED,
      index: true,
    },
    currentStage: {
      type: String,
      default: 'Queued for generation',
    },
    stageHistory: {
      type: [stageHistorySchema],
      default: [],
    },
    retryCount: { type: Number, default: 0, min: 0 },
    maxRetries: { type: Number, default: 3, min: 1 },
    errorDetails: {
      code: { type: String, default: '' },
      message: { type: String, default: '' },
      stage: { type: String, default: '' },
      at: { type: Date, default: null },
    },
    metrics: {
      startedAt: { type: Date, default: null },
      completedAt: { type: Date, default: null },
      durationMs: { type: Number, default: 0 },
      geminiCalls: { type: Number, default: 0 },
      questionsGenerated: { type: Number, default: 0 },
      answersGenerated: { type: Number, default: 0 },
      failedSlots: { type: [String], default: [] },
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.ownerId = String(ret.ownerId);
        ret.subjectId = String(ret.subjectId);
        ret.paperId = ret.paperId ? String(ret.paperId) : null;
        ret.patternId = String(ret.patternId);
        ret.syllabusDocumentId = ret.syllabusDocumentId ? String(ret.syllabusDocumentId) : null;
        ret.sourceDocumentIds = (ret.sourceDocumentIds || []).map(String);
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

generationJobSchema.index({ ownerId: 1, createdAt: -1 });
generationJobSchema.index({ ownerId: 1, idempotencyKey: 1 });

export const GenerationJob = mongoose.model('GenerationJob', generationJobSchema);
