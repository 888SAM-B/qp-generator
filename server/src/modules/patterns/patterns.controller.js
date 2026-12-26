import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import {
  dryRunValidatePattern,
  createPattern,
  listPatterns,
  listTemplates,
  getPatternById,
  updatePattern,
  deletePattern,
  duplicatePattern,
  saveAsTemplate,
  activatePattern,
} from './patterns.service.js';

export const validateDryRun = asyncHandler(async (req, res) => {
  const result = await dryRunValidatePattern(req.user._id, req.body);
  return sendSuccess(res, { data: result });
});

export const create = asyncHandler(async (req, res) => {
  const pattern = await createPattern(req.user._id, req.body);
  return sendSuccess(res, {
    statusCode: 201,
    message:
      pattern.validationStatus === 'valid'
        ? 'Examination pattern saved and validated.'
        : 'Examination pattern saved as invalid draft. Resolve validation errors before activation.',
    data: { pattern },
  });
});

export const list = asyncHandler(async (req, res) => {
  const result = await listPatterns(req.user._id, req.validated.query);
  return sendSuccess(res, {
    data: { patterns: result.patterns },
    meta: result.meta,
  });
});

export const templates = asyncHandler(async (req, res) => {
  const result = await listTemplates(req.user._id, req.validated.query);
  return sendSuccess(res, {
    data: { templates: result.patterns },
    meta: result.meta,
  });
});

export const getOne = asyncHandler(async (req, res) => {
  const pattern = await getPatternById(req.user._id, req.params.id);
  return sendSuccess(res, { data: { pattern } });
});

export const update = asyncHandler(async (req, res) => {
  const pattern = await updatePattern(req.user._id, req.params.id, req.body);
  return sendSuccess(res, {
    message: 'Examination pattern updated.',
    data: { pattern },
  });
});

export const remove = asyncHandler(async (req, res) => {
  const result = await deletePattern(req.user._id, req.params.id);
  return sendSuccess(res, {
    message: 'Examination pattern deleted.',
    data: result,
  });
});

export const duplicate = asyncHandler(async (req, res) => {
  const pattern = await duplicatePattern(req.user._id, req.params.id, req.body);
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Examination pattern duplicated. Review subject-specific unit distributions.',
    data: { pattern },
  });
});

export const saveTemplate = asyncHandler(async (req, res) => {
  const template = await saveAsTemplate(req.user._id, req.params.id, req.body);
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Pattern saved as reusable template.',
    data: { template },
  });
});

export const activate = asyncHandler(async (req, res) => {
  const pattern = await activatePattern(req.user._id, req.params.id);
  return sendSuccess(res, {
    message: 'Examination pattern validated and activated.',
    data: { pattern },
  });
});
