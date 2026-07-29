import { Router } from 'express';
import { body, param } from 'express-validator';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { AdminAuditLog, Internship, LoginAttempt, ScrapeJob, ScrapeSource, SkillMatch, SkillTaxonomy, User } from '../models.js';
import { authenticateUser, requireAdmin } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import { asyncHandler, created, fail, ok } from '../utils/http.js';
import { adminRefreshCookie, createAccessToken, createRefreshToken, hashToken, refreshCookieOptions, verifyPassword } from '../services/authService.js';
import { config } from '../config.js';
import { runScraper } from '../scrapers/baseScraper.js';

export const adminRouter = Router();
const adminLoginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });
const audit = (req, data) => AdminAuditLog.create({ adminId: req.user._id, ipAddress: req.ip, userAgent: req.get('user-agent'), ...data });

adminRouter.post('/login', adminLoginLimiter, [body('email').isEmail().normalizeEmail(), body('password').isString().notEmpty(), body('twoFactorCode').optional().isLength({ min: 6, max: 8 })], validateRequest, asyncHandler(async (req, res) => {
  const email = req.body.email.toLowerCase();
  const user = await User.findOne({ email, role: { $in: ['admin', 'super_admin'] } }).select('+passwordHash');
  const locked = user?.accountLockedUntil && user.accountLockedUntil > new Date();
  const valid = user && user.isActive && !locked && await verifyPassword(req.body.password, user.passwordHash);
  if (!valid) {
    if (user && !locked) { user.failedLoginAttempts += 1; if (user.failedLoginAttempts >= 5) user.accountLockedUntil = new Date(Date.now() + 30 * 60 * 1000); await user.save(); }
    await LoginAttempt.create({ emailHash: hashToken(email), roleAttempted: 'admin', success: false, reason: locked ? 'locked' : 'invalid_credentials', ipAddress: req.ip, userAgent: req.get('user-agent') });
    return fail(res, 401, 'LOGIN_FAILED', 'Invalid email or password.');
  }
  user.failedLoginAttempts = 0; user.accountLockedUntil = undefined; user.lastLoginAt = new Date();
  const refreshToken = createRefreshToken(user);
  user.refreshTokenHashes.push({ hash: hashToken(refreshToken), expiresAt: new Date(Date.now() + config.refreshDays * 86400000) });
  await user.save();
  await LoginAttempt.create({ emailHash: hashToken(email), roleAttempted: 'admin', success: true, reason: 'success', ipAddress: req.ip, userAgent: req.get('user-agent') });
  res.cookie(adminRefreshCookie, refreshToken, refreshCookieOptions);
  return ok(res, { accessToken: createAccessToken(user), user });
}));

adminRouter.post('/refresh', asyncHandler(async (req, res) => {
  const token = req.cookies[adminRefreshCookie];
  if (!token) return fail(res, 401, 'REFRESH_REQUIRED', 'Your admin session has expired.');
  try {
    const payload = jwt.verify(token, config.refreshSecret, { issuer: 'internly-api', audience: 'internly-web' });
    const user = await User.findById(payload.sub);
    const tokenHash = hashToken(token);
    if (!user?.isActive || !['admin', 'super_admin'].includes(user.role) || !user.refreshTokenHashes.some(item => item.hash === tokenHash && item.expiresAt > new Date())) throw new Error();
    user.refreshTokenHashes = user.refreshTokenHashes.filter(item => item.hash !== tokenHash && item.expiresAt > new Date());
    const rotated = createRefreshToken(user);
    user.refreshTokenHashes.push({ hash: hashToken(rotated), expiresAt: new Date(Date.now() + config.refreshDays * 86400000) });
    await user.save();
    res.cookie(adminRefreshCookie, rotated, refreshCookieOptions);
    return ok(res, { accessToken: createAccessToken(user), user });
  } catch {
    res.clearCookie(adminRefreshCookie, refreshCookieOptions);
    return fail(res, 401, 'REFRESH_INVALID', 'Your admin session has expired.');
  }
}));

