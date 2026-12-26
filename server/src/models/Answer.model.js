import mongoose from 'mongoose';
import { REVIEW_STATUS, REVIEW_STATUS_VALUES } from '../constants/generation.js';

const markingCriterionSchema = new mongoose.Schema(
  {
    criterion: { type: String, required: true, trim: true },
    marks: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const answerSourceRefSchema = new mongoose.Schema(
  {
    chunkId: { type: mongoose.Schema.Types.ObjectId, ref: 'ContentChunk', default: null },
    documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null },
    documentTitle: { type: String, default: '' },
    pageNumber: { type: Number, default: null },
    slideNumber: { type: Number, default: null },
    extractionMethod: { type: String, default: '' },
    excerpt: { type: String, default: '' },
  },
  { _id: false }
);

const answerSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    answerKeyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AnswerKey',
      required: true,
      index: true,
    },
    paperId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'QuestionPaper',
      required: true,
      index: true,
    },
    questionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Question',
      required: true,
      unique: true,
      index: true,
    },
    questionNumber: { type: Number, required: true },
    displayLabel: { type: String, required: true },
    allocatedMarks: { type: Number, required: true, min: 0 },
    correctAnswer: { type: String, required: true, trim: true },
    explanation: { type: String, default: '', trim: true },
    expectedAnswerPoints: { type: [String], default: [] },
    markingScheme: { type: [markingCriterionSchema], default: [] },
    stepByStepSolution: { type: String, default: '' },
    codeSolution: {
      language: { type: String, default: '' },
      code: { type: String, default: '' },
      expectedOutput: { type: String, default: '' },
    },
    alternativeAcceptableAnswers: { type: [String], default: [] },
    sourceReferences: { type: [answerSourceRefSchema], default: [] },
    evidenceNote: { type: String, default: '' },
    reviewStatus: {
      type: String,
      enum: REVIEW_STATUS_VALUES,
      default: REVIEW_STATUS.GENERATED,
      index: true,
    },
    validationNotes: { type: [String], default: [] },
    needsRegeneration: { type: Boolean, default: false },
    facultyEdited: { type: Boolean, default: false },
    lastEditedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.ownerId = String(ret.ownerId);
        ret.answerKeyId = String(ret.answerKeyId);
        ret.paperId = String(ret.paperId);
        ret.questionId = String(ret.questionId);
        ret.sourceReferences = (ret.sourceReferences || []).map((r) => ({
          ...r,
          chunkId: r.chunkId ? String(r.chunkId) : null,
          documentId: r.documentId ? String(r.documentId) : null,
        }));
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

answerSchema.index({ paperId: 1, questionNumber: 1 });

export const Answer = mongoose.model('Answer', answerSchema);
