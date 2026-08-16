import mongoose from 'mongoose';

const { Schema } = mongoose;
const options = { timestamps: true };

const skillSchema = new Schema({
  name: { type: String, required: true, trim: true },
  normalizedName: { type: String, required: true, lowercase: true, trim: true },
  proficiencyLevel: { type: String, enum: ['beginner', 'intermediate', 'advanced', 'expert'], default: 'beginner' },
  yearsOfExperience: { type: Number, min: 0, max: 60, default: 0 },
  source: { type: String, enum: ['manual', 'resume', 'project', 'certification'], default: 'manual' },
  confidenceScore: { type: Number, min: 0, max: 1, default: 1 }
}, { _id: false });

const userSchema = new Schema({
  fullName: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['student', 'admin', 'super_admin'], default: 'student', index: true },
  phone: { type: String, trim: true },
  institution: { type: String, trim: true },
  course: { type: String, trim: true },
  graduationYear: { type: Number, min: 2000, max: 2200 },
  profileImage: String,
  isActive: { type: Boolean, default: true, index: true },
  emailVerified: { type: Boolean, default: false },
  lastLoginAt: Date,
  failedLoginAttempts: { type: Number, default: 0 },
  accountLockedUntil: Date,
  refreshTokenHashes: [{ hash: String, expiresAt: Date, createdAt: { type: Date, default: Date.now } }],
  passwordResetTokenHash: { type: String, select: false },
  passwordResetExpiresAt: { type: Date, select: false }
}, options);
userSchema.set('toJSON', { transform: (_doc, ret) => { delete ret.passwordHash; delete ret.refreshTokenHashes; delete ret.passwordResetTokenHash; return ret; } });

const studentProfileSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  headline: { type: String, trim: true, maxlength: 160 },
  bio: { type: String, trim: true, maxlength: 2000 },
  location: String,
  skills: [skillSchema],
  interests: [String],
  preferredRoles: [String],
  preferredLocations: [String],
  preferredWorkModes: [{ type: String, enum: ['remote', 'hybrid', 'onsite'] }],
  minimumStipend: { type: Number, min: 0, default: 0 },
  resumeId: { type: Schema.Types.ObjectId, ref: 'Resume' },
  resumeExtractedSkills: [skillSchema],
  confirmedSkills: [skillSchema],
  education: [{ institution: String, course: String, graduationYear: Number }],
  projects: [{ title: String, description: String, skills: [String], url: String }],
  certifications: [{ name: String, issuer: String, issuedAt: Date, url: String }],
  profileCompletion: { type: Number, min: 0, max: 100, default: 0 },
  recentlyViewedInternships: [{ type: Schema.Types.ObjectId, ref: 'Internship' }]
}, options);

const resumeSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  originalFileName: { type: String, required: true },
  storedFileName: { type: String, required: true },
  fileUrl: String,
  mimeType: { type: String, enum: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'], required: true },
  fileSize: { type: Number, required: true, max: 5 * 1024 * 1024 },
  extractedText: { type: String, select: false },
  extractedSkills: [skillSchema],
  processingStatus: { type: String, enum: ['queued', 'processing', 'completed', 'failed'], default: 'queued' },
  processingError: String,
  uploadedAt: { type: Date, default: Date.now }
}, options);

const verificationSignalSchema = new Schema({
  code: String, label: String, severity: { type: String, enum: ['positive', 'warning', 'danger'] },
  scoreImpact: Number, detail: String
}, { _id: false });

// One row per portal/board an internship was seen on. The same opening is often
// advertised on the employer's own careers page, an ATS, and a job portal at once;
// we keep a single Internship and record every place it was observed here.
const internshipSourceSchema = new Schema({
  name: { type: String, required: true },
  type: String,
  url: String,
  isCanonical: { type: Boolean, default: false },
  firstSeenAt: { type: Date, default: Date.now },
  lastSeenAt: { type: Date, default: Date.now }
}, { _id: false });

// Places the listing is also visible that we are NOT permitted to collect from
// (LinkedIn, Indeed, Internshala). Reference only - never fetched, never parsed.
const externalReferenceSchema = new Schema({
  source: { type: String, required: true },
  url: { type: String, required: true }
}, { _id: false });

