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
import { Internship, Resume, Roadmap, SavedInternship, SkillMatch, SkillTaxonomy, StudentProfile, User } from '../models.js';
import { asyncHandler, created, fail, ok } from '../utils/http.js';
import { calculateMatch } from '../services/matchService.js';
import { generateRoadmap } from '../services/roadmapService.js';
import { calculateProfileCompletion, getProfileCompletionCriteria } from '../services/profileCompletionService.js';

export const studentRouter = Router();
studentRouter.use(authenticateUser, requireStudent);
const acceptedMimes = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
const builtInSkills = [
  ['Python', ['python', 'python3']], ['Django', ['django']], ['Flask', ['flask']],
  ['Java', ['java']], ['C++', ['c++']], ['JavaScript', ['javascript', 'js']],
  ['TypeScript', ['typescript', 'ts']], ['React', ['react', 'react.js', 'reactjs', 'react 18']],
  ['HTML', ['html', 'html5']], ['CSS', ['css', 'css3']], ['Tailwind CSS', ['tailwind', 'tailwind css']],
  ['Flutter', ['flutter']], ['Android SDK', ['android sdk']], ['TensorFlow', ['tensorflow']],
  ['TensorFlow.js', ['tensorflow.js', 'tensorflowjs']], ['Machine Learning', ['machine learning', 'ml']],
  ['Deep Learning', ['deep learning']], ['Git', ['git']], ['GitHub', ['github']],
  ['Vite', ['vite']], ['Arduino', ['arduino']], ['Raspberry Pi', ['raspberry pi', 'rpi']],
  ['Jupyter Notebook', ['jupyter', 'jupyter notebook']], ['Data Structures', ['data structures', 'dsa']],
  ['Algorithms', ['algorithms']], ['Robotics', ['robotics']]
];
const upload = multer({
  storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(acceptedMimes.includes(file.mimetype) ? null : new Error('Only genuine PDF and DOCX files are accepted.'), acceptedMimes.includes(file.mimetype))
});
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function matchSkillsFromCatalog(text, taxonomy = []) {
  const lowered = text.toLowerCase();
  const databaseSkills = taxonomy.map(skill => ({
    name: skill.displayName,
    normalizedName: skill.canonicalName,
    aliases: [skill.canonicalName, skill.displayName, ...(skill.aliases || [])]
  }));
  const fallbackSkills = builtInSkills.map(([name, aliases]) => ({
    name,
    normalizedName: name.toLowerCase(),
    aliases
  }));
  const uniqueSkills = new Map([...fallbackSkills, ...databaseSkills].map(skill => [skill.normalizedName, skill]));
  return [...uniqueSkills.values()].flatMap(skill => {
    const match = skill.aliases.find(name => new RegExp(`(^|[^a-z0-9])${escapeRegex(name.toLowerCase())}([^a-z0-9]|$)`, 'i').test(lowered));
    return match ? [{
      name: skill.name,
      normalizedName: skill.normalizedName,
      source: 'resume',
      confidenceScore: match.toLowerCase() === skill.normalizedName ? 0.9 : 0.8
    }] : [];
  });
}

async function extractSkillsLocally(text) {
  const taxonomy = await SkillTaxonomy.find({ isActive: true }).lean();
  return matchSkillsFromCatalog(text, taxonomy);
}

