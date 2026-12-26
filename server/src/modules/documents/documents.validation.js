import mongoose from 'mongoose';
import { z } from 'zod';
import { DOCUMENT_TYPE_VALUES, PROCESSING_STATUS_VALUES } from '../../constants/roles.js';

const objectIdSchema = z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), {
  message: 'Invalid identifier format.',
});

const booleanString = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((val) => {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') return val.toLowerCase() === 'true' || val === '1';
    return false;
  });

export const documentIdParamSchema = {
  params: z.object({
    id: objectIdSchema,
  }),
};

export const uploadDocumentBodySchema = z.object({
  subjectId: objectIdSchema,
  documentType: z.enum(DOCUMENT_TYPE_VALUES),
  title: z.string().trim().min(1).max(200).optional(),
  confirmReplaceActive: booleanString,
  setActive: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((val) => {
      if (val === undefined || val === '') return true;
      if (typeof val === 'boolean') return val;
      return val.toLowerCase() !== 'false' && val !== '0';
    }),
  replaceDocumentId: objectIdSchema.optional(),
});

export const listDocumentsSchema = {
  query: z.object({
    subjectId: objectIdSchema.optional(),
    documentType: z.enum(DOCUMENT_TYPE_VALUES).optional(),
    processingStatus: z.enum(PROCESSING_STATUS_VALUES).optional(),
    isActive: z
      .enum(['true', 'false'])
      .optional()
      .transform((val) => (val === undefined ? undefined : val === 'true')),
    search: z.string().trim().max(100).optional().default(''),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  }),
};

export const getDocumentContentSchema = {
  params: z.object({ id: objectIdSchema }),
  query: z.object({
    unit: z.string().trim().max(120).optional().default(''),
    search: z.string().trim().max(100).optional().default(''),
    extractionMethod: z.enum(['native', 'ocr', 'hybrid']).optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  }),
};

export const updateDocumentSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      title: z.string().trim().min(1, 'Title cannot be empty.').max(200).optional(),
      isActive: z.boolean().optional(),
      confirmReplaceActive: z.boolean().optional().default(false),
    })
    .refine((data) => data.title !== undefined || data.isActive !== undefined, {
      message: 'Provide title or isActive to update.',
    }),
};

const syllabusTopicInputSchema = z.object({
  topicId: z.string().trim().min(1).max(80).optional(),
  title: z.string().trim().min(1, 'Topic title is required.').max(240),
  subtopics: z.array(z.string().trim().min(1).max(240)).optional().default([]),
  pageRefs: z.array(z.coerce.number().int().min(1)).optional().default([]),
  slideRefs: z.array(z.coerce.number().int().min(1)).optional().default([]),
  extractionMethod: z.enum(['native', 'ocr', 'hybrid', 'manual', 'none']).optional(),
  uncertain: z.boolean().optional().default(false),
  facultyEdited: z.boolean().optional().default(true),
});

export const syllabusUnitInputSchema = z.object({
  unitNumber: z.union([z.coerce.number().int().min(1).max(99), z.null()]).optional().default(null),
  unitLabel: z.string().trim().min(1, 'Unit label is required.').max(120),
  title: z.string().trim().max(240).optional().default(''),
  description: z.string().trim().max(1500).optional().default(''),
  pageRefs: z.array(z.coerce.number().int().min(1)).optional().default([]),
  slideRefs: z.array(z.coerce.number().int().min(1)).optional().default([]),
  uncertain: z.boolean().optional().default(false),
  needsReview: z.boolean().optional().default(false),
  topics: z.array(syllabusTopicInputSchema).optional().default([]),
});

export const pasteSyllabusSchema = {
  body: z.object({
    subjectId: objectIdSchema,
    title: z.string().trim().min(1, 'Syllabus title is required.').max(200),
    rawText: z.string().trim().min(10, 'Paste at least 10 characters of syllabus text.').max(150000),
    confirmReplaceActive: z.boolean().optional().default(false),
    setActive: z.boolean().optional().default(true),
  }),
};

export const manualSyllabusSchema = {
  body: z.object({
    subjectId: objectIdSchema,
    title: z.string().trim().min(1, 'Syllabus title is required.').max(200),
    units: z.array(syllabusUnitInputSchema).min(1, 'Add at least one unit.'),
    approveImmediately: z.boolean().optional().default(false),
    confirmReplaceActive: z.boolean().optional().default(false),
    setActive: z.boolean().optional().default(true),
  }),
};

export const saveSyllabusSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z.object({
    units: z.array(syllabusUnitInputSchema).min(1, 'Syllabus must contain at least one unit.'),
    approve: z.boolean().optional().default(false),
    title: z.string().trim().min(1).max(200).optional(),
  }),
};

export const approveSyllabusSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      units: z.array(syllabusUnitInputSchema).optional(),
    })
    .optional()
    .default({}),
};

export const reprocessDocumentSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      confirmOverwriteApproved: z.boolean().optional().default(false),
      rawText: z.string().trim().min(10).max(150000).optional(),
    })
    .optional()
    .default({}),
};
