import cors from 'cors';
import express from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import { PDFParse } from 'pdf-parse';
import cron from 'node-cron';
import path from 'path';
import { fileURLToPath } from 'url';
import axios from 'axios';

import {
  Internship,
  FlaggedListing,
  ScrapeSource,
  StudentProfile,
  RoadmapModule
} from './models.js';
import { scrapeSource } from './scraper.js';

// Setup file paths for serving static mock page
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const port = process.env.PORT || 4000;
const host = process.env.HOST || '127.0.0.1';

app.use(cors());
app.use(express.json());

// Serve the mock job board page statically
app.use('/mock', express.static(path.join(__dirname, 'mock_pages')));

// Connect to MongoDB
mongoose.connect('mongodb://127.0.0.1:27017/internly')
  .then(() => {
    console.log('Connected to MongoDB at mongodb://127.0.0.1:27017/internly');
    seedDatabase();
  })
  .catch(err => {
    console.error('MongoDB connection error:', err);
  });

// Seed Initial Mock Data if MongoDB collections are empty
async function seedDatabase() {
  try {
    const { internships, flaggedListings, scrapeSources, studentProfile, roadmapModules } = await import('./data.js');

    const internshipCount = await Internship.countDocuments();
    if (internshipCount === 0) {
      await Internship.insertMany(internships);
      console.log('Seeded internships.');
    }

    const flagsCount = await FlaggedListing.countDocuments();
    if (flagsCount === 0) {
      await FlaggedListing.insertMany(flaggedListings);
      console.log('Seeded flagged listings.');
    }

    const sourcesCount = await ScrapeSource.countDocuments();
    if (sourcesCount === 0) {
      // Set the target URL for local mock testing
      const seededSources = scrapeSources.map(s => {
        if (s.name === 'Company pages' || s.id === 4) {
          return { ...s, targetUrl: 'http://127.0.0.1:4000/mock/mock_portal.html' };
        }
        return { ...s, targetUrl: 'http://127.0.0.1:4000/mock/mock_portal.html' };
      });
      await ScrapeSource.insertMany(seededSources);
      console.log('Seeded scrape sources.');
    }

    const profileCount = await StudentProfile.countDocuments();
    if (profileCount === 0) {
      await StudentProfile.create(studentProfile);
      console.log('Seeded student profile.');
    }

    const modulesCount = await RoadmapModule.countDocuments();
    if (modulesCount === 0) {
      await RoadmapModule.insertMany(roadmapModules);
      console.log('Seeded roadmap modules.');
    }
  } catch (err) {
    console.error('Error seeding database:', err);
  }
}

// REST Client Helper to communicate with Python Flask service
const PYTHON_SERVICE_URL = 'http://127.0.0.1:5000/api';

async function callAiExtractSkills(text) {
  try {
    const res = await axios.post(`${PYTHON_SERVICE_URL}/extract-skills`, { text });
    return res.data.skills || [];
  } catch (err) {
    console.error('AI Service /extract-skills failed, falling back to local JS matching');
    const knownSkills = ['React', 'JavaScript', 'TypeScript', 'CSS', 'HTML', 'Git', 'Node.js', 'MongoDB', 'Python', 'SQL', 'Figma', 'Testing', 'REST APIs', 'Machine Learning'];
    const textLower = text.toLowerCase();
    return knownSkills.filter(skill => textLower.includes(skill.toLowerCase()));
  }
}

async function callAiMatchSkills(studentSkills, requiredSkills) {
  try {
    const res = await axios.post(`${PYTHON_SERVICE_URL}/match-skills`, {
      student_skills: studentSkills,
      required_skills: requiredSkills
    });
    return {
      match_score: res.data.match_score,
      missing_skills: res.data.missing_skills
    };
  } catch (err) {
    // Fallback simple Jaccard similarity / overlap check if python app is unreachable
    const owned = new Set(studentSkills.map(s => s.toLowerCase().trim()));
    const required = requiredSkills.map(s => s.toLowerCase().trim());
    const hits = required.filter(skill => owned.has(skill));
    const score = required.length ? Math.round((hits.length / required.length) * 100) : 100;
    const missing = requiredSkills.filter(skill => !owned.has(skill.toLowerCase().trim()));
    return {
      match_score: score,
      missing_skills: missing
    };
  }
}

// Setup node-cron schedule for background scraping
// Runs every hour
cron.schedule('0 * * * *', async () => {
  console.log('Cron: Starting scheduled scrape jobs...');
  try {
    const sources = await ScrapeSource.find();
    for (const source of sources) {
      await scrapeSource(source.id);
    }
    console.log('Cron: Scheduled scrape completed.');
  } catch (err) {
    console.error('Cron: Scrape failed', err);
  }
});

