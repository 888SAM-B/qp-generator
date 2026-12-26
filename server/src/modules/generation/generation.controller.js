import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import {
  previewBlueprint,
  startGenerationJob,
  getJobStatus,
  retryJob,
  listGenerationHistory,
  listPapers,
  getPaperById,
  getPaperAnswerKey,
  getPaperValidationReport,
  updateQuestionManually,
  regenerateSingleQuestion,
  updateAnswerManually,
  regenerateSingleAnswer,
  generateMissingAnswers,
  approvePaper,
  deletePaper,
} from './generation.service.js';

export const blueprint = asyncHandler(async (req, res) => {
  const data = await previewBlueprint(req.user._id, req.body);
  return sendSuccess(res, { data });
});

export const start = asyncHandler(async (req, res) => {
  const result = await startGenerationJob(req.user._id, req.body);
  return sendSuccess(res, {
    statusCode: result.duplicate ? 200 : 202,
    message: result.duplicate
      ? 'Returned existing job for this idempotency key.'
      : 'Question paper generation job queued.',
    data: result,
  });
});

export const status = asyncHandler(async (req, res) => {
  const job = await getJobStatus(req.user._id, req.params.jobId);
  return sendSuccess(res, { data: { job } });
});

export const retry = asyncHandler(async (req, res) => {
  const job = await retryJob(req.user._id, req.params.jobId);
  return sendSuccess(res, {
    statusCode: 202,
    message: 'Generation job queued for retry.',
    data: { job },
  });
});

export const history = asyncHandler(async (req, res) => {
  const result = await listGenerationHistory(req.user._id, req.validated.query);
  return sendSuccess(res, { data: { jobs: result.jobs }, meta: result.meta });
});

export const getPapers = asyncHandler(async (req, res) => {
  const result = await listPapers(req.user._id, req.validated.query);
  return sendSuccess(res, { data: { papers: result.papers }, meta: result.meta });
});

export const getPaper = asyncHandler(async (req, res) => {
  const data = await getPaperById(req.user._id, req.params.id);
  return sendSuccess(res, { data });
});

export const getAnswerKey = asyncHandler(async (req, res) => {
  const data = await getPaperAnswerKey(req.user._id, req.params.id);
  return sendSuccess(res, { data });
});

export const getValidation = asyncHandler(async (req, res) => {
  const data = await getPaperValidationReport(req.user._id, req.params.id);
  return sendSuccess(res, { data });
});

export const patchQuestion = asyncHandler(async (req, res) => {
  const data = await updateQuestionManually(
    req.user._id,
    req.params.id,
    req.params.questionId,
    req.body
  );
  return sendSuccess(res, {
    message: 'Question updated. Linked answer flagged for review if prompt changed.',
    data,
  });
});

export const regenerateQuestion = asyncHandler(async (req, res) => {
  const data = await regenerateSingleQuestion(
    req.user._id,
    req.params.id,
    req.params.questionId
  );
  return sendSuccess(res, {
    message: 'Question regenerated successfully.',
    data,
  });
});

export const patchAnswer = asyncHandler(async (req, res) => {
  const data = await updateAnswerManually(
    req.user._id,
    req.params.id,
    req.params.answerId,
    req.body
  );
  return sendSuccess(res, {
    message: 'Answer updated successfully.',
    data,
  });
});

export const regenerateAnswer = asyncHandler(async (req, res) => {
  const data = await regenerateSingleAnswer(
    req.user._id,
    req.params.id,
    req.params.answerId
  );
  return sendSuccess(res, {
    message: 'Answer regenerated successfully.',
    data,
  });
});

export const fillMissingAnswers = asyncHandler(async (req, res) => {
  const data = await generateMissingAnswers(req.user._id, req.params.id);
  return sendSuccess(res, {
    message:
      data.generatedCount > 0
        ? `Generated ${data.generatedCount} missing answer(s).`
        : 'All questions already have answer records.',
    data,
  });
});

export const approve = asyncHandler(async (req, res) => {
  const data = await approvePaper(req.user._id, req.params.id, req.body || {});
  return sendSuccess(res, {
    message: 'Question paper and answer key approved.',
    data,
  });
});

export const removePaper = asyncHandler(async (req, res) => {
  const data = await deletePaper(req.user._id, req.params.id);
  return sendSuccess(res, { message: 'Question paper deleted.', data });
});