const internshipSchema = new Schema({
  title: { type: String, required: true, trim: true, index: 'text' },
  companyName: { type: String, required: true, trim: true, index: 'text' },
  companyDomain: String,
  companyWebsite: String,
  description: { type: String, default: '' },
  responsibilities: [String],
  requiredSkills: [{ type: String, lowercase: true, trim: true, index: true }],
  preferredSkills: [{ type: String, lowercase: true, trim: true }],
  location: { type: String, index: true },
  workMode: { type: String, enum: ['remote', 'hybrid', 'onsite'], default: 'onsite' },
  duration: String,
  stipend: { minimum: Number, maximum: Number },
  currency: { type: String, default: 'INR' },
  applicationDeadline: { type: Date, index: true },
  applicationUrl: { type: String, required: true },
  canonicalApplicationUrl: { type: String, index: true },
  sourceName: { type: String, required: true, index: true },
  sourceUrl: String,
  // Every board this opening was observed on, most-canonical first. sourceName stays
  // the primary attribution so existing queries and the student UI keep working.
  sources: [internshipSourceSchema],
  externalReferences: [externalReferenceSchema],
  // Where the opening was originally advertised when we collected it from elsewhere,
  // e.g. sourceName "Company Career Page" with originalPlatform "LinkedIn".
  originalPlatform: String,
  externalId: String,
  scrapedAt: { type: Date, default: Date.now },
  publishedAt: Date,
  lastSeenAt: { type: Date, default: Date.now },
  contentHash: { type: String, required: true, index: true },
  verificationStatus: { type: String, enum: ['pending', 'verified', 'flagged', 'rejected', 'expired'], default: 'pending', index: true },
  verificationScore: { type: Number, min: 0, max: 100, default: 0 },
  verificationSignals: [verificationSignalSchema],
  verificationExplanation: String,
  recommendedAdminAction: String,
  duplicateOf: { type: Schema.Types.ObjectId, ref: 'Internship' },
  isActive: { type: Boolean, default: true, index: true }
}, options);
// A plain `sparse` compound index does not skip these documents: since sourceName is
// always present, MongoDB still indexes a missing externalId (as null), so two listings
// from the same source that both lack one would collide. A partial index restricted to
// documents that actually have a real externalId is what "unique only when it exists" needs.
internshipSchema.index({ sourceName: 1, externalId: 1 }, { unique: true, partialFilterExpression: { externalId: { $type: 'string' } } });
internshipSchema.index({ companyName: 1, title: 1 });

export const SOURCE_TYPES = [
  'company_careers', 'public_api', 'rss', 'public_board',
  'greenhouse', 'lever', 'ashby', 'smartrecruiters',
  'linkedin_api', 'indeed_api', 'internshala'
];
export const SOURCE_ADAPTERS = [
  'static_html', 'javascript', 'api', 'rss',
  'greenhouse', 'lever', 'ashby', 'smartrecruiters',
  'linkedin', 'indeed', 'internshala'
];
export const INTEGRATION_STATUSES = ['available', 'requires_credentials', 'restricted', 'broken', 'disabled'];

/**
 * Admin-configurable search filter applied to every source that can be queried.
 * Empty keywords/locations mean "no filter on that axis" rather than "match nothing",
 * so a source is never silently narrowed to one hard-coded city.
 */
const sourceQuerySchema = new Schema({
  keywords: { type: [String], default: [] },
  locations: { type: [String], default: [] },
  remoteOnly: { type: Boolean, default: false },
  minimumStipend: { type: Number, default: null },
  internshipOnly: { type: Boolean, default: true },
  maxResults: { type: Number, default: 100, min: 1, max: 1000 }
}, { _id: false });

const scrapeSourceSchema = new Schema({
  name: { type: String, required: true, unique: true },
  baseUrl: { type: String, required: true },
  listingUrl: String,
  sourceType: { type: String, enum: SOURCE_TYPES, required: true },
  adapter: { type: String, enum: SOURCE_ADAPTERS, default: 'static_html' },
  isEnabled: { type: Boolean, default: false },
  // Whether this source can be automated at all, and the human-readable reason.
  // A source is never presented to the admin as working unless it really is.
  integrationStatus: { type: String, enum: INTEGRATION_STATUSES, default: 'available', index: true },
  integrationMessage: { type: String, default: '' },
  // Provider handles. Only the one matching `adapter` is used.
  boardToken: String,     // Greenhouse
  companySlug: String,    // Lever, Ashby
  companyIdentifier: String, // SmartRecruiters
  careersUrl: String,
  // The employer's real name. Lever, Ashby and SmartRecruiters do not return one, and
  // falling back to the source name would store "Hevo Data Careers" as the employer.
  companyName: String,
  companyDomain: String,
  requiresApiKey: { type: Boolean, default: false },
  originalPlatform: String,
  query: { type: sourceQuerySchema, default: () => ({}) },
  robotsTxtChecked: { type: Boolean, default: false },
  robotsTxtAllowed: { type: Boolean, default: false },
  robotsTxtNote: String,
  termsReviewed: { type: Boolean, default: false },
  termsNote: String,
  lastTestedAt: Date,
  lastTestResult: Schema.Types.Mixed,
  requestDelayMs: { type: Number, default: 1500, min: 250 },
  maxPages: { type: Number, default: 5, min: 1, max: 100 },
  pagination: {
    type: { type: String, enum: ['none', 'next_button', 'page_param'], default: 'none' },
    maxPages: { type: Number, default: 1, min: 1, max: 100 },
    pageParam: { type: String, default: 'page' }
  },
  selectors: { type: Map, of: String, default: {} },
  headers: { type: Map, of: String, default: {} },
  lastSuccessfulRun: Date,
  lastFailedRun: Date,
  failureCount: { type: Number, default: 0 },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, options);

const scrapeJobSchema = new Schema({
  sourceId: { type: Schema.Types.ObjectId, ref: 'ScrapeSource', required: true, index: true },
  // `blocked` is distinct from `failed`: the source was never contacted because
  // robots.txt/terms/credentials disallow it, so it is not a fault to retry.
  status: { type: String, enum: ['queued', 'running', 'completed', 'partially_completed', 'failed', 'blocked', 'cancelled'], default: 'queued', index: true },
  currentMessage: String,
  startedAt: Date, completedAt: Date, lastProgressAt: Date, pagesVisited: { type: Number, default: 0 },
  itemsFound: { type: Number, default: 0 }, itemsInserted: { type: Number, default: 0 },
  itemsUpdated: { type: Number, default: 0 }, duplicatesFound: { type: Number, default: 0 },
  itemsFlagged: { type: Number, default: 0 }, errorMessage: String,
  triggeredBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: { createdAt: true, updatedAt: false } });

const scrapeJobLogSchema = new Schema({
  jobId: { type: Schema.Types.ObjectId, ref: 'ScrapeJob', required: true, index: true },
  level: { type: String, enum: ['info', 'warning', 'error'], default: 'info' },
  message: { type: String, required: true },
  context: Schema.Types.Mixed
}, { timestamps: { createdAt: true, updatedAt: false } });

const skillMatchSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  internshipId: { type: Schema.Types.ObjectId, ref: 'Internship', required: true },
  matchScore: { type: Number, min: 0, max: 100, required: true },
  exactMatchedSkills: [String], semanticMatchedSkills: [{ studentSkill: String, internshipSkill: String, similarity: Number }],
  missingSkills: [String], missingPreferredSkills: [String], underdevelopedSkills: [String],
  explanation: String, modelVersion: String, calculatedAt: { type: Date, default: Date.now }
}, options);
skillMatchSchema.index({ userId: 1, internshipId: 1 }, { unique: true });

