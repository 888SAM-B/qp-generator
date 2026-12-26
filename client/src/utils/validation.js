import { z } from 'zod';

export const loginFormSchema = z.object({
  email: z.email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

const strongPassword = z
  .string()
  .min(8, 'Must be at least 8 characters.')
  .regex(/[A-Z]/, 'Include at least one uppercase letter.')
  .regex(/[a-z]/, 'Include at least one lowercase letter.')
  .regex(/[0-9]/, 'Include at least one number.');

export const registerFormSchema = z
  .object({
    name: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(100),
    email: z.email('Enter a valid email address.'),
    institutionName: z.string().trim().max(160).optional(),
    department: z.string().trim().max(120).optional(),
    designation: z.string().trim().max(120).optional(),
    password: strongPassword,
    confirmPassword: z.string().min(1, 'Please confirm your password.'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const profileFormSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(100),
  institutionName: z.string().trim().max(160).optional(),
  department: z.string().trim().max(120).optional(),
  designation: z.string().trim().max(120).optional(),
});

export const passwordFormSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.'),
    newPassword: strongPassword,
    confirmNewPassword: z.string().min(1, 'Please confirm your new password.'),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    message: 'Passwords do not match.',
    path: ['confirmNewPassword'],
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'New password must differ from current password.',
    path: ['newPassword'],
  });

export const subjectFormSchema = z.object({
  name: z.string().trim().min(2, 'Subject name is required.').max(160),
  code: z.string().trim().min(2, 'Subject code is required.').max(32),
  department: z.string().trim().min(2, 'Department is required.').max(120),
  semester: z.string().trim().min(1, 'Semester is required.').max(40),
  credits: z
    .string()
    .optional()
    .refine(
      (val) => {
        if (!val || val.trim() === '') return true;
        const num = Number(val);
        return Number.isFinite(num) && num >= 0 && num <= 20;
      },
      { message: 'Credits must be between 0 and 20.' }
    ),
  defaultInstitution: z.string().trim().max(160).optional(),
  description: z.string().trim().max(1000).optional(),
});
