export const internships = [
  {
    id: 1,
    role: 'Frontend Developer Intern',
    company: 'Razorpay',
    initials: 'RZ',
    color: '#5964dc',
    location: 'Bengaluru',
    mode: 'Hybrid',
    duration: '6 months',
    stipend: 25000,
    domain: 'Development',
    source: 'Company careers',
    sourceUrl: 'https://razorpay.com/jobs/',
    skills: ['React', 'JavaScript', 'CSS', 'Git'],
    posted: '2h ago',
    description: 'Build thoughtful payment experiences used by millions of businesses across India.',
    deadline: '12 Aug 2026',
    verified: true,
    verification: ['Official company domain matched', 'No fee language detected', 'Cross-posted on trusted source'],
    riskScore: 4
  },
  {
    id: 2,
    role: 'Product Design Intern',
    company: 'CRED',
    initials: 'CR',
    color: '#191919',
    location: 'Bengaluru',
    mode: 'On-site',
    duration: '4 months',
    stipend: 30000,
    domain: 'Design',
    source: 'Wellfound',
    sourceUrl: 'https://wellfound.com/',
    skills: ['Figma', 'UX Research', 'Prototyping'],
    posted: '5h ago',
    description: 'Shape simple, delightful experiences for a fast-growing members-only platform.',
    deadline: '18 Aug 2026',
    verified: true,
    verification: ['Employer profile verified', 'Domain age check passed'],
    riskScore: 6
  },
  {
    id: 3,
    role: 'Data Science Intern',
    company: 'Freshworks',
    initials: 'FW',
    color: '#ef5b3f',
    location: 'Chennai',
    mode: 'Hybrid',
    duration: '6 months',
    stipend: 22000,
    domain: 'Data & AI',
    source: 'LinkedIn Jobs',
    sourceUrl: 'https://linkedin.com/jobs/',
    skills: ['Python', 'SQL', 'Machine Learning'],
    posted: '1d ago',
    description: 'Turn product data into clear insights and practical machine-learning models.',
    deadline: '25 Aug 2026',
    verified: true,
    verification: ['Known company domain', 'Duplicate check clean'],
    riskScore: 8
  },
  {
    id: 4,
    role: 'Backend Engineering Intern',
    company: 'Postman',
    initials: 'PM',
    color: '#ff6c37',
    location: 'Remote',
    mode: 'Remote',
    duration: '6 months',
    stipend: 28000,
    domain: 'Development',
    source: 'Company careers',
    sourceUrl: 'https://postman.com/company/careers/',
    skills: ['Node.js', 'MongoDB', 'REST APIs'],
    posted: '1d ago',
    description: 'Help build reliable services behind the world leading API collaboration platform.',
    deadline: '30 Aug 2026',
    verified: true,
    verification: ['Official career page confirmed', 'No spam indicators'],
    riskScore: 5
  },
  {
    id: 5,
    role: 'Software Engineer Intern',
    company: 'Zoho',
    initials: 'ZO',
    color: '#e44332',
    location: 'Chennai',
    mode: 'On-site',
    duration: '5 months',
    stipend: 20000,
    domain: 'Development',
    source: 'Company careers',
    sourceUrl: 'https://zoho.com/careers/',
    skills: ['Java', 'DSA', 'MySQL'],
    posted: '2d ago',
    description: 'Solve real customer problems alongside an experienced product engineering team.',
    deadline: '02 Sep 2026',
    verified: true,
    verification: ['Official career page confirmed', 'Company registry check passed'],
    riskScore: 7
  },
  {
    id: 6,
    role: 'UI Engineering Intern',
    company: 'BrowserStack',
    initials: 'BS',
    color: '#efb333',
    location: 'Mumbai',
    mode: 'Hybrid',
    duration: '4 months',
    stipend: 24000,
    domain: 'Development',
    source: 'Internshala',
    sourceUrl: 'https://internshala.com/',
    skills: ['React', 'TypeScript', 'Testing'],
    posted: '2d ago',
    description: 'Create accessible interfaces for developer tools used around the globe.',
    deadline: '04 Sep 2026',
    verified: true,
    verification: ['Trusted source', 'Duplicate check clean'],
    riskScore: 9
  }
];

export const flaggedListings = [
  {
    id: 101,
    company: 'BrightPath Solutions',
    role: 'Web Developer Intern',
    location: 'Remote',
    signal: 'Asks for INR 1,500 registration fee',
    risk: 'High',
    source: 'Unknown portal',
    requiredSkills: ['HTML', 'CSS', 'JavaScript']
  },
  {
    id: 102,
    company: 'NextGen Labs',
    role: 'AI Research Intern',
    location: 'Bengaluru',
    signal: 'Company domain is 3 days old',
    risk: 'High',
    source: 'Scraped listing',
    requiredSkills: ['Python', 'Machine Learning']
  },
  {
    id: 103,
    company: 'DigitalCraft Agency',
    role: 'Marketing Intern',
    location: 'Kochi',
    signal: 'Duplicate across 6 sources',
    risk: 'Medium',
    source: 'Aggregator',
    requiredSkills: ['SEO', 'Canva', 'Analytics']
  }
];

export const scrapeSources = [
  { id: 1, name: 'LinkedIn Jobs', type: 'Portal', status: 'Healthy', lastRun: '2 min ago', listingsFound: 214 },
  { id: 2, name: 'Internshala', type: 'Portal', status: 'Healthy', lastRun: '5 min ago', listingsFound: 487 },
  { id: 3, name: 'Wellfound', type: 'Startup portal', status: 'Warning', lastRun: '18 min ago', listingsFound: 96 },
  { id: 4, name: 'Company pages', type: 'Career pages', status: 'Healthy', lastRun: '8 min ago', listingsFound: 149 }
];

export const studentProfile = {
  id: 'student-ak',
  name: 'Akshath',
  skills: ['React', 'JavaScript', 'HTML', 'CSS', 'Git', 'Figma'],
  resumeFile: null,
  progress: [1]
};

export const roadmapModules = [
  { id: 1, week: 'WEEK 1', skill: 'JavaScript', title: 'JavaScript foundations', desc: 'Strengthen closures, async patterns, and modern ES6+.', lessons: 6, time: '4 hrs', resource: 'MDN JavaScript Guide' },
  { id: 2, week: 'WEEK 2', skill: 'TypeScript', title: 'TypeScript essentials', desc: 'Build safer React apps with types, interfaces, and generics.', lessons: 8, time: '6 hrs', resource: 'TypeScript Handbook' },
  { id: 3, week: 'WEEK 3', skill: 'Testing', title: 'Testing React applications', desc: 'Write confident unit and integration tests with Vitest.', lessons: 7, time: '5 hrs', resource: 'React Testing Library docs' },
  { id: 4, week: 'WEEK 4', skill: 'Portfolio', title: 'Build your capstone', desc: 'Ship a production-ready dashboard and add it to your portfolio.', lessons: 5, time: '8 hrs', resource: 'Project checklist' }
];

export const activityBars = [45, 68, 51, 82, 66, 90, 73, 94, 85, 100, 78, 88];
