import crypto from 'node:crypto';
import path from 'node:path';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../../config/env.js';
import { ERROR_CODES } from '../../constants/roles.js';
import { logger } from '../../config/logger.js';
import { ApiError } from '../../utils/ApiError.js';

let configuredSignature = '';

function ensureConfigured() {
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    throw new ApiError(
      503,
      'Cloudinary storage is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in server/.env.',
      ERROR_CODES.STORAGE_NOT_CONFIGURED
    );
  }

  const sig = `${env.CLOUDINARY_CLOUD_NAME}:${env.CLOUDINARY_API_KEY}`;
  if (configuredSignature !== sig) {
    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
      secure: true,
    });
    configuredSignature = sig;
  }
}

export function isCloudinaryConfigured() {
  return Boolean(
    env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET
  );
}

export function buildDocumentFolder({ ownerId, subjectId, documentType }) {
  const base = (env.CLOUDINARY_UPLOAD_FOLDER || 'qp-generator').replace(/^\/+|\/+$/g, '');
  const categorySegment = documentType === 'syllabus' ? 'syllabus' : 'materials';
  return `${base}/users/${String(ownerId)}/subjects/${String(subjectId)}/${categorySegment}`;
}

export function sanitizeBaseName(filename) {
  const ext = path.extname(filename);
  const base = path.basename(filename, ext);
  const cleaned = base
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  return cleaned || 'document';
}

function isRetryableError(err) {
  const code = err?.http_code || err?.statusCode;
  if (code && code >= 500) return true;
  const msg = String(err?.message || '').toLowerCase();
  return (
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('enotfound') ||
    msg.includes('socket hang up')
  );
}

async function withRetry(fn, { maxRetries = 2, baseDelayMs = 400 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastError = err;
      if (attempt >= maxRetries || !isRetryableError(err)) {
        throw err;
      }
      const delay = baseDelayMs * 2 ** attempt;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

function uploadBufferOnce({ buffer, folder, publicId, resourceType, deliveryType }) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        public_id: publicId,
        resource_type: resourceType,
        type: deliveryType,
        overwrite: false,
        unique_filename: false,
      },
      (error, result) => {
        if (error) return reject(error);
        return resolve(result);
      }
    );
    stream.on('error', reject);
    stream.end(buffer);
  });
}

/**
 * Uploads an academic document privately (type: 'authenticated', resource_type: 'raw')
 * so original PDF/DOCX/PPTX bytes are preserved and never exposed publicly by default.
 */
export async function uploadDocumentBuffer({
  buffer,
  ownerId,
  subjectId,
  documentType,
  originalFilename,
  extension,
}) {
  ensureConfigured();

  const folder = buildDocumentFolder({ ownerId, subjectId, documentType });
  const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  const cleanName = sanitizeBaseName(originalFilename);
  // Cloudinary raw uploads require the file extension in public_id so downloads keep it cleanly
  const publicIdWithoutFolder = `${cleanName}-${uniqueSuffix}.${extension}`;
  const resourceType = 'raw';
  const deliveryType = 'authenticated';

  try {
    const result = await withRetry(() =>
      uploadBufferOnce({
        buffer,
        folder,
        publicId: publicIdWithoutFolder,
        resourceType,
        deliveryType,
      })
    );

    return {
      publicId: result.public_id,
      resourceType: result.resource_type || resourceType,
      deliveryType: result.type || deliveryType,
      format: result.format || extension,
      folder,
      bytes: result.bytes ?? buffer.length,
      version: result.version ?? null,
      secureAccessRef: result.secure_url || '',
    };
  } catch (err) {
    logger.error({ err, folder, originalFilename }, 'Cloudinary document upload failed');
    throw new ApiError(
      502,
      'Failed to upload document to cloud storage. Please retry.',
      ERROR_CODES.STORAGE_ERROR
    );
  }
}

/**
 * Uploads a generated export artifact (PDF/DOCX) privately to Cloudinary.
 * Reused by Phase 6 exporters.
 */
