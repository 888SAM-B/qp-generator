import { z } from 'zod';

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .max(128, 'Password cannot exceed 128 characters.')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter.')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter.')
  .regex(/[0-9]/, 'Password must contain at least one number.');

export const registerSchema = {
  body: z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(100),
    email: z.email('Please provide a valid email address.').trim().toLowerCase().max(160),
    password: passwordSchema,
    institutionName: z.string().trim().max(160).optional().default(''),
    department: z.string().trim().max(120).optional().default(''),
    designation: z.string().trim().max(120).optional().default(''),
  }),
};

export const loginSchema = {
  body: z.object({
    email: z.email('Please provide a valid email address.').trim().toLowerCase(),
    password: z.string().min(1, 'Password is required.').max(128),
  }),
};

export const updateProfileSchema = {
  body: z
    .object({
      name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(100).optional(),
      institutionName: z.string().trim().max(160).optional(),
      department: z.string().trim().max(120).optional(),
      designation: z.string().trim().max(120).optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Provide at least one profile field to update.',
    }),
};

export const changePasswordSchema = {
  body: z
    .object({
      currentPassword: z.string().min(1, 'Current password is required.').max(128),
      newPassword: passwordSchema,
    })
    .refine((data) => data.currentPassword !== data.newPassword, {
      message: 'New password must be different from the current password.',
      path: ['newPassword'],
    }),
};
