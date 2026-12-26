import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { getPaperById } from '../generation/generation.service.js';
import {
  addQuestionToPaper,
  approveQuestionPaperWithAudit,
  bulkRegenerateQuestions,
  deleteQuestionById,
  deleteQuestionPaperAndHistory,
  duplicateQuestionPaper,
  listQuestionPapersAdvanced,
  regenerateAllAnswersForPaper,
  regenerateAnswerById,
  regenerateQuestionById,
  requestReviewForPaper,
  updateAnswerById,
  updateQuestionById,
  updateQuestionPaperMeta,
} from './editor.service.js';
import {
  compareVersions,
  getVersionDetail,
  listApprovalRecords,
  listVersions,
  restoreVersion,
} from '../../services/versioning/versionManager.service.js';

// Question Papers
export const listQuestionPapers = asyncHandler(async (req, res) => {
  const result = await listQuestionPapersAdvanced(req.user._id, req.validated.query);
  return sendSuccess(res, { data: { papers: result.papers }, meta: result.meta });
});

export const getQuestionPaper = asyncHandler(async (req, res) => {
  const data = await getPaperById(req.user._id, req.params.id);
  return sendSuccess(res, { data });
});

export const patchQuestionPaper = asyncHandler(async (req, res) => {
  const data = await updateQuestionPaperMeta(req.user._id, req.params.id, req.body);
  return sendSuccess(res, {
    message: data.approvalRevoked
      ? 'Paper updated. Previous approval was revoked — re-approval required.'
      : 'Question paper updated.',
    data,
  });
});

export const duplicatePaper = asyncHandler(async (req, res) => {
  const paper = await duplicateQuestionPaper(req.user._id, req.params.id);
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Question paper duplicated.',
    data: { paper },
  });
});

export const removeQuestionPaper = asyncHandler(async (req, res) => {
  const data = await deleteQuestionPaperAndHistory(req.user._id, req.params.id);
  return sendSuccess(res, { message: 'Question paper deleted.', data });
});

// Versions
export const getVersions = asyncHandler(async (req, res) => {
  const versions = await listVersions(req.user._id, req.params.id);
  return sendSuccess(res, { data: { versions } });
});

export const getVersion = asyncHandler(async (req, res) => {
  const version = await getVersionDetail(req.user._id, req.params.id, req.params.versionId);
  return sendSuccess(res, { data: { version } });
});

export const getVersionsDiff = asyncHandler(async (req, res) => {
  const { from, to } = req.validated.query;
  const diff = await compareVersions(req.user._id, req.params.id, from, to);
  return sendSuccess(res, { data: { diff } });
});

export const postRestoreVersion = asyncHandler(async (req, res) => {
  const data = await restoreVersion({
    ownerId: req.user._id,
    paperId: req.params.id,
    versionId: req.params.versionId,
    modifiedBy: req.user._id,
    reason: req.body?.reason || '',
  });
  return sendSuccess(res, {
    message: 'Version restored as a new revision. Re-approval required before final release.',
    data,
  });
});

// Approval
export const postApprovePaper = asyncHandler(async (req, res) => {
  const data = await approveQuestionPaperWithAudit(req.user._id, req.params.id, req.body || {});
  return sendSuccess(res, { message: 'Question paper approved.', data });
});

export const postRequestReview = asyncHandler(async (req, res) => {
  const data = await requestReviewForPaper(req.user._id, req.params.id, req.body || {});
  return sendSuccess(res, { message: 'Paper flagged for faculty review.', data });
});

export const getApprovals = asyncHandler(async (req, res) => {
  const records = await listApprovalRecords(req.user._id, req.params.id);
  return sendSuccess(res, { data: { approvals: records } });
});

// Questions
export const postQuestion = asyncHandler(async (req, res) => {
  const data = await addQuestionToPaper(req.user._id, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Question added.', data });
});

export const patchQuestion = asyncHandler(async (req, res) => {
  const data = await updateQuestionById(req.user._id, req.params.id, req.body);
  return sendSuccess(res, {
    message: data.answerFlaggedForReview
      ? 'Question updated. Linked answer flagged for review.'
      : 'Question updated.',
    data,
  });
});

export const deleteQuestion = asyncHandler(async (req, res) => {
  const data = await deleteQuestionById(req.user._id, req.params.id);
  return sendSuccess(res, { message: 'Question deleted.', data });
});

export const postRegenerateQuestion = asyncHandler(async (req, res) => {
  const data = await regenerateQuestionById(req.user._id, req.params.id, req.body || {});
  return sendSuccess(res, {
    message: data.regeneratedCount > 0 ? 'Question regenerated.' : data.message,
    data,
  });
});

export const postBulkRegenerate = asyncHandler(async (req, res) => {
  const data = await bulkRegenerateQuestions(req.user._id, req.body);
  return sendSuccess(res, {
    message:
      data.regeneratedCount > 0
        ? `Regenerated ${data.regeneratedCount} question(s).`
        : data.message,
    data,
  });
});

// Answers
export const patchAnswer = asyncHandler(async (req, res) => {
  const data = await updateAnswerById(req.user._id, req.params.id, req.body);
  return sendSuccess(res, { message: 'Answer updated.', data });
});

export const postRegenerateAnswer = asyncHandler(async (req, res) => {
  const data = await regenerateAnswerById(req.user._id, req.params.id);
  return sendSuccess(res, { message: 'Answer regenerated.', data });
});

export const postRegenerateAllAnswers = asyncHandler(async (req, res) => {
  const data = await regenerateAllAnswersForPaper(req.user._id, req.params.paperId, req.body || {});
  return sendSuccess(res, {
    message: `Regenerated ${data.regeneratedCount} answer(s).`,
    data,
  });
});