export async function uploadGeneratedBuffer({
  buffer,
  ownerId,
  paperId,
  kind,
  filename,
  extension,
}) {
  ensureConfigured();
  const base = (env.CLOUDINARY_UPLOAD_FOLDER || 'qp-generator').replace(/^\/+|\/+$/g, '');
  const kindSegment = kind === 'answer_key' ? 'answer-key' : 'question-paper';
  const folder = `${base}/users/${String(ownerId)}/generated-papers/${String(paperId)}/${kindSegment}`;
  const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(5).toString('hex')}`;
  const publicIdWithoutFolder = `${sanitizeBaseName(filename)}-${uniqueSuffix}.${extension}`;

  try {
    const result = await withRetry(() =>
      uploadBufferOnce({
        buffer,
        folder,
        publicId: publicIdWithoutFolder,
        resourceType: 'raw',
        deliveryType: 'authenticated',
      })
    );
    return {
      publicId: result.public_id,
      resourceType: result.resource_type || 'raw',
      deliveryType: result.type || 'authenticated',
      format: result.format || extension,
      folder,
      bytes: result.bytes ?? buffer.length,
      version: result.version ?? null,
      secureAccessRef: result.secure_url || '',
    };
  } catch (err) {
    logger.error({ err, folder, filename }, 'Cloudinary generated file upload failed');
    throw new ApiError(
      502,
      'Failed to store generated file in cloud storage.',
      ERROR_CODES.STORAGE_ERROR
    );
  }
}

export function generateSignedDownloadUrl({
  publicId,
  resourceType = 'raw',
  deliveryType = 'authenticated',
  format = '',
  ttlSeconds = env.CLOUDINARY_SIGNED_URL_TTL_SECONDS,
  attachment = true,
}) {
  ensureConfigured();
  const expiresAt = Math.floor(Date.now() / 1000) + Math.max(60, Number(ttlSeconds) || 900);

  // For raw assets, Cloudinary stores extension inside publicId; pass '' for format if already appended.
  const effectiveFormat =
    resourceType === 'raw' && format && publicId.toLowerCase().endsWith(`.${format.toLowerCase()}`)
      ? ''
      : format;

  return cloudinary.utils.private_download_url(publicId, effectiveFormat, {
    resource_type: resourceType,
    type: deliveryType,
    expires_at: expiresAt,
    attachment,
  });
}

export async function downloadDocumentBuffer({
  publicId,
  resourceType = 'raw',
  deliveryType = 'authenticated',
  format = '',
}) {
  const signedUrl = generateSignedDownloadUrl({
    publicId,
    resourceType,
    deliveryType,
    format,
    ttlSeconds: 300,
    attachment: false,
  });

  const response = await fetch(signedUrl);
  if (!response.ok) {
    throw new ApiError(
      502,
      `Failed to retrieve document from cloud storage (HTTP ${response.status}).`,
      ERROR_CODES.STORAGE_ERROR
    );
  }
  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function deleteCloudinaryResource({
  publicId,
  resourceType = 'raw',
  deliveryType = 'authenticated',
}) {
  if (!publicId) return { result: 'skipped' };
  ensureConfigured();

  try {
    const result = await withRetry(() =>
      cloudinary.uploader.destroy(publicId, {
        resource_type: resourceType,
        type: deliveryType,
        invalidate: true,
      })
    );
    return result;
  } catch (err) {
    logger.error({ err, publicId, resourceType }, 'Cloudinary resource deletion failed');
    throw new ApiError(
      502,
      'Failed to delete file from cloud storage.',
      ERROR_CODES.STORAGE_ERROR
    );
  }
}

/**
 * Best-effort cleanup helper used when DB operations fail after upload.
 */
export async function safeCleanupResource(asset) {
  if (!asset?.publicId) return;
  try {
    await deleteCloudinaryResource(asset);
  } catch (err) {
    logger.warn({ err, publicId: asset.publicId }, 'Cloudinary cleanup after failure did not succeed');
  }
}
