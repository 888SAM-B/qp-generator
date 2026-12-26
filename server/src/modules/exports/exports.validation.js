import mongoose from 'mongoose';
import { z } from 'zod';

const objectIdSchema = z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), {
  message: 'Invalid identifier format.',
});

export const exportPaperSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      templateId: z.string().trim().max(120).optional().nullable(),
      versionId: objectIdSchema.optional().nullable(),
    })
    .optional()
    .default({}),
};

export const exportIdParamSchema = {
  params: z.object({ id: objectIdSchema }),
};

export const exportHistoryParamSchema = {
  params: z.object({ questionPaperId: objectIdSchema }),
};
