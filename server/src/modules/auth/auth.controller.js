import { env } from '../../config/env.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import {
  registerUser,
  loginUser,
  updateUserProfile,
  changeUserPassword,
  getCookieOptions,
} from './auth.service.js';

export const register = asyncHandler(async (req, res) => {
  const { user, token } = await registerUser(req.body);
  res.cookie(env.JWT_COOKIE_NAME, token, getCookieOptions());
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Account created successfully.',
    data: { user, token },
  });
});

export const login = asyncHandler(async (req, res) => {
  const { user, token } = await loginUser(req.body);
  res.cookie(env.JWT_COOKIE_NAME, token, getCookieOptions());
  return sendSuccess(res, {
    message: 'Signed in successfully.',
    data: { user, token },
  });
});

export const logout = asyncHandler(async (_req, res) => {
  res.clearCookie(env.JWT_COOKIE_NAME, {
    ...getCookieOptions(),
    maxAge: 0,
  });
  return sendSuccess(res, { message: 'Signed out successfully.' });
});

export const getMe = asyncHandler(async (req, res) => {
  return sendSuccess(res, { data: { user: req.user.toJSON() } });
});

export const updateMe = asyncHandler(async (req, res) => {
  const user = await updateUserProfile(req.user._id, req.body);
  return sendSuccess(res, {
    message: 'Profile updated successfully.',
    data: { user },
  });
});

export const changePassword = asyncHandler(async (req, res) => {
  await changeUserPassword(req.user._id, req.body);
  return sendSuccess(res, { message: 'Password updated successfully.' });
});