const roadmapStepSchema = new Schema({
  order: Number, skill: String, topic: String, description: String, prerequisites: [String],
  learningResources: [{ title: String, url: String, provider: String, isFree: Boolean }],
  estimatedHours: Number, miniProject: String,
  completionStatus: { type: String, enum: ['not_started', 'in_progress', 'completed'], default: 'not_started' }
}, { _id: true });

const roadmapSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  internshipId: { type: Schema.Types.ObjectId, ref: 'Internship', required: true },
  targetRole: String, missingSkills: [String], steps: [roadmapStepSchema],
  estimatedDuration: String, progressPercentage: { type: Number, min: 0, max: 100, default: 0 },
  status: { type: String, enum: ['active', 'completed', 'archived'], default: 'active' },
  generatedBy: { type: String, default: 'deterministic-v1' }
}, options);
roadmapSchema.index({ userId: 1, internshipId: 1 }, { unique: true });

const savedInternshipSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  internshipId: { type: Schema.Types.ObjectId, ref: 'Internship', required: true },
  savedAt: { type: Date, default: Date.now }
});
savedInternshipSchema.index({ userId: 1, internshipId: 1 }, { unique: true });

const adminAuditLogSchema = new Schema({
  adminId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  action: { type: String, required: true }, entityType: String, entityId: Schema.Types.Mixed,
  previousValue: Schema.Types.Mixed, newValue: Schema.Types.Mixed,
  ipAddress: String, userAgent: String, createdAt: { type: Date, default: Date.now, index: true }
});

const loginAttemptSchema = new Schema({
  emailHash: String, roleAttempted: String, success: Boolean, reason: String,
  ipAddress: String, userAgent: String, createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 90 }
});

const skillTaxonomySchema = new Schema({
  canonicalName: { type: String, required: true, unique: true, lowercase: true },
  displayName: { type: String, required: true }, aliases: [String], category: String,
  prerequisites: [String], learningResources: [{ title: String, url: String, provider: String, isFree: Boolean }],
  isActive: { type: Boolean, default: true }
}, options);

export const User = mongoose.model('User', userSchema);
export const StudentProfile = mongoose.model('StudentProfile', studentProfileSchema);
export const Resume = mongoose.model('Resume', resumeSchema);
export const Internship = mongoose.model('Internship', internshipSchema);
export const ScrapeSource = mongoose.model('ScrapeSource', scrapeSourceSchema);
export const ScrapeJob = mongoose.model('ScrapeJob', scrapeJobSchema);
export const ScrapeJobLog = mongoose.model('ScrapeJobLog', scrapeJobLogSchema);
export const SkillMatch = mongoose.model('SkillMatch', skillMatchSchema);
export const Roadmap = mongoose.model('Roadmap', roadmapSchema);
export const SavedInternship = mongoose.model('SavedInternship', savedInternshipSchema);
export const AdminAuditLog = mongoose.model('AdminAuditLog', adminAuditLogSchema);
export const LoginAttempt = mongoose.model('LoginAttempt', loginAttemptSchema);
export const SkillTaxonomy = mongoose.model('SkillTaxonomy', skillTaxonomySchema);
