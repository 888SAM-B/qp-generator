import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { ROLES } from '../../constants/roles.js';
import { User } from '../../models/User.model.js';
import { ApiError } from '../../utils/ApiError.js';

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      role: user.role,
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );
}

export function getCookieOptions() {
  return {
    httpOnly: true,
    secure: env.JWT_COOKIE_SECURE || env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 24 * 60 * 60 * 1000,
  };
}

export async function registerUser(payload) {
  const existing = await User.findOne({ email: payload.email });
  if (existing) {
    throw ApiError.conflict('An account with this email address already exists.');
  }

  const passwordHash = await User.hashPassword(payload.password);

  // Public registration ALWAYS creates a faculty account — never trust client-supplied role.
  const user = await User.create({
    name: payload.name,
    email: payload.email,
    passwordHash,
    role: ROLES.FACULTY,
    institutionName: payload.institutionName || '',
    department: payload.department || '',
    designation: payload.designation || '',
    lastLoginAt: new Date(),
  });

  const token = signAccessToken(user);
  return { user: user.toJSON(), token };
}

export async function loginUser({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user) {
    throw ApiError.unauthorized('Invalid email or password.');
  }

  if (!user.isActive) {
    throw ApiError.forbidden('This account has been deactivated. Contact an administrator.');
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    throw ApiError.unauthorized('Invalid email or password.');
  }

  user.lastLoginAt = new Date();
  await user.save();

  const token = signAccessToken(user);
  return { user: user.toJSON(), token };
}

export async function updateUserProfile(userId, updates) {
  const allowedFields = ['name', 'institutionName', 'department', 'designation'];
  const sanitized = {};
  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      sanitized[field] = updates[field];
    }
  }

  const user = await User.findByIdAndUpdate(userId, sanitized, {
    returnDocument: 'after',
    runValidators: true,
  });

  if (!user) {
    throw ApiError.notFound('User not found.');
  }

  return user.toJSON();
}

export async function changeUserPassword(userId, { currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw ApiError.notFound('User not found.');
  }

  const isMatch = await user.comparePassword(currentPassword);
  if (!isMatch) {
    throw ApiError.unauthorized('Current password is incorrect.');
  }

  user.passwordHash = await User.hashPassword(newPassword);
  await user.save();
}
