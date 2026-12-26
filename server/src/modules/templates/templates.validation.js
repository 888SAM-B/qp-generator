import mongoose from 'mongoose';
import { z } from 'zod';

const objectIdSchema = z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), {
  message: 'Invalid identifier format.',
});

const TEMPLATE_TYPES = [
  'traditional_university',
  'modern_academic',
  'minimal_exam',
  'custom_institution',
];

const layoutSchema = z
  .object({
    marginTop: z.coerce.number().min(20).max(120).optional(),
    marginBottom: z.coerce.number().min(20).max(120).optional(),
    marginLeft: z.coerce.number().min(20).max(120).optional(),
    marginRight: z.coerce.number().min(20).max(120).optional(),
    questionSpacing: z.coerce.number().min(2).max(32).optional(),
    sectionSpacing: z.coerce.number().min(6).max(40).optional(),
    pageBreakBetweenSections: z.boolean().optional(),
    showBorderBox: z.boolean().optional(),
    marksAlignment: z.enum(['right', 'inline']).optional(),
  })
  .optional();

const typographySchema = z
  .object({
    fontFamily: z.enum(['Helvetica', 'Times', 'Courier']).optional(),
    fontSize: z.coerce.number().min(8).max(14).optional(),
    headingSize: z.coerce.number().min(10).max(18).optional(),
    lineSpacing: z.coerce.number().min(1).max(2).optional(),
    sectionHeadingStyle: z
      .enum(['uppercase_underline', 'bold_band', 'minimal_bold', 'centered_caps'])
      .optional(),
  })
  .optional();

const headerSchema = z
  .object({
    style: z.enum(['classic', 'modern_banner', 'minimal']).optional(),
    institutionName: z.string().trim().max(200).optional(),
    subHeader: z.string().trim().max(200).optional(),
    showExamMetaTable: z.boolean().optional(),
    showDividerLine: z.boolean().optional(),
  })
  .optional();

const footerSchema = z
  .object({
    style: z.enum(['simple', 'bordered', 'none']).optional(),
    leftText: z.string().trim().max(160).optional(),
    showPageNumbers: z.boolean().optional(),
    showConfidentialTagOnKey: z.boolean().optional(),
  })
  .optional();

const logoSchema = z
  .object({
    logoUrl: z
      .string()
      .trim()
      .max(500)
      .refine((v) => v === '' || v.startsWith('https://') || v.startsWith('http://'), {
        message: 'Logo URL must be empty or a valid http/https URL.',
      })
      .optional(),
    position: z.enum(['left', 'center', 'right', 'none']).optional(),
    width: z.coerce.number().min(24).max(140).optional(),
  })
  .optional();

export const templateIdParamSchema = {
  params: z.object({ id: objectIdSchema }),
};

export const createTemplateSchema = {
  body: z.object({
    templateName: z.string().trim().min(2).max(140),
    templateType: z.enum(TEMPLATE_TYPES).optional().default('custom_institution'),
    description: z.string().trim().max(400).optional().default(''),
    layoutConfiguration: layoutSchema,
    typographyConfiguration: typographySchema,
    headerConfiguration: headerSchema,
    footerConfiguration: footerSchema,
    logoConfiguration: logoSchema,
    isDefault: z.boolean().optional().default(false),
  }),
};

export const updateTemplateSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      templateName: z.string().trim().min(2).max(140).optional(),
      templateType: z.enum(TEMPLATE_TYPES).optional(),
      description: z.string().trim().max(400).optional(),
      layoutConfiguration: layoutSchema,
      typographyConfiguration: typographySchema,
      headerConfiguration: headerSchema,
      footerConfiguration: footerSchema,
      logoConfiguration: logoSchema,
      isDefault: z.boolean().optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'Provide at least one template field to update.',
    }),
};
