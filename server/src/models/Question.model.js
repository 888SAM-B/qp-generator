import mongoose from 'mongoose';
import { REVIEW_STATUS, REVIEW_STATUS_VALUES } from '../constants/generation.js';

const sourceReferenceSchema = new mongoose.Schema(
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

const questionSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    paperId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'QuestionPaper',
      required: true,
      index: true,
    },
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      required: true,
      index: true,
    },
    slotId: { type: String, required: true },
    sectionId: { type: String, required: true },
    sectionName: { type: String, required: true },
    questionNumber: { type: Number, required: true },
    displayLabel: { type: String, required: true },
    orderIndex: { type: Number, required: true },
    choiceGroupId: { type: String, default: null },
    alternativeTag: { type: String, default: null },
    selectionRule: { type: String, required: true },
    questionType: { type: String, required: true },
    text: { type: String, required: true, trim: true },
    instructions: { type: String, default: '', trim: true, maxlength: 600 },
    options: { type: [String], default: [] },
    unit: { type: String, required: true, trim: true },
    unitNumber: { type: Number, default: null },
    topic: { type: String, default: '', trim: true },
    marks: { type: Number, required: true, min: 0 },
    difficulty: { type: String, enum: ['easy', 'medium', 'hard'], required: true },
    bloomLevel: {
      type: String,
      enum: ['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create'],
      required: true,
    },
    sourceReferences: { type: [sourceReferenceSchema], default: [] },
    reviewStatus: {
      type: String,
      enum: REVIEW_STATUS_VALUES,
      default: REVIEW_STATUS.GENERATED,
      index: true,
    },
    validationNotes: { type: [String], default: [] },
    facultyEdited: { type: Boolean, default: false },
    lastEditedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.ownerId = String(ret.ownerId);
        ret.paperId = String(ret.paperId);
        ret.subjectId = String(ret.subjectId);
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

questionSchema.index({ paperId: 1, orderIndex: 1 });
questionSchema.index({ paperId: 1, slotId: 1 }, { unique: true });
questionSchema.index({ ownerId: 1, subjectId: 1, unit: 1, questionType: 1 });

export const Question = mongoose.model('Question', questionSchema);
