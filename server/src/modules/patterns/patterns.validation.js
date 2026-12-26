import mongoose from 'mongoose';
import { z } from 'zod';
import {
  BLOOM_LEVELS,
  DIFFICULTY_LEVELS,
  DISTRIBUTION_MODES,
  PATTERN_VALIDATION_STATUS,
  QUESTION_TYPE_VALUES,
  SELECTION_RULE_VALUES,
} from '../../constants/patterns.js';

const objectIdSchema = z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), {
  message: 'Invalid identifier format.',
});

const optionalObjectId = z
  .union([objectIdSchema, z.literal(''), z.null()])
  .optional()
  .transform((val) => (val === '' || val === undefined ? null : val));

const optionalDate = z
  .union([z.string(), z.date(), z.null()])
  .optional()
  .transform((val) => {
    if (!val) return null;
    const d = val instanceof Date ? val : new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
  });

const choiceGroupZod = z.object({
  groupId: z.string().trim().min(1).max(64),
  label: z.string().trim().max(120).optional().default(''),
  alternativeCount: z.coerce.number().int().min(1).max(20),
  requiredInGroup: z.coerce.number().int().min(1).max(20),
  marksPerAnswer: z.coerce.number().min(-1000).max(1000),
  unitLabels: z.array(z.string().trim().max(120)).optional().default([]),
});

const marksConfigZod = z.object({
  mode: z.enum(['uniform', 'custom']).optional().default('uniform'),
  marksPerQuestion: z.coerce.number().min(-1000).max(1000).optional().default(0),
  perQuestionMarks: z.array(z.coerce.number().min(-1000).max(1000)).optional().default([]),
});

const unitDistZod = z.object({
  mode: z.enum(DISTRIBUTION_MODES).optional().default('marks'),
  entries: z
    .array(
      z.object({
        unitLabel: z.string().trim().min(1).max(120),
        topics: z.array(z.string().trim().max(200)).optional().default([]),
        value: z.coerce.number().min(-1000).max(10000),
      })
    )
    .optional()
    .default([]),
});

const difficultyDistZod = z.object({
  mode: z.enum(DISTRIBUTION_MODES).optional().default('percentage'),
  entries: z
    .array(
      z.object({
        level: z.enum(DIFFICULTY_LEVELS),
        value: z.coerce.number().min(-1000).max(10000),
      })
    )
    .optional()
    .default([]),
});

const bloomDistZod = z.object({
  mode: z.enum(DISTRIBUTION_MODES).optional().default('percentage'),
  entries: z
    .array(
      z.object({
        level: z.enum(BLOOM_LEVELS),
        value: z.coerce.number().min(-1000).max(10000),
      })
    )
    .optional()
    .default([]),
});

const sectionZod = z.object({
  sectionId: z.string().trim().min(1).max(64),
  sectionName: z.string().trim().max(120).default(''),
  instructions: z.string().trim().max(1000).optional().default(''),
  displayOrder: z.coerce.number().int().min(0).optional().default(0),
  questionTypes: z.array(z.enum(QUESTION_TYPE_VALUES)).optional().default([]),
  questionFormatHint: z.string().trim().max(500).optional().default(''),
  answerStyleHint: z.string().trim().max(500).optional().default(''),
  questionSlots: z.coerce.number().int().min(0).max(500).optional().default(0),
  requiredAnswers: z.coerce.number().int().min(0).max(500).optional().default(0),
  selectionRule: z.enum(SELECTION_RULE_VALUES).optional().default('answer_all'),
  marksConfiguration: marksConfigZod.optional().default({ mode: 'uniform', marksPerQuestion: 0, perQuestionMarks: [] }),
  choiceGroups: z.array(choiceGroupZod).optional().default([]),
  unitDistribution: unitDistZod.optional().default({ mode: 'marks', entries: [] }),
  difficultyDistribution: difficultyDistZod.optional().default({ mode: 'percentage', entries: [] }),
  bloomDistribution: bloomDistZod.optional().default({ mode: 'percentage', entries: [] }),
});

