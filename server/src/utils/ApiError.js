import { ERROR_CODES } from '../constants/roles.js';

export class ApiError extends Error {
  constructor(statusCode, message, code = ERROR_CODES.INTERNAL_ERROR, details = undefined) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace?.(this, this.constructor);
  }

  static badRequest(message, details) {
    return new ApiError(400, message, ERROR_CODES.BAD_REQUEST, details);
  }

  static validation(message, details) {
    return new ApiError(400, message, ERROR_CODES.VALIDATION_ERROR, details);
  }

  static unauthorized(message = 'Authentication required.') {
    return new ApiError(401, message, ERROR_CODES.UNAUTHORIZED);
  }

  static forbidden(message = 'You do not have permission to perform this action.') {
    return new ApiError(403, message, ERROR_CODES.FORBIDDEN);
  }

  static notFound(message = 'Resource not found.') {
    return new ApiError(404, message, ERROR_CODES.NOT_FOUND);
  }

  static conflict(message, details) {
    return new ApiError(409, message, ERROR_CODES.CONFLICT, details);
  }
}
