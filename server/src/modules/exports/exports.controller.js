import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import {
  exportDocument,
  getExportStatus,
  listExportHistory,
} from '../../services/exporters/export.service.js';
import { ApiError } from '../../utils/ApiError.js';

function makeExportHandler(documentType, format) {
  return asyncHandler(async (req, res) => {
    const body = req.body || {};
    const record = await exportDocument({
      ownerId: req.user._id,
      paperId: req.params.id,
      documentType,
      format,
      templateId: body.templateId || null,
      versionId: body.versionId || null,
    });
    return sendSuccess(res, {
      statusCode: 201,
      message: `${documentType === 'answer_key' ? 'Answer Key' : 'Question Paper'} ${format.toUpperCase()} exported successfully.`,
      data: { export: record },
    });
  });
}

export const exportQuestionPaperPdf = makeExportHandler('question_paper', 'pdf');
export const exportQuestionPaperDocx = makeExportHandler('question_paper', 'docx');
export const exportAnswerKeyPdf = makeExportHandler('answer_key', 'pdf');
export const exportAnswerKeyDocx = makeExportHandler('answer_key', 'docx');

export const getStatus = asyncHandler(async (req, res) => {
  const record = await getExportStatus(req.user._id, req.params.id);
  return sendSuccess(res, { data: { export: record } });
});

export const getHistory = asyncHandler(async (req, res) => {
  const exports = await listExportHistory(req.user._id, req.params.questionPaperId);
  return sendSuccess(res, { data: { exports } });
});

export const getDownloadLink = asyncHandler(async (req, res) => {
  const record = await getExportStatus(req.user._id, req.params.id);
  if (!record.signedDownloadUrl) {
    throw ApiError.badRequest('Signed download URL is unavailable for this export.');
  }
  return sendSuccess(res, {
    data: {
      exportId: record.id,
      fileName: record.fileName,
      documentType: record.documentType,
      format: record.format,
      signedDownloadUrl: record.signedDownloadUrl,
      expiresInSeconds: record.expiresInSeconds,
    },
  });
});