// Note: numeric ranges allow 0 / negatives through Zod so the deterministic
// pattern validator returns structured, actionable domain errors rather than generic Zod rejections.
export const patternPayloadBody = z.object({
  subjectId: optionalObjectId,
  syllabusDocumentId: optionalObjectId,
  patternName: z.string().trim().max(160).optional().default(''),
  examinationTitle: z.string().trim().max(200).optional().default(''),
  institutionName: z.string().trim().max(200).optional().default(''),
  department: z.string().trim().max(160).optional().default(''),
  subjectName: z.string().trim().max(160).optional().default(''),
  subjectCode: z.string().trim().max(32).optional().default(''),
  semester: z.string().trim().max(40).optional().default(''),
  academicYear: z.string().trim().max(40).optional().default(''),
  examinationType: z.string().trim().max(80).optional().default('Model Examination'),
  examinationDate: optionalDate,
  durationMinutes: z.coerce.number().min(-100).max(1440).optional().default(180),
  maximumMarks: z.coerce.number().min(-1000).max(10000).optional().default(0),
  generalInstructions: z.array(z.string().trim().max(500)).optional().default([]),
  sections: z.array(sectionZod).optional().default([]),
  unitDistribution: unitDistZod.optional().default({ mode: 'marks', entries: [] }),
  difficultyDistribution: difficultyDistZod.optional().default({ mode: 'percentage', entries: [] }),
  bloomDistribution: bloomDistZod.optional().default({ mode: 'percentage', entries: [] }),
  isTemplate: z.boolean().optional().default(false),
});

export const patternIdParamSchema = {
  params: z.object({ id: objectIdSchema }),
};

export const createPatternSchema = {
  body: patternPayloadBody,
};

export const validatePatternSchema = {
  body: patternPayloadBody,
};

// Separate PATCH schema WITHOUT .default() values so omitted fields are never
// overwritten (Zod 4's .partial() preserves .default() initializers on missing keys).
const updatePatternBody = z.object({
  subjectId: optionalObjectId,
  syllabusDocumentId: optionalObjectId,
  patternName: z.string().trim().max(160).optional(),
  examinationTitle: z.string().trim().max(200).optional(),
  institutionName: z.string().trim().max(200).optional(),
  department: z.string().trim().max(160).optional(),
  subjectName: z.string().trim().max(160).optional(),
  subjectCode: z.string().trim().max(32).optional(),
  semester: z.string().trim().max(40).optional(),
  academicYear: z.string().trim().max(40).optional(),
  examinationType: z.string().trim().max(80).optional(),
  examinationDate: optionalDate,
  durationMinutes: z.coerce.number().min(-100).max(1440).optional(),
  maximumMarks: z.coerce.number().min(-1000).max(10000).optional(),
  generalInstructions: z.array(z.string().trim().max(500)).optional(),
  sections: z.array(sectionZod).optional(),
  unitDistribution: unitDistZod.optional(),
  difficultyDistribution: difficultyDistZod.optional(),
  bloomDistribution: bloomDistZod.optional(),
  isTemplate: z.boolean().optional(),
});

export const updatePatternSchema = {
  params: z.object({ id: objectIdSchema }),
  body: updatePatternBody,
};

export const duplicatePatternSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      patternName: z.string().trim().min(1).max(160).optional(),
      subjectId: optionalObjectId,
      isTemplate: z.boolean().optional(),
    })
    .optional()
    .default({}),
};

export const saveTemplateSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      patternName: z.string().trim().min(1).max(160).optional(),
    })
    .optional()
    .default({}),
};

export const listPatternsSchema = {
  query: z.object({
    subjectId: objectIdSchema.optional(),
    isTemplate: z
      .enum(['true', 'false'])
      .optional()
      .transform((val) => (val === undefined ? undefined : val === 'true')),
    validationStatus: z.enum(Object.values(PATTERN_VALIDATION_STATUS)).optional(),
    search: z.string().trim().max(100).optional().default(''),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  }),
};
