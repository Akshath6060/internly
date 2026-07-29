import { Roadmap, SkillTaxonomy } from '../models.js';

export async function generateRoadmap(userId, internship, match) {
  const taxonomy = await SkillTaxonomy.find({ canonicalName: { $in: match.missingSkills } });
  const byName = new Map(taxonomy.map(item => [item.canonicalName, item]));
  const ordered = [...match.missingSkills].sort((a, b) => {
    const aPrereq = byName.get(a)?.prerequisites?.length || 0;
    const bPrereq = byName.get(b)?.prerequisites?.length || 0;
    return aPrereq - bPrereq;
  });
  const steps = ordered.map((skill, index) => {
    const entry = byName.get(skill);
    return {
      order: index + 1, skill, topic: entry?.displayName || skill,
      description: `Build practical ${entry?.displayName || skill} proficiency for ${internship.title}.`,
      prerequisites: entry?.prerequisites || [], learningResources: entry?.learningResources || [],
      estimatedHours: 6, miniProject: `Create a small ${skill} project and document the decisions in its README.`
    };
  });
  return Roadmap.findOneAndUpdate({ userId, internshipId: internship._id }, {
    targetRole: internship.title, missingSkills: match.missingSkills, steps,
    estimatedDuration: `${Math.max(1, Math.ceil(steps.reduce((sum, step) => sum + step.estimatedHours, 0) / 8))} weeks`,
    generatedBy: 'deterministic-taxonomy-v1'
  }, { upsert: true, new: true, runValidators: true });
}
