import { Roadmap, SkillTaxonomy } from '../models.js';

export async function generateRoadmap(userId, internship, match) {
  const targetSkills = [...new Set([...(match.missingSkills || []), ...(match.underdevelopedSkills || [])])];
  const taxonomy = await SkillTaxonomy.find({ canonicalName: { $in: targetSkills } });
  const byName = new Map(taxonomy.map(item => [item.canonicalName, item]));
  const ordered = [...targetSkills].sort((a, b) => {
    const aPrereq = byName.get(a)?.prerequisites?.length || 0;
    const bPrereq = byName.get(b)?.prerequisites?.length || 0;
    return aPrereq - bPrereq;
  });
  const steps = ordered.map((skill, index) => {
    const entry = byName.get(skill);
    return {
      order: index + 1, skill, topic: entry?.displayName || skill,
      description: match.underdevelopedSkills?.includes(skill)
        ? `Strengthen your existing ${entry?.displayName || skill} knowledge from beginner level to job-ready proficiency.`
        : `Learn the ${entry?.displayName || skill} concepts used in ${internship.title} work, then demonstrate them in a focused project.`,
      prerequisites: entry?.prerequisites || [], learningResources: entry?.learningResources || [],
      estimatedHours: entry?.prerequisites?.length ? 8 : 6,
      miniProject: `Build a small ${skill} feature relevant to ${internship.title}, add tests, and explain your technical decisions in the README.`
    };
  });
  return Roadmap.findOneAndUpdate({ userId, internshipId: internship._id }, {
    targetRole: internship.title, missingSkills: targetSkills, steps,
    estimatedDuration: `${Math.max(1, Math.ceil(steps.reduce((sum, step) => sum + step.estimatedHours, 0) / 8))} weeks`,
    generatedBy: 'deterministic-taxonomy-v2'
  }, { upsert: true, new: true, runValidators: true });
}
