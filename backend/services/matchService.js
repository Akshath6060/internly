import axios from 'axios';
import { config } from '../config.js';
import { SkillMatch } from '../models.js';

export async function calculateMatch(userId, profile, internship) {
  const studentSkills = profile.skills.map(skill => typeof skill === 'string' ? { name: skill, normalizedName: skill.toLowerCase(), proficiencyLevel: 'beginner' } : skill);
  const payload = {
    student_skills: studentSkills,
    required_skills: internship.requiredSkills,
    preferred_skills: internship.preferredSkills,
    projects: profile.projects,
    description: internship.description
  };
  let result;
  try { result = (await axios.post(`${config.aiServiceUrl}/match-skills`, payload, { timeout: 20000 })).data; }
  catch {
    const owned = new Set(studentSkills.map(skill => skill.normalizedName));
    const exact = internship.requiredSkills.filter(skill => owned.has(skill));
    result = {
      match_score: internship.requiredSkills.length ? Math.round(exact.length / internship.requiredSkills.length * 45) : 45,
      exact_matched_skills: exact, semantic_matched_skills: [],
      missing_skills: internship.requiredSkills.filter(skill => !owned.has(skill)),
      missing_preferred_skills: internship.preferredSkills.filter(skill => !owned.has(skill)),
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
