import crypto from 'node:crypto';
import path from 'node:path';
import JSZip from 'jszip';
import { fileTypeFromBuffer } from 'file-type';
import { ERROR_CODES } from '../../constants/roles.js';
import { ApiError } from '../../utils/ApiError.js';

const SUPPORTED_EXTENSIONS = new Set(['pdf', 'docx', 'pptx']);

const CANONICAL_MIMES = Object.freeze({
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
});

const ALLOWED_CLIENT_MIMES = Object.freeze({
  pdf: new Set(['application/pdf', 'application/x-pdf', 'application/octet-stream']),
  docx: new Set([
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/zip',
    'application/x-zip-compressed',
    'application/octet-stream',
  ]),
  pptx: new Set([
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/zip',
    'application/x-zip-compressed',
    'application/octet-stream',
  ]),
});

export function sanitizeOriginalFilename(rawName = 'document') {
  const base = path.basename(String(rawName));
  return base.replace(/[\u0000-\u001f<>:"/\\|?*]+/g, '_').trim().slice(0, 200) || 'document';
}

export function computeSha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Validates file extension, client MIME hint, actual binary magic signature,
 * and OOXML internal structure (so renamed .docx/.pptx/.zip cannot spoof format).
 */
export async function validateUploadedFile(file, { maxSizeBytes }) {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    throw ApiError.badRequest('No file provided.');
  }

  const originalFilename = sanitizeOriginalFilename(file.originalname);
  const ext = path.extname(originalFilename).toLowerCase().replace('.', '');

  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    throw new ApiError(
      400,
      `Unsupported file format ".${ext || 'unknown'}". Only PDF, DOCX, and PPTX files are allowed.`,
      ERROR_CODES.UNSUPPORTED_FILE
    );
  }

  if (file.buffer.length === 0) {
    throw new ApiError(400, 'The uploaded file is empty (0 bytes).', ERROR_CODES.VALIDATION_ERROR);
  }

  if (maxSizeBytes && file.buffer.length > maxSizeBytes) {
    throw new ApiError(
      413,
      `File exceeds the maximum allowed size of ${Math.round(maxSizeBytes / (1024 * 1024))} MB.`,
      ERROR_CODES.FILE_TOO_LARGE
    );
  }

  const clientMime = String(file.mimetype || '').toLowerCase();
  if (clientMime && !ALLOWED_CLIENT_MIMES[ext].has(clientMime)) {
    throw new ApiError(
      400,
      `MIME type "${clientMime}" does not match expected type for .${ext} files.`,
      ERROR_CODES.UNSUPPORTED_FILE
    );
  }

  const detected = await fileTypeFromBuffer(file.buffer);

  if (ext === 'pdf') {
    const headerAscii = file.buffer.subarray(0, 1024).toString('latin1');
    const hasPdfMagic = detected?.mime === 'application/pdf' || headerAscii.includes('%PDF-');
    if (!hasPdfMagic) {
      throw new ApiError(
        400,
        'File signature does not match a valid PDF document.',
        ERROR_CODES.UNSUPPORTED_FILE
      );
    }
  } else {
    // DOCX and PPTX are OOXML ZIP containers
    const isZipMagic =
      detected?.mime === 'application/zip' ||
      detected?.mime === CANONICAL_MIMES.docx ||
      detected?.mime === CANONICAL_MIMES.pptx ||
      (file.buffer[0] === 0x50 && file.buffer[1] === 0x4b);

    if (!isZipMagic) {
      throw new ApiError(
        400,
        `File signature does not match a valid .${ext.toUpperCase()} document.`,
        ERROR_CODES.UNSUPPORTED_FILE
      );
    }

    let zip;
    try {
      zip = await JSZip.loadAsync(file.buffer);
    } catch {
      throw new ApiError(
        400,
        `The .${ext.toUpperCase()} file appears to be corrupted or is not a valid archive.`,
        ERROR_CODES.UNSUPPORTED_FILE
      );
    }

    if (ext === 'docx' && !zip.file('word/document.xml')) {
      throw new ApiError(
        400,
        'File does not contain valid DOCX structure (missing word/document.xml).',
        ERROR_CODES.UNSUPPORTED_FILE
      );
    }

    if (ext === 'pptx' && !zip.file('ppt/presentation.xml')) {
      throw new ApiError(
        400,
        'File does not contain valid PPTX structure (missing ppt/presentation.xml).',
        ERROR_CODES.UNSUPPORTED_FILE
      );
    }
  }

  return {
    originalFilename,
    extension: ext,
    mimeType: CANONICAL_MIMES[ext],
    fileSize: file.buffer.length,
    checksumSha256: computeSha256(file.buffer),
  };
}
