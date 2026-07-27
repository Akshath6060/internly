import mongoose from 'mongoose';

const InternshipSchema = new mongoose.Schema({
  id: { type: Number, unique: true },
  role: { type: String, required: true },
  company: { type: String, required: true },
  initials: String,
  color: String,
  location: String,
  mode: String,
  duration: String,
  stipend: Number,
  stipendLabel: String,
  domain: String,
  source: String,
  sourceUrl: String,
  skills: [String],
  posted: String,
  description: String,
  deadline: String,
  verified: { type: Boolean, default: true },
  verification: [String],
  riskScore: { type: Number, default: 0 }
});

const FlaggedListingSchema = new mongoose.Schema({
  id: { type: Number },
  company: { type: String, required: true },
  role: { type: String, required: true },
  location: String,
  signal: String,
  risk: String,
  source: String,
  requiredSkills: [String]
});

const ScrapeSourceSchema = new mongoose.Schema({
  id: { type: Number, unique: true },
  name: { type: String, required: true },
  type: String,
  status: String,
  lastRun: String,
  listingsFound: { type: Number, default: 0 },
  targetUrl: String
});

const StudentProfileSchema = new mongoose.Schema({
  id: { type: String, default: 'student-ak' },
  name: String,
  skills: [String],
  resumeFile: String,
  progress: [Number]
});

const RoadmapModuleSchema = new mongoose.Schema({
  id: { type: Number, unique: true },
  week: String,
  skill: String,
  title: String,
  desc: String,
  lessons: Number,
  time: String,
  resource: String
});

export const Internship = mongoose.model('Internship', InternshipSchema);
export const FlaggedListing = mongoose.model('FlaggedListing', FlaggedListingSchema);
export const ScrapeSource = mongoose.model('ScrapeSource', ScrapeSourceSchema);
export const StudentProfile = mongoose.model('StudentProfile', StudentProfileSchema);
export const RoadmapModule = mongoose.model('RoadmapModule', RoadmapModuleSchema);
