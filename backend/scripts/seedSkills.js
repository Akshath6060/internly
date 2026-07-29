import mongoose from 'mongoose';
import { config } from '../config.js';
import { SkillTaxonomy } from '../models.js';

const skills = [
  { canonicalName: 'javascript', displayName: 'JavaScript', aliases: ['js', 'ecmascript'], category: 'development', prerequisites: [], learningResources: [{ title: 'MDN JavaScript Guide', url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide', provider: 'MDN', isFree: true }] },
  { canonicalName: 'typescript', displayName: 'TypeScript', aliases: ['ts'], category: 'development', prerequisites: ['javascript'], learningResources: [{ title: 'TypeScript Handbook', url: 'https://www.typescriptlang.org/docs/handbook/intro.html', provider: 'Microsoft', isFree: true }] },
  { canonicalName: 'react', displayName: 'React', aliases: ['reactjs', 'react.js'], category: 'frontend', prerequisites: ['javascript'], learningResources: [{ title: 'React Learn', url: 'https://react.dev/learn', provider: 'React', isFree: true }] },
  { canonicalName: 'node.js', displayName: 'Node.js', aliases: ['node', 'nodejs'], category: 'backend', prerequisites: ['javascript'], learningResources: [{ title: 'Introduction to Node.js', url: 'https://nodejs.org/en/learn/getting-started/introduction-to-nodejs', provider: 'Node.js', isFree: true }] },
  { canonicalName: 'mongodb', displayName: 'MongoDB', aliases: ['mongo'], category: 'database', prerequisites: [], learningResources: [{ title: 'MongoDB University', url: 'https://learn.mongodb.com/', provider: 'MongoDB', isFree: true }] },
  { canonicalName: 'python', displayName: 'Python', aliases: ['python3'], category: 'development', prerequisites: [], learningResources: [{ title: 'Python Tutorial', url: 'https://docs.python.org/3/tutorial/', provider: 'Python', isFree: true }] },
  { canonicalName: 'machine learning', displayName: 'Machine Learning', aliases: ['ml'], category: 'data-ai', prerequisites: ['python'], learningResources: [{ title: 'scikit-learn User Guide', url: 'https://scikit-learn.org/stable/user_guide.html', provider: 'scikit-learn', isFree: true }] }
];
await mongoose.connect(config.mongoUri);
for (const skill of skills) await SkillTaxonomy.findOneAndUpdate({ canonicalName: skill.canonicalName }, skill, { upsert: true, runValidators: true });
console.log(`Seeded ${skills.length} development taxonomy entries and official learning resources.`);
await mongoose.disconnect();
