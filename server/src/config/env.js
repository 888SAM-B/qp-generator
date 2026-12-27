import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Always resolve server/.env relative to this file so scripts work from any working directory
dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

const booleanFromEnv = (defaultValue = false) =>
  z
    .string()
    .optional()
    .transform((val) => {
      if (val === undefined || val === '') return defaultValue;
      return val.toLowerCase() === 'true' || val === '1';
    });

const numberFromEnv = (defaultValue) =>
  z
    .string()
    .optional()
    .transform((val) => {
      if (val === undefined || val === '') return defaultValue;
      const parsed = Number(val);
      return Number.isFinite(parsed) ? parsed : defaultValue;
    });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: numberFromEnv(5000),
  API_PREFIX: z.string().default('/api/v1'),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  MONGODB_URI: z.string().optional().default(''),
  JWT_SECRET: z.string().optional().default(''),
  JWT_EXPIRES_IN: z.string().default('1d'),
  JWT_COOKIE_NAME: z.string().default('qp_access_token'),
  JWT_COOKIE_SECURE: booleanFromEnv(false),
  RATE_LIMIT_WINDOW_MS: numberFromEnv(15 * 60 * 1000),
  RATE_LIMIT_MAX_REQUESTS: numberFromEnv(200),
  AUTH_RATE_LIMIT_MAX_REQUESTS: numberFromEnv(20),
  AI_RATE_LIMIT_MAX_REQUESTS: numberFromEnv(30),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
  CLOUDINARY_API_KEY: z.string().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().optional().default(''),
  CLOUDINARY_UPLOAD_FOLDER: z.string().optional().default('qp-generator'),
  CLOUDINARY_SIGNED_URL_TTL_SECONDS: numberFromEnv(900),
  MAX_UPLOAD_FILE_SIZE_MB: numberFromEnv(25),
  OCR_ENABLED: booleanFromEnv(true),
  OCR_LANGUAGE: z.string().optional().default('eng'),
  OCR_MIN_CHARS_PER_PAGE: numberFromEnv(50),
  CHUNK_MAX_CHARS: numberFromEnv(1400),
  CHUNK_OVERLAP_CHARS: numberFromEnv(180),
  DOC_QUEUE_CONCURRENCY: numberFromEnv(2),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().optional().default('gemini-3.5-flash-lite'),
  GEMINI_EMBEDDING_MODEL: z.string().optional().default('gemini-embedding-001'),
  GEMINI_MAX_RETRIES: numberFromEnv(3),
  GEMINI_TIMEOUT_MS: numberFromEnv(60000),
  GENERATION_BATCH_SIZE: numberFromEnv(5),
  GENERATION_QUEUE_CONCURRENCY: numberFromEnv(2),
  SEED_ADMIN_NAME: z.string().optional().default('System Admin'),
  SEED_ADMIN_EMAIL: z.string().optional().default(''),
  SEED_ADMIN_PASSWORD: z.string().optional().default(''),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.issues);
  process.exit(1);
}

export const env = Object.freeze({
  ...parsed.data,
  ALLOWED_ORIGINS: parsed.data.CLIENT_URL.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
});

const PLACEHOLDER_SECRET_PATTERN = /replace_with|changeme|example_secret|your_secret/i;

export function assertRuntimeEnv() {
  const missing = [];
  if (!env.MONGODB_URI) missing.push('MONGODB_URI');
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
    missing.push('JWT_SECRET (must be at least 32 characters)');
  } else if (env.NODE_ENV === 'production' && PLACEHOLDER_SECRET_PATTERN.test(env.JWT_SECRET)) {
    missing.push('JWT_SECRET (cannot use a placeholder secret in production)');
  }
  if (missing.length > 0) {
    throw new Error(`Missing or invalid required environment variables: ${missing.join(', ')}`);
  }
}
