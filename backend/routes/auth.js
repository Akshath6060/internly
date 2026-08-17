import crypto from 'crypto';
import { Router } from 'express';
import { body } from 'express-validator';
import jwt from 'jsonwebtoken';
import { User, StudentProfile, LoginAttempt } from '../models.js';
import { config } from '../config.js';
import { authenticateUser } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import { asyncHandler, created, fail, ok } from '../utils/http.js';
import { createAccessToken, createRefreshToken, hashPassword, hashToken, passwordPattern, refreshCookieOptions, studentRefreshCookie, verifyPassword } from '../services/authService.js';
import { calculateProfileCompletion } from '../services/profileCompletionService.js';

export const authRouter = Router();
const loginRules = [body('email').isEmail().normalizeEmail(), body('password').isString().notEmpty()];
const recordAttempt = (req, email, success, reason, roleAttempted = 'student') => LoginAttempt.create({
  emailHash: hashToken(String(email).toLowerCase()), roleAttempted, success, reason,
  ipAddress: req.ip, userAgent: req.get('user-agent')
});

authRouter.post('/register', [
  body('fullName').trim().isLength({ min: 2, max: 120 }),
  body('email').isEmail().normalizeEmail(),
  body('password').matches(passwordPattern).withMessage('Password must include uppercase, lowercase, number, and special character.'),
  body('confirmPassword').custom((value, { req }) => value === req.body.password).withMessage('Passwords do not match.'),
  body('institution').trim().isLength({ min: 2, max: 160 }),
  body('course').trim().isLength({ min: 2, max: 120 }),
  body('graduationYear').isInt({ min: new Date().getFullYear() - 10, max: new Date().getFullYear() + 12 }),
  body('phone').optional({ checkFalsy: true }).isMobilePhone('any'),
  body('acceptTerms').equals('true').withMessage('You must accept the terms.')
], validateRequest, asyncHandler(async (req, res) => {
  const email = req.body.email.toLowerCase();
  if (await User.exists({ email })) return fail(res, 409, 'EMAIL_IN_USE', 'An account already exists for this email.');
  const user = await User.create({
    fullName: req.body.fullName, email, passwordHash: await hashPassword(req.body.password),
    role: 'student', phone: req.body.phone, institution: req.body.institution,
    course: req.body.course, graduationYear: req.body.graduationYear
  });
  const profile = await StudentProfile.create({
    userId: user._id,
    education: [{ institution: user.institution, course: user.course, graduationYear: user.graduationYear }]
  });
  profile.profileCompletion = calculateProfileCompletion(profile);
  await profile.save();
  return created(res, { user }, 'Registration successful. Please sign in.');
}));

authRouter.post('/login', loginRules, validateRequest, asyncHandler(async (req, res) => {
  const email = req.body.email.toLowerCase();
  const user = await User.findOne({ email }).select('+passwordHash');
  const locked = user?.accountLockedUntil && user.accountLockedUntil > new Date();
  const valid = user && !locked && user.isActive && user.role === 'student' && await verifyPassword(req.body.password, user.passwordHash);
  if (!valid) {
    if (user && !locked) {
      user.failedLoginAttempts += 1;
      if (user.failedLoginAttempts >= 5) user.accountLockedUntil = new Date(Date.now() + 15 * 60 * 1000);
      await user.save();
    }
    await recordAttempt(req, email, false, locked ? 'locked' : 'invalid_credentials');
    return fail(res, 401, 'LOGIN_FAILED', 'Invalid email or password.');
  }
  user.failedLoginAttempts = 0; user.accountLockedUntil = undefined; user.lastLoginAt = new Date();
  const refreshToken = createRefreshToken(user);
  user.refreshTokenHashes.push({ hash: hashToken(refreshToken), expiresAt: new Date(Date.now() + config.refreshDays * 86400000) });
  await user.save();
  await recordAttempt(req, email, true, 'success');
  res.cookie(studentRefreshCookie, refreshToken, refreshCookieOptions);
  return ok(res, { accessToken: createAccessToken(user), user });
}));

authRouter.post('/refresh', asyncHandler(async (req, res) => {
  const token = req.cookies[studentRefreshCookie];
  if (!token) return fail(res, 401, 'REFRESH_REQUIRED', 'Your session has expired.');
  try {
    const payload = jwt.verify(token, config.refreshSecret, { issuer: 'internly-api', audience: 'internly-web' });
    const user = await User.findById(payload.sub);
    const tokenHash = hashToken(token);
    if (!user?.isActive || user.role !== 'student' || !user.refreshTokenHashes.some(item => item.hash === tokenHash && item.expiresAt > new Date())) throw new Error();
    user.refreshTokenHashes = user.refreshTokenHashes.filter(item => item.hash !== tokenHash && item.expiresAt > new Date());
    const rotated = createRefreshToken(user);
    user.refreshTokenHashes.push({ hash: hashToken(rotated), expiresAt: new Date(Date.now() + config.refreshDays * 86400000) });
    await user.save();
    res.cookie(studentRefreshCookie, rotated, refreshCookieOptions);
    return ok(res, { accessToken: createAccessToken(user), user });
  } catch {
    res.clearCookie(studentRefreshCookie, refreshCookieOptions);
    return fail(res, 401, 'REFRESH_INVALID', 'Your session has expired.');
  }
}));

authRouter.post('/logout', asyncHandler(async (req, res) => {
  const token = req.cookies[studentRefreshCookie];
  if (token) await User.updateOne({ 'refreshTokenHashes.hash': hashToken(token) }, { $pull: { refreshTokenHashes: { hash: hashToken(token) } } });
  res.clearCookie(studentRefreshCookie, refreshCookieOptions);
  return ok(res, null, 'Signed out.');
}));

authRouter.post('/forgot-password', [body('email').isEmail().normalizeEmail()], validateRequest, asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: req.body.email });
  if (user) {
    const token = crypto.randomBytes(32).toString('hex');
    user.passwordResetTokenHash = hashToken(token);
    user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();
    if (config.nodeEnv === 'development') console.info(`Development password reset token for ${user.email}: ${token}`);
  }
  return ok(res, null, 'If the account exists, password reset instructions will be sent.');
}));

authRouter.post('/reset-password', [
  body('token').isLength({ min: 32 }), body('password').matches(passwordPattern)
], validateRequest, asyncHandler(async (req, res) => {
  const user = await User.findOne({ passwordResetTokenHash: hashToken(req.body.token), passwordResetExpiresAt: { $gt: new Date() } }).select('+passwordResetTokenHash +passwordResetExpiresAt');
  if (!user) return fail(res, 400, 'RESET_INVALID', 'The password reset link is invalid or expired.');
  user.passwordHash = await hashPassword(req.body.password); user.passwordResetTokenHash = undefined;
  user.passwordResetExpiresAt = undefined; user.refreshTokenHashes = [];
  await user.save();
  return ok(res, null, 'Password updated. Please sign in.');
}));

authRouter.get('/me', authenticateUser, (req, res) => ok(res, { user: req.user }));