adminRouter.post('/logout', asyncHandler(async (req, res) => {
  const token = req.cookies[adminRefreshCookie];
  if (token) await User.updateOne({ 'refreshTokenHashes.hash': hashToken(token) }, { $pull: { refreshTokenHashes: { hash: hashToken(token) } } });
  res.clearCookie(adminRefreshCookie, refreshCookieOptions);
  return ok(res, null, 'Admin signed out.');
}));

adminRouter.use(authenticateUser, requireAdmin);
adminRouter.get('/dashboard', asyncHandler(async (_req, res) => {
  const [totalStudents, totalInternships, verified, flagged, rejected, activeSources, completedJobs, failedJobs, skillGaps] = await Promise.all([
    User.countDocuments({ role: 'student' }), Internship.countDocuments(), Internship.countDocuments({ verificationStatus: 'verified' }),
    Internship.countDocuments({ verificationStatus: 'flagged' }), Internship.countDocuments({ verificationStatus: 'rejected' }),
    ScrapeSource.countDocuments({ isEnabled: true }), ScrapeJob.countDocuments({ status: 'completed' }),
    ScrapeJob.countDocuments({ status: 'failed' }),
    SkillMatch.aggregate([{ $unwind: '$missingSkills' }, { $group: { _id: '$missingSkills', count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 10 }])
  ]);
  const jobTotal = completedJobs + failedJobs;
  const requestedSkills = await Internship.aggregate([{ $unwind: '$requiredSkills' }, { $group: { _id: '$requiredSkills', count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 10 }]);
  return ok(res, { metrics: { totalStudents, totalInternships, verified, flagged, rejected, activeSources, scrapingSuccessRate: jobTotal ? Math.round(completedJobs / jobTotal * 100) : 0, failedScraperJobs: failedJobs }, mostRequestedSkills: requestedSkills, commonSkillGaps: skillGaps });
}));
adminRouter.get('/users', asyncHandler(async (_req, res) => ok(res, { users: await User.find({ role: 'student' }).sort({ createdAt: -1 }) })));
adminRouter.patch('/users/:id/status', [param('id').isMongoId(), body('isActive').isBoolean()], validateRequest, asyncHandler(async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, role: 'student' }); if (!user) return fail(res, 404, 'NOT_FOUND', 'Student not found.');
  const previousValue = { isActive: user.isActive }; user.isActive = req.body.isActive; if (!user.isActive) user.refreshTokenHashes = []; await user.save();
  await audit(req, { action: user.isActive ? 'user.reactivate' : 'user.deactivate', entityType: 'User', entityId: user._id, previousValue, newValue: { isActive: user.isActive } });
  return ok(res, { user });
}));
adminRouter.get('/internships/flagged', asyncHandler(async (_req, res) => ok(res, { internships: await Internship.find({ verificationStatus: 'flagged' }).sort({ verificationScore: 1 }) })));
adminRouter.get('/internships', asyncHandler(async (_req, res) => ok(res, { internships: await Internship.find().sort({ createdAt: -1 }).limit(200) })));
for (const action of ['approve', 'reject']) {
  adminRouter.patch(`/internships/:id/${action}`, [param('id').isMongoId(), body('reason').optional().trim().isLength({ max: 500 })], validateRequest, asyncHandler(async (req, res) => {
    const item = await Internship.findById(req.params.id); if (!item) return fail(res, 404, 'NOT_FOUND', 'Internship not found.');
    const previousValue = { verificationStatus: item.verificationStatus };
    item.verificationStatus = action === 'approve' ? 'verified' : 'rejected'; item.isActive = action === 'approve'; await item.save();
    await audit(req, { action: `internship.${action}`, entityType: 'Internship', entityId: item._id, previousValue, newValue: { verificationStatus: item.verificationStatus, reason: req.body.reason } });
    return ok(res, { internship: item });
  }));
}
adminRouter.get('/scrape-sources', asyncHandler(async (_req, res) => ok(res, { sources: await ScrapeSource.find().sort({ name: 1 }) })));
adminRouter.post('/scrape-sources', [body('name').trim().notEmpty(), body('baseUrl').isURL({ protocols: ['http', 'https'], require_protocol: true }), body('sourceType').isIn(['company_careers', 'public_api', 'rss', 'public_board'])], validateRequest, asyncHandler(async (req, res) => {
  const source = await ScrapeSource.create({ ...req.body, createdBy: req.user._id }); await audit(req, { action: 'scrape_source.create', entityType: 'ScrapeSource', entityId: source._id, newValue: source.toObject() }); return created(res, { source });
}));
adminRouter.put('/scrape-sources/:id', [param('id').isMongoId()], validateRequest, asyncHandler(async (req, res) => {
  const previous = await ScrapeSource.findById(req.params.id); if (!previous) return fail(res, 404, 'NOT_FOUND', 'Source not found.');
  const allowed = ['name', 'baseUrl', 'sourceType', 'isEnabled', 'robotsTxtChecked', 'robotsTxtAllowed', 'termsReviewed', 'requestDelayMs', 'maxPages', 'selectors', 'headers', 'adapter'];
  const updates = Object.fromEntries(allowed.filter(key => req.body[key] !== undefined).map(key => [key, req.body[key]]));
  const source = await ScrapeSource.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
  await audit(req, { action: 'scrape_source.update', entityType: 'ScrapeSource', entityId: source._id, previousValue: previous.toObject(), newValue: source.toObject() }); return ok(res, { source });
}));
adminRouter.delete('/scrape-sources/:id', [param('id').isMongoId()], validateRequest, asyncHandler(async (req, res) => {
  const source = await ScrapeSource.findById(req.params.id); if (!source) return fail(res, 404, 'NOT_FOUND', 'Source not found.');
  if (await ScrapeJob.exists({ sourceId: source._id, status: { $in: ['queued', 'running'] } })) return fail(res, 409, 'SOURCE_BUSY', 'A scraper job is active for this source.');
  await source.deleteOne(); await audit(req, { action: 'scrape_source.delete', entityType: 'ScrapeSource', entityId: source._id, previousValue: source.toObject() }); return ok(res, null, 'Source deleted.');
}));
adminRouter.post('/scrape-sources/:id/run', [param('id').isMongoId()], validateRequest, asyncHandler(async (req, res) => {
  const source = await ScrapeSource.findById(req.params.id); if (!source) return fail(res, 404, 'NOT_FOUND', 'Source not found.');
  const job = await runScraper(source, req.user._id); await audit(req, { action: 'scrape_source.run', entityType: 'ScrapeJob', entityId: job._id, newValue: { status: job.status } }); return ok(res, { job });
}));
adminRouter.get('/scrape-jobs', asyncHandler(async (_req, res) => ok(res, { jobs: await ScrapeJob.find().populate('sourceId', 'name').sort({ createdAt: -1 }).limit(100) })));
adminRouter.get('/audit-logs', asyncHandler(async (_req, res) => ok(res, { logs: await AdminAuditLog.find().populate('adminId', 'fullName email').sort({ createdAt: -1 }).limit(200) })));
adminRouter.get('/system-logs', asyncHandler(async (_req, res) => ok(res, { loginAttempts: await LoginAttempt.find().sort({ createdAt: -1 }).limit(100), scrapeJobs: await ScrapeJob.find().sort({ createdAt: -1 }).limit(100) })));
adminRouter.get('/skills', asyncHandler(async (_req, res) => ok(res, { skills: await SkillTaxonomy.find().sort({ displayName: 1 }) })));
adminRouter.post('/skills', [body('canonicalName').trim().notEmpty(), body('displayName').trim().notEmpty()], validateRequest, asyncHandler(async (req, res) => {
  const skill = await SkillTaxonomy.create(req.body);
  await audit(req, { action: 'skill.create', entityType: 'SkillTaxonomy', entityId: skill._id, newValue: skill.toObject() });
  return created(res, { skill });
}));
adminRouter.put('/skills/:id', [param('id').isMongoId(), body('canonicalName').optional().trim().notEmpty(), body('displayName').optional().trim().notEmpty()], validateRequest, asyncHandler(async (req, res) => {
  const previous = await SkillTaxonomy.findById(req.params.id); if (!previous) return fail(res, 404, 'NOT_FOUND', 'Skill not found.');
  const skill = await SkillTaxonomy.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  await audit(req, { action: 'skill.update', entityType: 'SkillTaxonomy', entityId: skill._id, previousValue: previous.toObject(), newValue: skill.toObject() });
  return ok(res, { skill });
}));
