import mongoose from 'mongoose';
import { z } from 'zod';
import {
  GENERATION_MODE_VALUES,
  REVIEW_STATUS_VALUES,
} from '../../constants/generation.js';
import {
  BLOOM_LEVELS,
  DIFFICULTY_LEVELS,
  QUESTION_TYPE_VALUES,
} from '../../constants/patterns.js';

const objectIdSchema = z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), {
  message: 'Invalid identifier format.',
});

export const idParamSchema = {
  params: z.object({ id: objectIdSchema }),
};

export const paperIdParamSchema = {
  params: z.object({ paperId: objectIdSchema }),
};

export const versionParamSchema = {
  params: z.object({ id: objectIdSchema, versionId: objectIdSchema }),
};

export const compareVersionsSchema = {
  params: z.object({ id: objectIdSchema }),
  query: z.object({
    from: objectIdSchema,
    to: objectIdSchema,
  }),
};

export const restoreVersionSchema = {
  params: z.object({ id: objectIdSchema, versionId: objectIdSchema }),
  body: z
    .object({
      reason: z.string().trim().max(400).optional().default(''),
    })
    .optional()
    .default({}),
};

export const listQuestionPapersSchema = {
  query: z.object({
    q: z.string().trim().max(120).optional(),
    subjectId: objectIdSchema.optional(),
    mode: z.enum(GENERATION_MODE_VALUES).optional(),
    status: z.string().trim().max(40).optional(),
    includeArchived: z.enum(['true', 'false']).optional(),
    dateFrom: z.string().trim().optional(),
    dateTo: z.string().trim().optional(),
    sortBy: z.enum(['createdAt', 'updatedAt', 'title', 'answerableMarks']).optional().default('createdAt'),
    sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  }),
};

export const updateQuestionPaperSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      title: z.string().trim().min(2).max(200).optional(),
      header: z
        .object({
          examinationTitle: z.string().trim().max(200).optional(),
          institutionName: z.string().trim().max(200).optional(),
          department: z.string().trim().max(140).optional(),
          subjectName: z.string().trim().max(140).optional(),
          subjectCode: z.string().trim().max(40).optional(),
          semester: z.string().trim().max(40).optional(),
          academicYear: z.string().trim().max(40).optional(),
          examinationType: z.string().trim().max(80).optional(),
          examinationDate: z.string().trim().optional().nullable(),
          durationMinutes: z.coerce.number().min(10).max(600).optional(),
          generalInstructions: z.array(z.string().trim().min(1).max(500)).optional(),
        })
        .optional(),
      sectionDescriptions: z.record(z.string(), z.string().trim().max(600)).optional(),
      isArchived: z.boolean().optional(),
      changeDescription: z.string().trim().max(400).optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'Provide at least one field to update.',
    }),
};

export const addQuestionSchema = {
  body: z.object({
    paperId: objectIdSchema,
    sectionId: z.string().trim().min(1).max(80),
    sectionName: z.string().trim().min(1).max(120),
    questionType: z.enum(QUESTION_TYPE_VALUES).optional().default('short_answer'),
    text: z.string().trim().min(5).max(4000),
    instructions: z.string().trim().max(600).optional().default(''),
    options: z.array(z.string().trim().min(1)).optional().default([]),
    unit: z.string().trim().min(1).max(120).optional().default('Unit I'),
    unitNumber: z.coerce.number().int().min(1).max(50).optional().nullable(),
    topic: z.string().trim().max(240).optional().default(''),
    marks: z.coerce.number().min(0.5).max(100),
    difficulty: z.enum(DIFFICULTY_LEVELS).optional().default('medium'),
    bloomLevel: z.enum(BLOOM_LEVELS).optional().default('understand'),
    choiceGroupId: z.string().trim().max(80).optional().nullable(),
    alternativeTag: z.string().trim().max(10).optional().nullable(),
    selectionRule: z.string().trim().max(40).optional().default('answer_all'),
    insertAfterOrderIndex: z.coerce.number().int().min(-1).optional(),
  }),
};

export const patchQuestionByIdSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      text: z.string().trim().min(5).max(4000).optional(),
      instructions: z.string().trim().max(600).optional(),
      options: z.array(z.string().trim().min(1)).optional(),
      marks: z.coerce.number().min(0.5).max(100).optional(),
      orderIndex: z.coerce.number().int().min(0).optional(),
      sectionId: z.string().trim().min(1).max(80).optional(),
      sectionName: z.string().trim().min(1).max(120).optional(),
      choiceGroupId: z.string().trim().max(80).optional().nullable(),
      alternativeTag: z.string().trim().max(10).optional().nullable(),
      unit: z.string().trim().min(1).max(120).optional(),
      topic: z.string().trim().max(240).optional(),
      difficulty: z.enum(DIFFICULTY_LEVELS).optional(),
      bloomLevel: z.enum(BLOOM_LEVELS).optional(),
      reviewStatus: z.enum(REVIEW_STATUS_VALUES).optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'Provide at least one question field to update.',
    }),
};

export const bulkRegenerateQuestionsSchema = {
  body: z
    .object({
      paperId: objectIdSchema,
      questionIds: z.array(objectIdSchema).optional().default([]),
      sectionId: z.string().trim().max(80).optional(),
      forceReplaceFacultyEdits: z.boolean().optional().default(false),
    })
    .refine((d) => (d.questionIds && d.questionIds.length > 0) || Boolean(d.sectionId), {
      message: 'Provide either questionIds or a sectionId to regenerate.',
    }),
};

export const regenerateSingleQuestionSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      forceReplaceFacultyEdits: z.boolean().optional().default(false),
    })
    .optional()
    .default({}),
};

export const patchAnswerByIdSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      correctAnswer: z.string().trim().min(1).max(8000).optional(),
      explanation: z.string().trim().max(10000).optional(),
      expectedAnswerPoints: z.array(z.string().trim().min(1)).optional(),
      markingScheme: z
        .array(
          z.object({
            criterion: z.string().trim().min(1).max(300),
            marks: z.coerce.number().min(0).max(1000),
          })
        )
        .optional(),
      stepByStepSolution: z.string().trim().max(10000).optional(),
      codeSolution: z
        .object({
          language: z.string().trim().max(60).optional().default(''),
          code: z.string().max(15000).optional().default(''),
          expectedOutput: z.string().max(5000).optional().default(''),
        })
        .optional(),
      alternativeAcceptableAnswers: z.array(z.string().trim().min(1)).optional(),
      reviewStatus: z.enum(REVIEW_STATUS_VALUES).optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'Provide at least one answer field to update.',
    }),
};

export const regenerateAllAnswersSchema = {
  params: z.object({ paperId: objectIdSchema }),
  body: z
    .object({
      forceReplaceFacultyEdits: z.boolean().optional().default(false),
    })
    .optional()
    .default({}),
};

export const approvePaperWithCommentSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      acknowledgeWarnings: z.boolean().optional().default(false),
      comments: z.string().trim().max(1000).optional().default(''),
    })
    .optional()
    .default({}),
};

export const requestReviewSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      comments: z.string().trim().max(1000).optional().default('Requested faculty review.'),
    })
    .optional()
    .default({}),
};
