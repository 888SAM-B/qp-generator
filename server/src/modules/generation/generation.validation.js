import mongoose from 'mongoose';
import { z } from 'zod';
import {
  GENERATION_MODE_VALUES,
  REVIEW_STATUS_VALUES,
} from '../../constants/generation.js';

const objectIdSchema = z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), {
  message: 'Invalid identifier format.',
});

export const idParamSchema = {
  params: z.object({ id: objectIdSchema }),
};

export const jobIdParamSchema = {
  params: z.object({ jobId: objectIdSchema }),
};

export const blueprintRequestSchema = {
  body: z.object({
    subjectId: objectIdSchema,
    patternId: objectIdSchema,
    mode: z.enum(GENERATION_MODE_VALUES),
    syllabusDocumentId: objectIdSchema.optional().nullable(),
    sourceDocumentIds: z.array(objectIdSchema).optional().default([]),
    title: z.string().trim().min(1).max(200).optional(),
  }),
};

export const startGenerationSchema = {
  body: z.object({
    subjectId: objectIdSchema,
    patternId: objectIdSchema,
    mode: z.enum(GENERATION_MODE_VALUES),
    syllabusDocumentId: objectIdSchema.optional().nullable(),
    sourceDocumentIds: z.array(objectIdSchema).optional().default([]),
    title: z.string().trim().min(1).max(200).optional(),
    idempotencyKey: z.string().trim().max(128).optional().default(''),
    allowPartialCoverage: z.boolean().optional().default(false),
  }),
};

export const listHistorySchema = {
  query: z.object({
    subjectId: objectIdSchema.optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  }),
};

export const listPapersSchema = {
  query: z.object({
    subjectId: objectIdSchema.optional(),
    mode: z.enum(GENERATION_MODE_VALUES).optional(),
    status: z.string().trim().max(40).optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  }),
};

export const updateQuestionSchema = {
  params: z.object({
    id: objectIdSchema,
    questionId: objectIdSchema,
  }),
  body: z
    .object({
      text: z.string().trim().min(5).max(3000).optional(),
      options: z.array(z.string().trim().min(1)).optional(),
      topic: z.string().trim().max(240).optional(),
      unit: z.string().trim().min(1).max(120).optional(),
      reviewStatus: z.enum(REVIEW_STATUS_VALUES).optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'Provide at least one field to update.',
    }),
};

export const questionActionParamSchema = {
  params: z.object({
    id: objectIdSchema,
    questionId: objectIdSchema,
  }),
};

export const updateAnswerSchema = {
  params: z.object({
    id: objectIdSchema,
    answerId: objectIdSchema,
  }),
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

export const answerActionParamSchema = {
  params: z.object({
    id: objectIdSchema,
    answerId: objectIdSchema,
  }),
};

export const approvePaperSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      acknowledgeWarnings: z.boolean().optional().default(false),
    })
    .optional()
    .default({}),
};
