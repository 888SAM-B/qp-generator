import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { ERROR_CODES } from '../constants/roles.js';
import { ApiError } from '../utils/ApiError.js';
import { sendError } from '../utils/apiResponse.js';

export function notFoundHandler(req, _res, next) {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(err, req, res, _next) {
  let statusCode = 500;
  let code = ERROR_CODES.INTERNAL_ERROR;
  let message = 'An unexpected error occurred.';
  let details;

  if (err instanceof ApiError) {
    statusCode = err.statusCode;
    code = err.code;
    message = err.message;
    details = err.details;
  } else if (err?.code === 11000) {
    statusCode = 409;
    code = ERROR_CODES.CONFLICT;
    const fields = Object.keys(err.keyPattern || err.keyValue || {});
    message = fields.length
      ? `A record with the same ${fields.join(', ')} already exists.`
      : 'Duplicate record conflict.';
  } else if (err instanceof mongoose.Error.ValidationError) {
    statusCode = 400;
    code = ERROR_CODES.VALIDATION_ERROR;
    message = 'Database validation failed.';
    details = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
  } else if (err instanceof mongoose.Error.CastError) {
    statusCode = 400;
    code = ERROR_CODES.BAD_REQUEST;
    message = `Invalid identifier provided for ${err.path}.`;
  } else if (err?.type === 'entity.parse.failed') {
    statusCode = 400;
    code = ERROR_CODES.BAD_REQUEST;
    message = 'Malformed JSON request body.';
  } else if (err?.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      statusCode = 413;
      code = ERROR_CODES.FILE_TOO_LARGE;
      message = 'Uploaded file exceeds the maximum allowed size limit.';
    } else {
      statusCode = 400;
      code = ERROR_CODES.BAD_REQUEST;
      message = `File upload error: ${err.message}`;
    }
  } else if (err?.message === 'Not allowed by CORS') {
    statusCode = 403;
    code = ERROR_CODES.FORBIDDEN;
    message = 'Origin not permitted by CORS policy.';
  }

  if (statusCode >= 500) {
    logger.error(
      { err, requestId: req.id, method: req.method, path: req.originalUrl },
      'Unhandled server error'
    );
    if (env.NODE_ENV !== 'production' && err?.message) {
      message = err.message;
    }
  } else {
    logger.warn(
      { code, statusCode, requestId: req.id, method: req.method, path: req.originalUrl },
      message
    );
  }

  return sendError(res, { statusCode, code, message, details });
}
