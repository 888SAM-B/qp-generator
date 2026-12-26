import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { getDashboardSummary } from './dashboard.service.js';

export const getSummary = asyncHandler(async (req, res) => {
  const summary = await getDashboardSummary(req.user._id);
  return sendSuccess(res, { data: summary });
});