studentRouter.get('/profile', asyncHandler(async (req, res) => ok(res, { user: req.user, profile: await StudentProfile.findOne({ userId: req.user._id }).populate('resumeId') })));
studentRouter.put('/profile', [
  body('headline').optional().trim().isLength({ max: 160 }), body('bio').optional().trim().isLength({ max: 2000 }),
  body('location').optional().trim().isLength({ max: 160 }), body('minimumStipend').optional().isFloat({ min: 0 }),
  body('fullName').optional().trim().isLength({ min: 2, max: 120 }), body('phone').optional().trim().isLength({ max: 30 }),
  body('institution').optional().trim().isLength({ max: 160 }), body('course').optional().trim().isLength({ max: 120 }),
  body('graduationYear').optional().isInt({ min: 2000, max: 2200 }), body('preferredWorkModes.*').optional().isIn(['remote', 'hybrid', 'onsite'])
], validateRequest, asyncHandler(async (req, res) => {
  const allowed = ['headline', 'bio', 'location', 'interests', 'preferredRoles', 'preferredLocations', 'preferredWorkModes', 'minimumStipend', 'education', 'projects', 'certifications'];
  const updates = Object.fromEntries(allowed.filter(key => req.body[key] !== undefined).map(key => [key, req.body[key]]));
  const profile = await StudentProfile.findOneAndUpdate({ userId: req.user._id }, updates, { new: true, upsert: true, runValidators: true });
  profile.profileCompletion = calculateProfileCompletion(profile); await profile.save();
  const userFields = ['fullName', 'phone', 'institution', 'course', 'graduationYear'];
  const userUpdates = Object.fromEntries(userFields.filter(key => req.body[key] !== undefined).map(key => [key, req.body[key]]));
  const user = Object.keys(userUpdates).length
    ? await User.findByIdAndUpdate(req.user._id, userUpdates, { new: true, runValidators: true })
    : req.user;

  let recalculatedMatches = 0;
  let refreshedRoadmaps = 0;
  if (req.body.projects !== undefined) {
    const existingMatches = await SkillMatch.find({ userId: req.user._id });
    for (const existingMatch of existingMatches) {
      const internship = await Internship.findOne({ _id: existingMatch.internshipId, verificationStatus: 'verified', isActive: true });
      if (!internship) continue;
      const refreshedMatch = await calculateMatch(req.user._id, profile, internship);
      recalculatedMatches += 1;
      if (await Roadmap.exists({ userId: req.user._id, internshipId: internship._id })) {
        await generateRoadmap(req.user._id, internship, refreshedMatch);
        refreshedRoadmaps += 1;
      }
    }
  }
  return ok(res, { user, profile, recalculatedMatches, refreshedRoadmaps });
}));
studentRouter.get('/skills', asyncHandler(async (req, res) => {
  const profile = await StudentProfile.findOne({ userId: req.user._id });
  return ok(res, { skills: profile?.skills || [], resumeExtractedSkills: profile?.resumeExtractedSkills || [] });
}));
studentRouter.put('/skills', [body('skills').isArray({ max: 100 }), body('skills.*.name').trim().notEmpty()], validateRequest, asyncHandler(async (req, res) => {
  const skills = req.body.skills.map(skill => ({ ...skill, normalizedName: skill.normalizedName || skill.name.toLowerCase(), source: skill.source || 'manual' }));
  const profile = await StudentProfile.findOneAndUpdate({ userId: req.user._id }, { skills, confirmedSkills: skills }, { new: true, upsert: true, runValidators: true });
  profile.profileCompletion = calculateProfileCompletion(profile); await profile.save();

  // Matches are persisted snapshots, so changing the confirmed skill profile must
  // refresh them. Otherwise gap counts and already-generated roadmaps remain stale.
  const existingMatches = await SkillMatch.find({ userId: req.user._id });
  let recalculatedMatches = 0;
  let refreshedRoadmaps = 0;
  for (const existingMatch of existingMatches) {
    const internship = await Internship.findOne({ _id: existingMatch.internshipId, verificationStatus: 'verified', isActive: true });
    if (!internship) continue;
    const refreshedMatch = await calculateMatch(req.user._id, profile, internship);
    recalculatedMatches += 1;
    if (await Roadmap.exists({ userId: req.user._id, internshipId: internship._id })) {
      await generateRoadmap(req.user._id, internship, refreshedMatch);
      refreshedRoadmaps += 1;
    }
  }

  return ok(res, { skills: profile.skills, recalculatedMatches, refreshedRoadmaps });
}));
studentRouter.post('/resume', upload.single('resume'), asyncHandler(async (req, res) => {
  if (!req.file || !acceptedMimes.includes(req.file.mimetype)) return fail(res, 422, 'INVALID_FILE', 'A PDF or DOCX resume is required.');
  let text = '';
  try {
    if (req.file.mimetype === 'application/pdf') {
      if (req.file.buffer.subarray(0, 5).toString() !== '%PDF-') return fail(res, 422, 'INVALID_PDF', 'The selected file is not a valid PDF.');
      const parser = new PDFParse({ data: new Uint8Array(req.file.buffer) });
      await parser.load();
      text = (await parser.getText()).text || '';
      await parser.destroy();
    } else {
      if (req.file.buffer.subarray(0, 2).toString() !== 'PK') return fail(res, 422, 'INVALID_DOCX', 'The selected file is not a valid DOCX document.');
      text = (await mammoth.extractRawText({ buffer: req.file.buffer })).value;
    }
  } catch {
    return fail(res, 422, 'RESUME_PARSE_FAILED', 'The resume could not be read. Try exporting it as a standard PDF or DOCX file.');
  }
  if (!text.trim()) return fail(res, 422, 'EMPTY_RESUME', 'No readable text was found. Scanned PDFs need OCR before upload.');
  const existingProfile = await StudentProfile.findOne({ userId: req.user._id });
  const previousResumeId = existingProfile?.resumeId;
  const resume = await Resume.create({
    userId: req.user._id, originalFileName: req.file.originalname,
    storedFileName: `${crypto.randomUUID()}${req.file.mimetype === 'application/pdf' ? '.pdf' : '.docx'}`,
    mimeType: req.file.mimetype, fileSize: req.file.size, extractedText: text, processingStatus: 'processing'
  });
  try {
    const result = (await axios.post(`${config.aiServiceUrl}/extract-skills`, { text }, { timeout: 30000 })).data;
    resume.extractedSkills = (result.skills || []).map(skill => typeof skill === 'string' ? { name: skill, normalizedName: skill.toLowerCase(), source: 'resume', confidenceScore: .7 } : { ...skill, source: 'resume' });
    if (!resume.extractedSkills.length) resume.extractedSkills = await extractSkillsLocally(text);
    resume.processingStatus = 'completed';
  } catch {
    resume.extractedSkills = await extractSkillsLocally(text);
    resume.processingStatus = 'completed';
    resume.processingError = 'AI service unavailable; deterministic taxonomy extraction was used.';
  }
  await resume.save();
  const profile = await StudentProfile.findOneAndUpdate(
    { userId: req.user._id },
    { resumeId: resume._id, resumeExtractedSkills: resume.extractedSkills },
    { upsert: true, new: true }
  );
  profile.profileCompletion = calculateProfileCompletion(profile);
  await profile.save();
  if (previousResumeId && String(previousResumeId) !== String(resume._id)) await Resume.deleteOne({ _id: previousResumeId, userId: req.user._id });
  return created(res, { resume, extractedSkills: resume.extractedSkills }, `Resume processed. ${resume.extractedSkills.length} skills found.`);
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
  // Population returns null when an internship was removed by a later scrape or
  // cleanup. Never expose those orphaned entries as clickable reports.
  if (profile) {
    const currentCompletion = calculateProfileCompletion(profile);
    if (profile.profileCompletion !== currentCompletion) {
      profile.profileCompletion = currentCompletion;
      await profile.save();
    }
  }
  return ok(res, {
    user: req.user,
    profile,
    profileCompletionCriteria: getProfileCompletionCriteria(profile || {}),
    savedInternships: saved.filter(item => item.internshipId),
    roadmaps: roadmaps.filter(item => item.internshipId),
    recommendedInternships: matches.filter(item => item.internshipId),
    recentlyViewed: profile?.recentlyViewedInternships || []
  });
}));
