import axios from 'axios';
import { config } from '../config.js';
import { SkillMatch, SkillTaxonomy } from '../models.js';

const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function inferSkillsFromText(text, taxonomy) {
  const content = String(text || '').toLowerCase();
  return taxonomy.flatMap(skill => {
    const names = [skill.canonicalName, skill.displayName, ...(skill.aliases || [])].filter(Boolean);
    return names.some(name => new RegExp(`(^|[^a-z0-9])${escapeRegex(String(name).toLowerCase())}([^a-z0-9]|$)`, 'i').test(content))
      ? [skill.canonicalName]
      : [];
  });
}

export async function calculateMatch(userId, profile, internship) {
  const studentSkills = (profile?.skills || []).map(skill => typeof skill === 'string' ? { name: skill, normalizedName: skill.toLowerCase(), proficiencyLevel: 'beginner' } : skill);
  let requiredSkills = internship.requiredSkills || [];
  if (!requiredSkills.length) {
    const taxonomy = await SkillTaxonomy.find({ isActive: true }).lean();
    requiredSkills = inferSkillsFromText(`${internship.title} ${internship.description}`, taxonomy);
    if (requiredSkills.length) {
      internship.requiredSkills = requiredSkills;
      await internship.save();
    }
  }
  const payload = {
    student_skills: studentSkills,
    required_skills: requiredSkills,
    preferred_skills: internship.preferredSkills || [],
    projects: profile?.projects || [],
    description: internship.description
  };
  let result;
  try { result = (await axios.post(`${config.aiServiceUrl}/match-skills`, payload, { timeout: 20000 })).data; }
  catch {
    const owned = new Set(studentSkills.map(skill => skill.normalizedName));
    const exact = requiredSkills.filter(skill => owned.has(skill));
    result = {
      match_score: requiredSkills.length ? Math.round(exact.length / requiredSkills.length * 100) : 0,
      exact_matched_skills: exact, semantic_matched_skills: [],
      missing_skills: requiredSkills.filter(skill => !owned.has(skill)),
      missing_preferred_skills: (internship.preferredSkills || []).filter(skill => !owned.has(skill)),
      underdeveloped_skills: [], explanation: 'Fallback score uses exact required-skill coverage only.',
      model_version: 'exact-fallback-v1'
    };
  }
  return SkillMatch.findOneAndUpdate({ userId, internshipId: internship._id }, {
    matchScore: Math.max(0, Math.min(100, result.match_score)),
    exactMatchedSkills: result.exact_matched_skills || [], semanticMatchedSkills: result.semantic_matched_skills || [],
    missingSkills: result.missing_skills || [], missingPreferredSkills: result.missing_preferred_skills || [],
    underdevelopedSkills: result.underdeveloped_skills || [], explanation: result.explanation,
    modelVersion: result.model_version || 'all-MiniLM-L6-v2-weighted-v1', calculatedAt: new Date()
  }, { upsert: true, new: true, runValidators: true });
}
