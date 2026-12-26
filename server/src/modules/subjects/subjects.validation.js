import mongoose from 'mongoose';
import { z } from 'zod';

const objectIdSchema = z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), {
  message: 'Invalid identifier format.',
});

export const subjectIdParamSchema = {
  params: z.object({
    id: objectIdSchema,
  }),
};

export const listSubjectsSchema = {
  query: z.object({
    search: z.string().trim().max(100).optional().default(''),
    department: z.string().trim().max(120).optional().default(''),
    semester: z.string().trim().max(40).optional().default(''),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
    sort: z.enum(['newest', 'oldest', 'name', 'code']).optional().default('newest'),
  }),
};

const optionalCredits = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined || val === null || val === '') return null;
    const num = Number(val);
    return Number.isFinite(num) ? num : NaN;
  })
  .refine((val) => val === null || (Number.isFinite(val) && val >= 0 && val <= 20), {
    message: 'Credits must be between 0 and 20.',
  });

export const createSubjectSchema = {
  body: z.object({
    name: z.string().trim().min(2, 'Subject name must be at least 2 characters.').max(160),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .min(2, 'Subject code must be at least 2 characters.')
      .max(32),
    department: z.string().trim().min(2, 'Department is required.').max(120),
    semester: z.string().trim().min(1, 'Semester is required.').max(40),
    credits: optionalCredits,
    description: z.string().trim().max(1000).optional().default(''),
    defaultInstitution: z.string().trim().max(160).optional().default(''),
  }),
};

export const updateSubjectSchema = {
  params: z.object({
    id: objectIdSchema,
  }),
  body: z
    .object({
      name: z.string().trim().min(2, 'Subject name must be at least 2 characters.').max(160).optional(),
      code: z.string().trim().toUpperCase().min(2).max(32).optional(),
      department: z.string().trim().min(2).max(120).optional(),
      semester: z.string().trim().min(1).max(40).optional(),
      credits: optionalCredits,
      description: z.string().trim().max(1000).optional(),
      defaultInstitution: z.string().trim().max(160).optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Provide at least one field to update.',
    }),
};
