import mongoose from 'mongoose';
import {
  BLOOM_LEVELS,
  DIFFICULTY_LEVELS,
  DISTRIBUTION_MODES,
  PATTERN_VALIDATION_STATUS,
  QUESTION_TYPE_VALUES,
  SELECTION_RULE_VALUES,
} from '../constants/patterns.js';

const choiceGroupSchema = new mongoose.Schema(
  {
    groupId: { type: String, required: true, trim: true },
    label: { type: String, default: '', trim: true },
    alternativeCount: { type: Number, required: true, min: 1 },
    requiredInGroup: { type: Number, required: true, min: 1 },
    marksPerAnswer: { type: Number, required: true, min: 0 },
    unitLabels: { type: [String], default: [] },
  },
  { _id: false }
);

const marksConfigSchema = new mongoose.Schema(
  {
    mode: { type: String, enum: ['uniform', 'custom'], default: 'uniform' },
    marksPerQuestion: { type: Number, default: 0, min: 0 },
    perQuestionMarks: { type: [Number], default: [] },
  },
  { _id: false }
);

const unitEntrySchema = new mongoose.Schema(
  {
    unitLabel: { type: String, required: true, trim: true },
    topics: { type: [String], default: [] },
    value: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const unitDistributionSchema = new mongoose.Schema(
  {
    mode: { type: String, enum: DISTRIBUTION_MODES, default: 'marks' },
    entries: { type: [unitEntrySchema], default: [] },
  },
  { _id: false }
);

const difficultyEntrySchema = new mongoose.Schema(
  {
    level: { type: String, enum: DIFFICULTY_LEVELS, required: true },
    value: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const difficultyDistributionSchema = new mongoose.Schema(
  {
    mode: { type: String, enum: ['percentage', 'marks', 'count'], default: 'percentage' },
    entries: { type: [difficultyEntrySchema], default: [] },
  },
  { _id: false }
);

const bloomEntrySchema = new mongoose.Schema(
  {
    level: { type: String, enum: BLOOM_LEVELS, required: true },
    value: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const bloomDistributionSchema = new mongoose.Schema(
  {
    mode: { type: String, enum: DISTRIBUTION_MODES, default: 'percentage' },
    entries: { type: [bloomEntrySchema], default: [] },
  },
  { _id: false }
);

const sectionSchema = new mongoose.Schema(
  {
    sectionId: { type: String, required: true, trim: true },
    sectionName: { type: String, required: true, trim: true },
    instructions: { type: String, default: '', trim: true, maxlength: 1000 },
    displayOrder: { type: Number, required: true, min: 0 },
    questionTypes: {
      type: [{ type: String, enum: QUESTION_TYPE_VALUES }],
      default: [],
    },
    questionFormatHint: { type: String, default: '', trim: true, maxlength: 500 },
    answerStyleHint: { type: String, default: '', trim: true, maxlength: 500 },
    questionSlots: { type: Number, required: true, min: 0 },
    requiredAnswers: { type: Number, required: true, min: 0 },
    selectionRule: { type: String, enum: SELECTION_RULE_VALUES, required: true },
    marksConfiguration: { type: marksConfigSchema, default: () => ({}) },
    choiceGroups: { type: [choiceGroupSchema], default: [] },
    unitDistribution: { type: unitDistributionSchema, default: () => ({ mode: 'marks', entries: [] }) },
    difficultyDistribution: { type: difficultyDistributionSchema, default: () => ({ mode: 'percentage', entries: [] }) },
    bloomDistribution: { type: bloomDistributionSchema, default: () => ({ mode: 'percentage', entries: [] }) },
    calculatedMarks: {
      displayedQuestions: { type: Number, default: 0 },
      requiredAnswers: { type: Number, default: 0 },
      totalMarks: { type: Number, default: 0 },
      choiceGroupCount: { type: Number, default: 0 },
    },
  },
  { _id: false }
);

const validationIssueSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    field: { type: String, default: '' },
    sectionId: { type: String, default: null },
    message: { type: String, required: true },
  },
  { _id: false }
);

const examinationPatternSchema = new mongoose.Schema(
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
      default: null,
      index: true,
    },
    syllabusDocumentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      default: null,
    },
    sourceTemplateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ExaminationPattern',
      default: null,
    },
    patternName: {
      type: String,
      required: [true, 'Pattern name is required'],
      trim: true,
      maxlength: 160,
    },
    examinationTitle: {
      type: String,
      required: [true, 'Examination title is required'],
      trim: true,
      maxlength: 200,
    },
    institutionName: { type: String, default: '', trim: true, maxlength: 200 },
    department: { type: String, default: '', trim: true, maxlength: 160 },
    subjectName: { type: String, default: '', trim: true, maxlength: 160 },
    subjectCode: { type: String, default: '', trim: true, uppercase: true, maxlength: 32 },
    semester: { type: String, default: '', trim: true, maxlength: 40 },
    academicYear: { type: String, default: '', trim: true, maxlength: 40 },
    examinationType: { type: String, default: 'Model Examination', trim: true, maxlength: 80 },
    examinationDate: { type: Date, default: null },
    durationMinutes: { type: Number, required: true, min: 0, max: 1440 },
    maximumMarks: { type: Number, required: true, min: 0, max: 10000 },
    generalInstructions: { type: [String], default: [] },
    sections: { type: [sectionSchema], default: [] },
    unitDistribution: { type: unitDistributionSchema, default: () => ({ mode: 'marks', entries: [] }) },
    difficultyDistribution: { type: difficultyDistributionSchema, default: () => ({ mode: 'percentage', entries: [] }) },
    bloomDistribution: { type: bloomDistributionSchema, default: () => ({ mode: 'percentage', entries: [] }) },
    calculatedTotalMarks: { type: Number, default: 0 },
    totalDisplayedQuestions: { type: Number, default: 0 },
    totalRequiredAnswers: { type: Number, default: 0 },
    validationStatus: {
      type: String,
      enum: Object.values(PATTERN_VALIDATION_STATUS),
      default: PATTERN_VALIDATION_STATUS.DRAFT,
      index: true,
    },
    validationResults: {
      isValid: { type: Boolean, default: false },
      errors: { type: [validationIssueSchema], default: [] },
      warnings: { type: [validationIssueSchema], default: [] },
      info: { type: [validationIssueSchema], default: [] },
      distributionTargets: { type: mongoose.Schema.Types.Mixed, default: null },
      checkedAt: { type: Date, default: null },
    },
    isTemplate: { type: Boolean, default: false, index: true },
    isActive: { type: Boolean, default: false, index: true },
    lastUsedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.ownerId = String(ret.ownerId);
        ret.subjectId = ret.subjectId ? String(ret.subjectId) : null;
        ret.syllabusDocumentId = ret.syllabusDocumentId ? String(ret.syllabusDocumentId) : null;
        ret.sourceTemplateId = ret.sourceTemplateId ? String(ret.sourceTemplateId) : null;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

examinationPatternSchema.index({ ownerId: 1, isTemplate: 1, updatedAt: -1 });
examinationPatternSchema.index({ ownerId: 1, subjectId: 1, isActive: 1 });
examinationPatternSchema.index({ ownerId: 1, lastUsedAt: -1 });

export const ExaminationPattern = mongoose.model('ExaminationPattern', examinationPatternSchema);
