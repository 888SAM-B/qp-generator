import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { ApiError } from '../../utils/ApiError.js';
import { uploadDocumentBodySchema } from './documents.validation.js';
import {
  uploadDocument,
  createPastedSyllabus,
  createManualSyllabus,
  saveSyllabusEdits,
  approveSyllabus,
  listDocuments,
  getDocumentById,
  getDocumentStatus,
  getDocumentTopics,
  getDocumentContent,
  reprocessDocument,
  updateDocument,
  deleteDocument,
} from './documents.service.js';

export const upload = asyncHandler(async (req, res) => {
  const parsed = uploadDocumentBodySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => ({
      location: 'body',
      field: issue.path.join('.') || 'body',
      message: issue.message,
    }));
    throw ApiError.validation('Invalid document upload metadata.', details);
  }

  const document = await uploadDocument({
    ownerId: req.user._id,
    file: req.file,
    body: parsed.data,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Document uploaded and queued for processing.',
    data: { document },
  });
});

export const list = asyncHandler(async (req, res) => {
  const result = await listDocuments(req.user._id, req.validated.query);
  return sendSuccess(res, {
    data: { documents: result.documents },
    meta: result.meta,
  });
});

export const getOne = asyncHandler(async (req, res) => {
  const document = await getDocumentById(req.user._id, req.params.id);
  return sendSuccess(res, { data: { document } });
});

export const getStatus = asyncHandler(async (req, res) => {
  const status = await getDocumentStatus(req.user._id, req.params.id);
  return sendSuccess(res, { data: { status } });
});

export const getTopics = asyncHandler(async (req, res) => {
  const topics = await getDocumentTopics(req.user._id, req.params.id);
  return sendSuccess(res, { data: topics });
});

export const getContent = asyncHandler(async (req, res) => {
  const content = await getDocumentContent(req.user._id, req.params.id, req.validated.query);
  return sendSuccess(res, {
    data: { document: content.document, chunks: content.chunks },
    meta: content.meta,
  });
});

export const reprocess = asyncHandler(async (req, res) => {
  const document = await reprocessDocument(req.user._id, req.params.id, req.body || {});
  return sendSuccess(res, {
    statusCode: document.processingStatus === 'COMPLETED' ? 200 : 202,
    message:
      document.processingStatus === 'COMPLETED'
        ? 'Syllabus re-extracted successfully.'
        : 'Document queued for reprocessing.',
    data: { document },
  });
});

export const pasteSyllabus = asyncHandler(async (req, res) => {
  const document = await createPastedSyllabus({
    ownerId: req.user._id,
    body: req.body,
  });
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Syllabus text parsed and ready for review.',
    data: { document },
  });
});

export const manualSyllabus = asyncHandler(async (req, res) => {
  const document = await createManualSyllabus({
    ownerId: req.user._id,
    body: req.body,
  });
  return sendSuccess(res, {
    statusCode: 201,
    message: req.body.approveImmediately
      ? 'Manual syllabus created and approved.'
      : 'Manual syllabus saved for review.',
    data: { document },
  });
});

export const editSyllabus = asyncHandler(async (req, res) => {
  const data = await saveSyllabusEdits(req.user._id, req.params.id, req.body);
  return sendSuccess(res, {
    message: req.body.approve
      ? 'Syllabus corrections saved and approved.'
      : 'Syllabus corrections saved.',
    data,
  });
});

export const approveSyllabusHandler = asyncHandler(async (req, res) => {
  const data = await approveSyllabus(req.user._id, req.params.id, req.body || {});
  return sendSuccess(res, {
    message: 'Syllabus approved as the source of truth.',
    data,
  });
});

export const update = asyncHandler(async (req, res) => {
  const document = await updateDocument(req.user._id, req.params.id, req.body);
  return sendSuccess(res, {
    message: 'Document updated successfully.',
    data: { document },
  });
});

export const remove = asyncHandler(async (req, res) => {
  const result = await deleteDocument(req.user._id, req.params.id);
  return sendSuccess(res, {
    message: 'Document deleted successfully.',
    data: result,
  });
});
