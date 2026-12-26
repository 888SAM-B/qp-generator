import mongoose from 'mongoose';
import {
  EVIDENCE_MODES,
  GENERATION_MODE_VALUES,
  PAPER_STATUS,
  PAPER_STATUS_VALUES,
} from '../constants/generation.js';

const blueprintSlotSchema = new mongoose.Schema(
  {
    slotId: { type: String, required: true },
    sectionId: { type: String, required: true },
    sectionName: { type: String, required: true },
    questionNumber: { type: Number, required: true },
    displayLabel: { type: String, required: true },
    choiceGroupId: { type: String, default: null },
    alternativeTag: { type: String, default: null },
    selectionRule: { type: String, required: true },
    questionType: { type: String, required: true },
    marks: { type: Number, required: true },
    unit: { type: String, default: 'General' },
    unitNumber: { type: Number, default: null },
    topic: { type: String, default: '' },
    subtopics: { type: [String], default: [] },
    difficulty: { type: String, enum: ['easy', 'medium', 'hard'], default: 'medium' },
    bloomLevel: {
      type: String,
      enum: ['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create'],
      default: 'understand',
    },
    questionFormatHint: { type: String, default: '' },
    answerStyleHint: { type: String, default: '' },
    countsTowardTotal: { type: Boolean, default: true },
  },
  { _id: false }
);

const questionPaperSchema = new mongoose.Schema(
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
    syllabusDocumentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      default: null,
    },
    syllabusSnapshotMeta: {
      title: { type: String, default: '' },
      status: { type: String, default: '' },
      sourceOfTruth: { type: String, default: '' },
      approvedAt: { type: Date, default: null },
    },
    patternId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ExaminationPattern',
      required: true,
    },
    sourceDocumentIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Document' }],
      default: [],
    },
    generationJobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GenerationJob',
      default: null,
    },
    mode: {
      type: String,
      enum: GENERATION_MODE_VALUES,
      required: true,
    },
    evidenceMode: {
      type: String,
      enum: Object.values(EVIDENCE_MODES),
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    version: { type: Number, default: 1 },
    header: {
      examinationTitle: { type: String, default: '' },
      institutionName: { type: String, default: '' },
      department: { type: String, default: '' },
      subjectName: { type: String, default: '' },
      subjectCode: { type: String, default: '' },
      semester: { type: String, default: '' },
      academicYear: { type: String, default: '' },
      examinationType: { type: String, default: '' },
      examinationDate: { type: Date, default: null },
      durationMinutes: { type: Number, default: 180 },
      maximumMarks: { type: Number, default: 0 },
      generalInstructions: { type: [String], default: [] },
    },
    patternSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    blueprint: {
      type: [blueprintSlotSchema],
      default: [],
    },
    totalMarks: { type: Number, required: true, min: 0 },
    answerableMarks: { type: Number, required: true, min: 0 },
    totalDisplayedQuestions: { type: Number, default: 0 },
    totalRequiredAnswers: { type: Number, default: 0 },
    generationStatus: {
      type: String,
      enum: PAPER_STATUS_VALUES,
      default: PAPER_STATUS.DRAFT,
      index: true,
    },
    validationReport: {
      isValid: { type: Boolean, default: false },
      structuralErrors: { type: [mongoose.Schema.Types.Mixed], default: [] },
      unitIssues: { type: [mongoose.Schema.Types.Mixed], default: [] },
      difficultyIssues: { type: [mongoose.Schema.Types.Mixed], default: [] },
      bloomIssues: { type: [mongoose.Schema.Types.Mixed], default: [] },
      contentWarnings: { type: [mongoose.Schema.Types.Mixed], default: [] },
      answerIssues: { type: [mongoose.Schema.Types.Mixed], default: [] },
      duplicatePairs: { type: [mongoose.Schema.Types.Mixed], default: [] },
      coverageSummary: { type: mongoose.Schema.Types.Mixed, default: null },
      checkedAt: { type: Date, default: null },
    },
    approvedAt: { type: Date, default: null },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    currentVersionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'QuestionPaperVersion',
      default: null,
    },
    sectionDescriptions: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    isArchived: { type: Boolean, default: false, index: true },
    archivedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.ownerId = String(ret.ownerId);
        ret.subjectId = String(ret.subjectId);
        ret.patternId = String(ret.patternId);
        ret.syllabusDocumentId = ret.syllabusDocumentId ? String(ret.syllabusDocumentId) : null;
        ret.generationJobId = ret.generationJobId ? String(ret.generationJobId) : null;
        ret.currentVersionId = ret.currentVersionId ? String(ret.currentVersionId) : null;
        ret.approvedBy = ret.approvedBy ? String(ret.approvedBy) : null;
        ret.sourceDocumentIds = (ret.sourceDocumentIds || []).map(String);
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

questionPaperSchema.index({ ownerId: 1, createdAt: -1 });
questionPaperSchema.index({ ownerId: 1, subjectId: 1, generationStatus: 1 });

export const QuestionPaper = mongoose.model('QuestionPaper', questionPaperSchema);
