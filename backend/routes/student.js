import crypto from 'node:crypto';
import { Router } from 'express';
import { body, param } from 'express-validator';
import multer from 'multer';
import { PDFParse } from 'pdf-parse';
import mammoth from 'mammoth';
import axios from 'axios';
import { config } from '../config.js';
import { authenticateUser, requireStudent } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import { Internship, Resume, Roadmap, SavedInternship, SkillMatch, StudentProfile } from '../models.js';
import { asyncHandler, created, fail, ok } from '../utils/http.js';

export const studentRouter = Router();
studentRouter.use(authenticateUser, requireStudent);
const acceptedMimes = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
const upload = multer({
  storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(acceptedMimes.includes(file.mimetype) ? null : new Error('Only genuine PDF and DOCX files are accepted.'), acceptedMimes.includes(file.mimetype))
});
const calculateCompletion = profile => Math.min(100, [profile.headline, profile.bio, profile.location, profile.skills.length, profile.education.length, profile.projects.length, profile.resumeId].filter(Boolean).length * 14);

studentRouter.get('/profile', asyncHandler(async (req, res) => ok(res, { user: req.user, profile: await StudentProfile.findOne({ userId: req.user._id }).populate('resumeId') })));
studentRouter.put('/profile', [
  body('headline').optional().trim().isLength({ max: 160 }), body('bio').optional().trim().isLength({ max: 2000 }),
  body('minimumStipend').optional().isFloat({ min: 0 })
], validateRequest, asyncHandler(async (req, res) => {
  const allowed = ['headline', 'bio', 'location', 'interests', 'preferredRoles', 'preferredLocations', 'preferredWorkModes', 'minimumStipend', 'education', 'projects', 'certifications'];
  const updates = Object.fromEntries(allowed.filter(key => req.body[key] !== undefined).map(key => [key, req.body[key]]));
  const profile = await StudentProfile.findOneAndUpdate({ userId: req.user._id }, updates, { new: true, upsert: true, runValidators: true });
  profile.profileCompletion = calculateCompletion(profile); await profile.save();
  return ok(res, { profile });
}));
studentRouter.get('/skills', asyncHandler(async (req, res) => {
  const profile = await StudentProfile.findOne({ userId: req.user._id });
  return ok(res, { skills: profile?.skills || [], resumeExtractedSkills: profile?.resumeExtractedSkills || [] });
}));
studentRouter.put('/skills', [body('skills').isArray({ max: 100 }), body('skills.*.name').trim().notEmpty()], validateRequest, asyncHandler(async (req, res) => {
  const skills = req.body.skills.map(skill => ({ ...skill, normalizedName: skill.normalizedName || skill.name.toLowerCase(), source: skill.source || 'manual' }));
  const profile = await StudentProfile.findOneAndUpdate({ userId: req.user._id }, { skills, confirmedSkills: skills }, { new: true, upsert: true, runValidators: true });
  profile.profileCompletion = calculateCompletion(profile); await profile.save();
  return ok(res, { skills: profile.skills });
}));
studentRouter.post('/resume', upload.single('resume'), asyncHandler(async (req, res) => {
  if (!req.file || !acceptedMimes.includes(req.file.mimetype)) return fail(res, 422, 'INVALID_FILE', 'A PDF or DOCX resume is required.');
  let text = '';
  if (req.file.mimetype === 'application/pdf') {
    const parser = new PDFParse({ data: new Uint8Array(req.file.buffer) }); await parser.load(); text = (await parser.getText()).text || '';
  } else text = (await mammoth.extractRawText({ buffer: req.file.buffer })).value;
  const resume = await Resume.create({
    userId: req.user._id, originalFileName: req.file.originalname,
    storedFileName: `${crypto.randomUUID()}${req.file.mimetype === 'application/pdf' ? '.pdf' : '.docx'}`,
    mimeType: req.file.mimetype, fileSize: req.file.size, extractedText: text, processingStatus: 'processing'
  });
  try {
    const result = (await axios.post(`${config.aiServiceUrl}/extract-skills`, { text }, { timeout: 30000 })).data;
    resume.extractedSkills = (result.skills || []).map(skill => typeof skill === 'string' ? { name: skill, normalizedName: skill.toLowerCase(), source: 'resume', confidenceScore: .7 } : { ...skill, source: 'resume' });
    resume.processingStatus = 'completed';
  } catch (error) { resume.processingStatus = 'failed'; resume.processingError = error.message; }
  await resume.save();
  await StudentProfile.findOneAndUpdate({ userId: req.user._id }, { resumeId: resume._id, resumeExtractedSkills: resume.extractedSkills }, { upsert: true });
  return created(res, { resume, extractedSkills: resume.extractedSkills });
}));
studentRouter.get('/saved-internships', asyncHandler(async (req, res) => ok(res, { items: await SavedInternship.find({ userId: req.user._id }).populate('internshipId') })));
studentRouter.post('/saved-internships/:internshipId', [param('internshipId').isMongoId()], validateRequest, asyncHandler(async (req, res) => {
  if (!await Internship.exists({ _id: req.params.internshipId, verificationStatus: 'verified', isActive: true })) return fail(res, 404, 'NOT_FOUND', 'Internship not found.');
  return created(res, { saved: await SavedInternship.findOneAndUpdate({ userId: req.user._id, internshipId: req.params.internshipId }, {}, { upsert: true, new: true }) });
}));
studentRouter.delete('/saved-internships/:internshipId', [param('internshipId').isMongoId()], validateRequest, asyncHandler(async (req, res) => {
  await SavedInternship.deleteOne({ userId: req.user._id, internshipId: req.params.internshipId }); return ok(res, null, 'Internship removed from saved items.');
}));
studentRouter.get('/dashboard', asyncHandler(async (req, res) => {
  const [profile, saved, roadmaps, matches] = await Promise.all([
    StudentProfile.findOne({ userId: req.user._id }),
    SavedInternship.find({ userId: req.user._id }).populate('internshipId').limit(6),
    Roadmap.find({ userId: req.user._id }).populate('internshipId').limit(6),
    SkillMatch.find({ userId: req.user._id }).populate('internshipId').sort({ matchScore: -1 }).limit(6)
  ]);
  return ok(res, { user: req.user, profile, savedInternships: saved, roadmaps, recommendedInternships: matches, recentlyViewed: profile?.recentlyViewedInternships || [] });
}));
