import { Router } from 'express';
import { param, query } from 'express-validator';
import { Internship, Roadmap, SkillMatch, StudentProfile } from '../models.js';
import { authenticateUser, requireStudent } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import { asyncHandler, fail, ok } from '../utils/http.js';
import { calculateMatch } from '../services/matchService.js';
import { generateRoadmap } from '../services/roadmapService.js';

export const internshipsRouter = Router();
const objectIdRule = param('id').isMongoId();

internshipsRouter.get('/', [
  query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 50 }),
  query('minimumStipend').optional().isInt({ min: 0 })
], validateRequest, asyncHandler(async (req, res) => {
  const page = Number(req.query.page || 1), limit = Number(req.query.limit || 20);
  const filter = {
    verificationStatus: 'verified',
    isActive: true,
    // Sources often omit a deadline for rolling applications. Keep those
    // listings visible while continuing to exclude explicitly expired roles.
    $or: [
      { applicationDeadline: { $gte: new Date() } },
      { applicationDeadline: null },
      { applicationDeadline: { $exists: false } }
    ]
  };
  if (req.query.location) filter.location = new RegExp(req.query.location, 'i');
  if (req.query.workMode) filter.workMode = req.query.workMode;
  if (req.query.skill) filter.requiredSkills = String(req.query.skill).toLowerCase();
  if (req.query.minimumStipend) filter['stipend.maximum'] = { $gte: Number(req.query.minimumStipend) };
  if (req.query.query) filter.$text = { $search: String(req.query.query) };
  const [items, total] = await Promise.all([
    Internship.find(filter).sort({ publishedAt: -1 }).skip((page - 1) * limit).limit(limit),
    Internship.countDocuments(filter)
  ]);
  return ok(res, { items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}));

internshipsRouter.get('/:id', objectIdRule, validateRequest, asyncHandler(async (req, res) => {
  const item = await Internship.findOne({ _id: req.params.id, verificationStatus: 'verified', isActive: true });
  if (!item) return fail(res, 404, 'NOT_FOUND', 'Internship not found.');
  return ok(res, { internship: item });
}));

internshipsRouter.post('/:id/match', authenticateUser, requireStudent, objectIdRule, validateRequest, asyncHandler(async (req, res) => {
  const [internship, profile] = await Promise.all([Internship.findOne({ _id: req.params.id, verificationStatus: 'verified', isActive: true }), StudentProfile.findOne({ userId: req.user._id })]);
  if (!internship) return fail(res, 404, 'NOT_FOUND', 'Internship not found.');
  const match = await calculateMatch(req.user._id, profile, internship);
  const hasRoadmap = await Roadmap.exists({ userId: req.user._id, internshipId: internship._id });
  if (hasRoadmap) await generateRoadmap(req.user._id, internship, match);
  return ok(res, { match, roadmapRefreshed: Boolean(hasRoadmap) });
}));

internshipsRouter.get('/:id/match', authenticateUser, requireStudent, objectIdRule, validateRequest, asyncHandler(async (req, res) => {
  const match = await SkillMatch.findOne({ userId: req.user._id, internshipId: req.params.id });
  if (!match) return fail(res, 404, 'MATCH_NOT_FOUND', 'Calculate the match first.');
  return ok(res, { match });
}));

internshipsRouter.post('/:id/roadmap', authenticateUser, requireStudent, objectIdRule, validateRequest, asyncHandler(async (req, res) => {
  const [internship, match] = await Promise.all([Internship.findById(req.params.id), SkillMatch.findOne({ userId: req.user._id, internshipId: req.params.id })]);
  if (!internship || !match) return fail(res, 409, 'MATCH_REQUIRED', 'Calculate a skill match before generating a roadmap.');
  return ok(res, { roadmap: await generateRoadmap(req.user._id, internship, match) });
}));
