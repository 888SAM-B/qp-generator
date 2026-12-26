import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { ERROR_CODES } from '../../constants/roles.js';
import { ApiError } from '../../utils/ApiError.js';

export const generatedQuestionItemSchema = z.object({
  slotId: z.string().min(1),
  text: z.string().min(5),
  options: z.array(z.string()).optional().default([]),
  topic: z.string().optional().default(''),
});

export const generatedQuestionsBatchSchema = z.object({
  questions: z.array(generatedQuestionItemSchema).min(1),
});

export const generatedAnswerItemSchema = z.object({
  questionId: z.string().min(1),
  correctAnswer: z.string().min(1),
  explanation: z.string().optional().default(''),
  expectedAnswerPoints: z.array(z.string()).optional().default([]),
  markingScheme: z
    .array(
      z.object({
        criterion: z.string().min(1),
        marks: z.coerce.number().min(0),
      })
    )
    .optional()
    .default([]),
  stepByStepSolution: z.string().optional().default(''),
  codeSolution: z
    .object({
      language: z.string().optional().default(''),
      code: z.string().optional().default(''),
      expectedOutput: z.string().optional().default(''),
    })
    .optional()
    .default({ language: '', code: '', expectedOutput: '' }),
  alternativeAcceptableAnswers: z.array(z.string()).optional().default([]),
});

export const generatedAnswersBatchSchema = z.object({
  answers: z.array(generatedAnswerItemSchema).min(1),
});

const QUESTION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          slotId: { type: Type.STRING },
          text: { type: Type.STRING },
          options: { type: Type.ARRAY, items: { type: Type.STRING } },
          topic: { type: Type.STRING },
        },
        required: ['slotId', 'text'],
      },
    },
  },
  required: ['questions'],
};

const ANSWER_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    answers: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          questionId: { type: Type.STRING },
          correctAnswer: { type: Type.STRING },
          explanation: { type: Type.STRING },
          expectedAnswerPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
          markingScheme: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                criterion: { type: Type.STRING },
                marks: { type: Type.NUMBER },
              },
              required: ['criterion', 'marks'],
            },
          },
          stepByStepSolution: { type: Type.STRING },
          codeSolution: {
            type: Type.OBJECT,
            properties: {
              language: { type: Type.STRING },
              code: { type: Type.STRING },
              expectedOutput: { type: Type.STRING },
            },
          },
          alternativeAcceptableAnswers: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['questionId', 'correctAnswer', 'markingScheme'],
      },
    },
  },
  required: ['answers'],
};

let clientInstance = null;
let lastKeyFingerprint = '';

export function isGeminiConfigured() {
  const key = env.GEMINI_API_KEY || '';
  return Boolean(key && key.length >= 16 && !key.startsWith('replace_'));
}

function getClient() {
  if (!isGeminiConfigured()) {
    throw new ApiError(
      503,
      'Google Gemini API is not configured. Set GEMINI_API_KEY in server/.env.',
      ERROR_CODES.AI_NOT_CONFIGURED
    );
  }
  // Never log the key; fingerprint only checks whether env changed in dev
  const fingerprint = `${env.GEMINI_API_KEY.length}:${env.GEMINI_API_KEY.slice(-4)}`;
  if (!clientInstance || lastKeyFingerprint !== fingerprint) {
    clientInstance = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    lastKeyFingerprint = fingerprint;
  }
  return clientInstance;
}

function isRetryableAiError(err) {
  const status = err?.status || err?.statusCode || err?.code;
  if (status === 429 || status === 503 || status === 500 || status === 504) return true;
  const msg = String(err?.message || '').toLowerCase();
  return (
    msg.includes('rate limit') ||
    msg.includes('quota') ||
    msg.includes('resource_exhausted') ||
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable')
  );
}

function withTimeout(promise, timeoutMs) {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        const err = new Error(`Gemini request timed out after ${timeoutMs}ms.`);
        err.code = 'GEMINI_TIMEOUT';
        reject(err);
      }, timeoutMs);
    }),
  ]);
}

function safeJsonParse(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

async function callGeminiStructured({ prompt, responseSchema, zodSchema, maxRetries = env.GEMINI_MAX_RETRIES || 3 }) {
  const ai = getClient();
  let lastError = null;
  const attempts = Math.max(1, Math.min(5, Number(maxRetries) || 3));

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema,
            temperature: 0.4,
          },
        }),
        env.GEMINI_TIMEOUT_MS || 60000
      );

      const rawText = response?.text;
      if (!rawText || typeof rawText !== 'string') {
        throw new Error('Gemini returned an empty response payload.');
      }

      let parsedJson;
      try {
        parsedJson = safeJsonParse(rawText);
      } catch {
        const err = new Error('Gemini returned malformed JSON output.');
        err.code = 'GEMINI_MALFORMED_JSON';
        throw err;
      }

      const validated = zodSchema.safeParse(parsedJson);
      if (!validated.success) {
        const err = new Error('Gemini output failed schema validation.');
        err.code = 'GEMINI_SCHEMA_INVALID';
        throw err;
      }

      return validated.data;
    } catch (err) {
      lastError = err;
      const retryable =
        isRetryableAiError(err) ||
        err?.code === 'GEMINI_MALFORMED_JSON' ||
        err?.code === 'GEMINI_SCHEMA_INVALID' ||
        err?.code === 'GEMINI_TIMEOUT';

      // Log safely without exposing API keys or raw prompt secrets
      logger.warn(
        {
          attempt,
          maxAttempts: attempts,
          errorCode: err?.code || err?.status || 'GEMINI_ERROR',
          message: err?.message,
          retryable,
        },
        'Gemini structured generation attempt failed'
      );

      if (attempt >= attempts || !retryable) {
        break;
      }

      const delayMs = Math.min(8000, 600 * 2 ** (attempt - 1));
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw new ApiError(
    502,
    lastError?.message || 'Gemini AI generation failed after retries.',
    ERROR_CODES.AI_GENERATION_FAILED
  );
}

export async function generateQuestionsBatch({ prompt, maxRetries }) {
  const result = await callGeminiStructured({
    prompt,
    responseSchema: QUESTION_RESPONSE_SCHEMA,
    zodSchema: generatedQuestionsBatchSchema,
    maxRetries,
  });
  return result.questions;
}

export async function generateAnswersBatch({ prompt, maxRetries }) {
  const result = await callGeminiStructured({
    prompt,
    responseSchema: ANSWER_RESPONSE_SCHEMA,
    zodSchema: generatedAnswersBatchSchema,
    maxRetries,
  });
  return result.answers;
}