// APIs
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'Internly API', timestamp: new Date().toISOString() });
});

app.get('/api/internships', async (req, res) => {
  try {
    const { query = '', location = 'All locations', domain = 'All roles', duration = 'Any duration', stipend = 'Any stipend', skill = '' } = req.query;
    const q = String(query).trim().toLowerCase();
    const selectedLocation = String(location);
    const selectedDomain = String(domain);
    const selectedDuration = String(duration);
    const selectedStipend = String(stipend);
    const selectedSkill = String(skill).trim().toLowerCase();

    // Query active verified listings
    let dbQuery = { verified: true };

    if (selectedLocation !== 'All locations') {
      dbQuery.$or = [{ location: selectedLocation }, { mode: selectedLocation }];
    }
    if (selectedDomain !== 'All roles') {
      dbQuery.domain = selectedDomain;
    }
    if (selectedSkill) {
      dbQuery.skills = { $regex: selectedSkill, $options: 'i' };
    }
    if (selectedStipend !== 'Any stipend') {
      dbQuery.stipend = { $gte: selectedStipend === '₹25k+' ? 25000 : 20000 };
    }

    let results = await Internship.find(dbQuery);

    if (selectedDuration !== 'Any duration') {
      results = results.filter(item => {
        const months = Number.parseInt(item.duration, 10);
        return selectedDuration === 'Up to 4 months' ? months <= 4 : months >= 5 && months <= 6;
      });
    }

    if (q) {
      results = results.filter(item => 
        item.role.toLowerCase().includes(q) ||
        item.company.toLowerCase().includes(q) ||
        item.skills.some(s => s.toLowerCase().includes(q))
      );
    }

    const profile = await StudentProfile.findOne({ id: 'student-ak' }) || { skills: [] };

    // Dynamically calculate match score and gaps via AI microservice
    const mappedResults = await Promise.all(results.map(async item => {
      const matchDetails = await callAiMatchSkills(profile.skills, item.skills);
      return {
        id: item.id,
        role: item.role,
        company: item.company,
        initials: item.initials,
        color: item.color,
        location: item.location,
        mode: item.mode,
        duration: item.duration,
        stipend: item.stipend,
        stipendLabel: item.stipendLabel || `INR ${(item.stipend / 1000).toFixed(0)}k / month`,
        domain: item.domain,
        source: item.source,
        sourceUrl: item.sourceUrl,
        skills: item.skills,
        posted: item.posted,
        description: item.description,
        deadline: item.deadline,
        verified: item.verified,
        verification: item.verification,
        riskScore: item.riskScore,
        match: matchDetails.match_score,
        missingSkills: matchDetails.missing_skills
      };
    }));

    // Sort by match score descending
    mappedResults.sort((a, b) => b.match - a.match);

    res.json(mappedResults);
  } catch (error) {
    console.error('Error fetching internships:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

app.get('/api/internships/:id', async (req, res) => {
  try {
    const internship = await Internship.findOne({ id: Number(req.params.id) });
    if (!internship || !internship.verified) {
      return res.status(404).json({ message: 'Internship not found' });
    }

    const profile = await StudentProfile.findOne({ id: 'student-ak' }) || { skills: [] };
    const matchDetails = await callAiMatchSkills(profile.skills, internship.skills);

    res.json({
      id: internship.id,
      role: internship.role,
      company: internship.company,
      initials: internship.initials,
      color: internship.color,
      location: internship.location,
      mode: internship.mode,
      duration: internship.duration,
      stipend: internship.stipend,
      stipendLabel: internship.stipendLabel || `INR ${(internship.stipend / 1000).toFixed(0)}k / month`,
      domain: internship.domain,
      source: internship.source,
      sourceUrl: internship.sourceUrl,
      skills: internship.skills,
      posted: internship.posted,
      description: internship.description,
      deadline: internship.deadline,
      verified: internship.verified,
      verification: internship.verification,
      riskScore: internship.riskScore,
      match: matchDetails.match_score,
      missingSkills: matchDetails.missing_skills
    });
  } catch (error) {
    console.error('Error fetching internship details:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

app.get('/api/profile', async (_req, res) => {
  try {
    const profile = await StudentProfile.findOne({ id: 'student-ak' });
    res.json(profile || { id: 'student-ak', name: 'Akshath', skills: [], progress: [] });
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

app.put('/api/profile', async (req, res) => {
  try {
    const skills = Array.isArray(req.body.skills) ? req.body.skills : [];
    const cleanSkills = [...new Set(skills.map(String).map(s => s.trim()).filter(Boolean))];

    let profile = await StudentProfile.findOne({ id: 'student-ak' });
    if (!profile) {
      profile = new StudentProfile({ id: 'student-ak', name: 'Akshath', skills: cleanSkills, progress: [] });
    } else {
      profile.skills = cleanSkills;
    }
    await profile.save();

    res.json(profile);
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

app.post('/api/profile/resume', upload.single('resume'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'Resume file is required' });
    }

    let text = '';
    if (req.file.mimetype === 'application/pdf') {
      const parser = new PDFParse({ data: new Uint8Array(req.file.buffer) });
      await parser.load();
      text = await parser.getText();
    } else {
      text = req.file.buffer.toString('utf8');
    }

    const fallback = await callAiExtractSkills(text);

    let profile = await StudentProfile.findOne({ id: 'student-ak' });
    if (!profile) {
      profile = new StudentProfile({ id: 'student-ak', name: 'Akshath', skills: fallback, resumeFile: req.file.originalname, progress: [] });
    } else {
      profile.resumeFile = req.file.originalname;
      profile.skills = [...new Set([...profile.skills, ...fallback])];
    }
    await profile.save();

    res.json({ extractedSkills: fallback, profile });
  } catch (error) {
    console.error('Error parsing resume:', error);
    res.status(500).json({ message: 'Internal server error parsing resume' });
  }
});

app.get('/api/roadmap', async (_req, res) => {
  try {
    const profile = await StudentProfile.findOne({ id: 'student-ak' }) || { skills: [], progress: [] };
    const internships = await Internship.find({ verified: true });
    const modules = await RoadmapModule.find().sort('id');

    // Calculate dynamic missing frequency
    const missingFrequency = {};
    for (const item of internships) {
      const matchDetails = await callAiMatchSkills(profile.skills, item.skills);
      matchDetails.missing_skills.forEach(skill => {
        missingFrequency[skill] = (missingFrequency[skill] || 0) + 1;
      });
    }

    const completion = modules.length ? Math.round((profile.progress.filter(id => modules.map(m => m.id).includes(id)).length / modules.length) * 100) : 0;

    res.json({
      targetRole: 'Frontend Internship',
      completion,
      recommendedBecause: 'TypeScript, testing, and portfolio depth appear most often in your high-match roles.',
      missingFrequency,
      modules: modules.map(m => ({
        id: m.id,
        week: m.week,
        skill: m.skill,
        title: m.title,
        desc: m.desc,
        lessons: m.lessons,
        time: m.time,
        resource: m.resource,
        done: profile.progress.includes(m.id)
      }))
    });
  } catch (error) {
    console.error('Error loading roadmap:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

app.patch('/api/roadmap/:id/toggle', async (req, res) => {
  try {
    const id = Number(req.params.id);
    let profile = await StudentProfile.findOne({ id: 'student-ak' });
    if (!profile) {
      profile = new StudentProfile({ id: 'student-ak', name: 'Akshath', skills: [], progress: [id] });
    } else {
      if (profile.progress.includes(id)) {
        profile.progress = profile.progress.filter(x => x !== id);
      } else {
        profile.progress.push(id);
      }
    }
    await profile.save();

    res.json({ progress: profile.progress });
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

app.get('/api/admin/overview', async (_req, res) => {
  try {
    const activeCount = await Internship.countDocuments({ verified: true });
    const flaggedCount = await FlaggedListing.countDocuments();
    const sources = await ScrapeSource.find();
    const healthySources = sources.filter(s => s.status === 'Healthy').length;

    const stats = [
      { id: 'active', value: activeCount, label: 'Active listings', trend: '+8.2%' },
      { id: 'verified', value: activeCount, label: 'Verified today', trend: '+124' },
      { id: 'review', value: flaggedCount, label: 'Needs review', alert: true },
      { id: 'sources', value: `${healthySources} / ${sources.length}`, label: 'Sources healthy', trend: `${sources.length ? Math.round((healthySources / sources.length) * 100) : 0}%` }
    ];

    // Mock scraping logs over time
    const activityBars = [45, 68, 51, 82, 66, 90, 73, 94, 85, 100, 78, 88];

    res.json({ stats, sources, activityBars });
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

app.get('/api/admin/flags', async (_req, res) => {
  try {
    const flags = await FlaggedListing.find();
    res.json(flags);
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

app.patch('/api/admin/flags/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const action = req.body.action === 'approve' ? 'approved' : 'rejected';
    
    const flagged = await FlaggedListing.findOne({ id });
    if (!flagged) {
      return res.status(404).json({ message: 'Flagged listing not found' });
    }

    if (action === 'approved') {
      const maxIdInternship = await Internship.findOne().sort('-id');
      const nextId = (maxIdInternship && maxIdInternship.id ? maxIdInternship.id : 0) + 1;

      const newInternship = new Internship({
        id: nextId,
        role: flagged.role,
        company: flagged.company,
        initials: flagged.company.slice(0, 2).toUpperCase(),
        color: '#1d775d',
        location: flagged.location,
        mode: flagged.location === 'Remote' ? 'Remote' : 'Hybrid',
        duration: '3 months',
        stipend: 15000,
        stipendLabel: 'INR 15k / month',
        domain: flagged.role.toLowerCase().includes('design') ? 'Design' : (flagged.role.toLowerCase().includes('data') || flagged.role.toLowerCase().includes('ml') ? 'Data & AI' : 'Development'),
        source: flagged.source,
        sourceUrl: '#',
        skills: flagged.requiredSkills,
        posted: 'Just now',
        description: 'Admin-approved listing after manual verification review.',
        deadline: '15 Sep 2026',
        verified: true,
        verification: ['Approved by admin review'],
        riskScore: 15
      });
      await newInternship.save();
    }

    await FlaggedListing.deleteOne({ id });

    // Recompute overview stats
    const activeCount = await Internship.countDocuments({ verified: true });
    const remainingFlagsCount = await FlaggedListing.countDocuments();
    const sources = await ScrapeSource.find();
    const healthySources = sources.filter(s => s.status === 'Healthy').length;

    const stats = [
      { id: 'active', value: activeCount, label: 'Active listings', trend: '+8.2%' },
      { id: 'verified', value: activeCount, label: 'Verified today', trend: '+124' },
      { id: 'review', value: remainingFlagsCount, label: 'Needs review', alert: true },
      { id: 'sources', value: `${healthySources} / ${sources.length}`, label: 'Sources healthy', trend: `${sources.length ? Math.round((healthySources / sources.length) * 100) : 0}%` }
    ];

    res.json({ action, listing: flagged, remaining: remainingFlagsCount, stats });
  } catch (error) {
    console.error('Error responding to flagged listing:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

app.post('/api/admin/scrape/run', async (_req, res) => {
  try {
    const sources = await ScrapeSource.find();
    
    let totalAdded = 0;
    let totalFlaged = 0;

    for (const source of sources) {
      const result = await scrapeSource(source.id);
      if (result.listingsFound) totalAdded += result.listingsFound;
      if (result.flaggedCount) totalFlaged += result.flaggedCount;
    }

    const freshSources = await ScrapeSource.find();
    const freshFlags = await FlaggedListing.find();
    
    // Compute stats
    const activeCount = await Internship.countDocuments({ verified: true });
    const healthySources = freshSources.filter(s => s.status === 'Healthy').length;

    const stats = [
      { id: 'active', value: activeCount, label: 'Active listings', trend: '+8.2%' },
      { id: 'verified', value: activeCount, label: 'Verified today', trend: '+124' },
      { id: 'review', value: freshFlags.length, label: 'Needs review', alert: true },
      { id: 'sources', value: `${healthySources} / ${freshSources.length}`, label: 'Sources healthy', trend: `${freshSources.length ? Math.round((healthySources / freshSources.length) * 100) : 0}%` }
    ];

    res.json({
      message: `Scrape completed. Found ${totalAdded} verified and flagged ${totalFlaged} listings.`,
      sources: freshSources,
      flags: freshFlags,
      stats
    });
  } catch (error) {
    console.error('Manual scrape trigger failed:', error);
    res.status(500).json({ message: 'Scrape process encountered an error.' });
  }
});

app.get('/api/analytics', async (_req, res) => {
  try {
    const activeInternships = await Internship.find({ verified: true });
    
    const skillCounts = {};
    activeInternships.forEach(item => {
      item.skills.forEach(skill => {
        skillCounts[skill] = (skillCounts[skill] || 0) + 1;
      });
    });

    const total = activeInternships.length || 1;
    const skills = Object.entries(skillCounts)
      .map(([name, count]) => [name, Math.round((count / total) * 100)])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    const companiesCount = new Set(activeInternships.map(item => item.company)).size;

    res.json({
      skills,
      activeCompanies: companiesCount,
      verifiedListings: activeInternships.length,
      insight: 'AI and full-stack roles are growing fastest, with Python and React appearing together in more cross-functional internships.'
    });
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

app.listen(port, host, () => {
  console.log(`Internly API running on http://${host}:${port}`);
});
