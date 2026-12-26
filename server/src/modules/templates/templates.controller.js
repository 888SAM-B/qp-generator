import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import {
  listTemplates,
  createTemplate,
  updateTemplate,
  deleteTemplate,
} from './templates.service.js';

export const getTemplates = asyncHandler(async (req, res) => {
  const data = await listTemplates(req.user._id);
  return sendSuccess(res, { data });
});

export const postTemplate = asyncHandler(async (req, res) => {
  const template = await createTemplate(req.user._id, req.body);
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Document template created.',
    data: { template },
  });
});

export const patchTemplate = asyncHandler(async (req, res) => {
  const template = await updateTemplate(req.user._id, req.params.id, req.body);
  return sendSuccess(res, {
    message: 'Document template updated.',
    data: { template },
  });
});

export const removeTemplate = asyncHandler(async (req, res) => {
  const data = await deleteTemplate(req.user._id, req.params.id);
  return sendSuccess(res, {
    message: 'Document template deleted.',
    data,
  });
});
