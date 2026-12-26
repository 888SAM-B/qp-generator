import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import {
  listSubjects,
  createSubject,
  getSubjectById,
  updateSubject,
  deleteSubject,
} from './subjects.service.js';

export const list = asyncHandler(async (req, res) => {
  const result = await listSubjects(req.user._id, req.validated.query);
  return sendSuccess(res, {
    data: { subjects: result.subjects },
    meta: result.meta,
  });
});

export const create = asyncHandler(async (req, res) => {
  const subject = await createSubject(req.user._id, req.body);
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Subject created successfully.',
    data: { subject },
  });
});

export const getOne = asyncHandler(async (req, res) => {
  const subject = await getSubjectById(req.user._id, req.params.id);
  return sendSuccess(res, { data: { subject } });
});

export const update = asyncHandler(async (req, res) => {
  const subject = await updateSubject(req.user._id, req.params.id, req.body);
  return sendSuccess(res, {
    message: 'Subject updated successfully.',
    data: { subject },
  });
});

export const remove = asyncHandler(async (req, res) => {
  const subject = await deleteSubject(req.user._id, req.params.id);
  return sendSuccess(res, {
    message: 'Subject deleted successfully.',
    data: { subject },
  });
});
