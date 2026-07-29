import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Search, MapPin, SlidersHorizontal, ShieldCheck, Sparkles, ArrowRight,
  Bookmark, Clock3, Wallet, Building2, Check, ChevronRight, X, Upload,
  Plus, BriefcaseBusiness, UserRound, Route, Bell, Menu, TrendingUp,
  CircleCheck, TriangleAlert, RefreshCw, Eye, ExternalLink, BarChart3,
  Database, GraduationCap, Server, Wifi, WifiOff
} from 'lucide-react';
import './styles.css';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';
let accessToken = null;
const locations = ['All locations', 'Remote', 'Bengaluru', 'Chennai', 'Mumbai'];
const domains = ['All roles', 'Development', 'Design', 'Data & AI'];
const durations = ['Any duration', 'Up to 4 months', '5–6 months'];
const stipends = ['Any stipend', '₹20k+', '₹25k+'];

async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(options.headers || {})
    },
    ...options
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: 'Request failed' }));
    throw new Error(error.error?.message || error.message || 'Request failed');
  }

  const payload = await response.json();
  return payload.data ?? payload;
}

function LegacyApp() {
  const [view, setView] = useState('discover');
  const [query, setQuery] = useState('');
  const [location, setLocation] = useState('All locations');
  const [domain, setDomain] = useState('All roles');
  const [duration, setDuration] = useState('Any duration');
  const [stipend, setStipend] = useState('Any stipend');
  const [skill, setSkill] = useState('');
  const [internships, setInternships] = useState([]);
  const [profile, setProfile] = useState({ skills: [] });
  const [saved, setSaved] = useState([2]);
  const [selected, setSelected] = useState(null);
  const [toast, setToast] = useState('');
  const [mobile, setMobile] = useState(false);
  const [status, setStatus] = useState('loading');
  const [loadingListings, setLoadingListings] = useState(true);
  const isAdmin = ['admin', 'analytics'].includes(view);

  useEffect(() => {
    Promise.all([api('/health'), api('/profile')])
      .then(([, profileData]) => {
        setProfile(profileData);
        setStatus('online');
      })
      .catch(() => setStatus('offline'));
  }, []);

  useEffect(() => {
    setLoadingListings(true);
    const params = new URLSearchParams({ query, location, domain, duration, stipend, skill });
    api(`/internships?${params}`)
      .then(setInternships)
      .catch(() => {
        setInternships([]);
        setStatus('offline');
      })
      .finally(() => setLoadingListings(false));
  }, [query, location, domain, duration, stipend, skill]);

  const notify = message => {
    setToast(message);
    window.setTimeout(() => setToast(''), 2400);
  };

  const navigate = next => {
    setView(next);
    setMobile(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const saveProfile = async skills => {
    const next = await api('/profile', { method: 'PUT', body: JSON.stringify({ skills }) });
    setProfile(next);
    return next;
  };

  const toggleSave = id => setSaved(current => current.includes(id) ? current.filter(x => x !== id) : [...current, id]);
  const savedItems = useMemo(() => internships.filter(item => saved.includes(item.id)), [internships, saved]);

  return (
    <div className={`app ${isAdmin ? 'admin-mode' : ''}`}>
      <Header view={view} navigate={navigate} mobile={mobile} setMobile={setMobile} status={status} />
      <main>
        {view === 'discover' && <Discover query={query} setQuery={setQuery} location={location} setLocation={setLocation} domain={domain} setDomain={setDomain} duration={duration} setDuration={setDuration} stipend={stipend} setStipend={setStipend} skill={skill} setSkill={setSkill} internships={internships} loading={loadingListings} saved={saved} toggleSave={toggleSave} setSelected={setSelected} navigate={navigate} />}
        {view === 'saved' && <Listings title="Saved internships" subtitle="The roles you want to come back to." items={savedItems} saved={saved} toggleSave={toggleSave} setSelected={setSelected} empty="No saved internships yet." />}
        {view === 'profile' && <Profile profile={profile} setProfile={setProfile} saveProfile={saveProfile} notify={notify} />}
        {view === 'roadmap' && <Roadmap notify={notify} />}
        {view === 'admin' && <Admin notify={notify} />}
        {view === 'analytics' && <Analytics />}
      </main>
      {!isAdmin && <Footer navigate={navigate} />}
      {selected && <Detail internship={selected} skills={profile.skills || []} saved={saved} toggleSave={toggleSave} close={() => setSelected(null)} navigate={navigate} notify={notify} />}
      {toast && <div className="toast"><CircleCheck size={18}/>{toast}</div>}
    </div>
  );
}

function Header({ view, navigate, mobile, setMobile, status }) {
  const admin = ['admin', 'analytics'].includes(view);

  return (
    <header className="topbar">
      <button className="brand" onClick={() => navigate('discover')}><span className="brand-mark"><Sparkles size={18}/></span>internly<span>.</span></button>
      <nav className={mobile ? 'nav open' : 'nav'}>
        {!admin ? <>
          <NavButton active={view === 'discover'} onClick={() => navigate('discover')}>Explore</NavButton>
          <NavButton active={view === 'saved'} onClick={() => navigate('saved')}>Saved</NavButton>
          <NavButton active={view === 'roadmap'} onClick={() => navigate('roadmap')}>My roadmap</NavButton>
        </> : <>
          <NavButton active={view === 'admin'} onClick={() => navigate('admin')}>Overview</NavButton>
          <NavButton active={view === 'analytics'} onClick={() => navigate('analytics')}>Analytics</NavButton>
          <NavButton onClick={() => navigate('discover')}>Student view</NavButton>
        </>}
      </nav>
      <div className="header-actions">
        <span className={`api-pill ${status}`}>{status === 'online' ? <Wifi size={14}/> : <WifiOff size={14}/>} API</span>
        <button className="icon-btn" aria-label="Notifications"><Bell size={19}/><i/></button>
        {!admin && <button className="avatar" onClick={() => navigate('profile')}>AK</button>}
        {admin && <button className="avatar admin-avatar" onClick={() => navigate('profile')}>AD</button>}
        <button className="menu" aria-label="Menu" onClick={() => setMobile(!mobile)}><Menu/></button>
      </div>
    </header>
  );
}

function NavButton({ children, active, onClick }) {
  return <button className={active ? 'nav-link active' : 'nav-link'} onClick={onClick}>{children}</button>;
}

function Discover({ query, setQuery, location, setLocation, domain, setDomain, duration, setDuration, stipend, setStipend, skill, setSkill, internships, loading, saved, toggleSave, setSelected, navigate }) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilterCount = [location !== 'All locations', domain !== 'All roles', duration !== 'Any duration', stipend !== 'Any stipend', Boolean(skill.trim())].filter(Boolean).length;
  const clearFilters = () => {
    setLocation('All locations');
    setDomain('All roles');
    setDuration('Any duration');
    setStipend('Any stipend');
    setSkill('');
  };

  return <>
    <section className="hero">
      <div className="eyebrow"><ShieldCheck size={16}/> Every opportunity is human-verified</div>
      <h1>Find the internship<br/>that <em>fits you.</em></h1>
      <p>Discover trusted opportunities, understand your fit, and build the skills to get hired.</p>
      <div className="search-panel">
        <label><Search/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Role, company, or skill"/></label>
        <div className="divider"/>
        <label><MapPin/><select value={location} onChange={e => setLocation(e.target.value)}>{locations.map(item => <option key={item}>{item}</option>)}</select></label>
        <button onClick={() => document.getElementById('openings')?.scrollIntoView({ behavior: 'smooth' })}>Search internships <ArrowRight size={18}/></button>
      </div>
      <div className="trust-row"><span><b>1,240+</b> verified roles</span><span><b>350+</b> trusted companies</span><span><b>0</b> application fees</span></div>
    </section>

    <section className="content-section" id="openings">
      <div className="section-head">
        <div><span className="kicker">CURATED FOR YOU</span><h2>Fresh opportunities</h2><p>Verified roles matched against your current skill profile.</p></div>
        <button className="filter-btn" onClick={() => setFiltersOpen(open => !open)} aria-expanded={filtersOpen}><SlidersHorizontal size={17}/> Filters {activeFilterCount > 0 && <span>{activeFilterCount}</span>}</button>
      </div>
      <div className="filter-chips">
        {domains.map(item => <button key={item} onClick={() => setDomain(item)} className={domain === item ? 'chip active' : 'chip'}>{item}</button>)}
      </div>
      {filtersOpen && <div className="advanced-filters">
        <label><span>Location</span><select value={location} onChange={e => setLocation(e.target.value)}>{locations.map(item => <option key={item}>{item}</option>)}</select></label>
        <label><span>Duration</span><select value={duration} onChange={e => setDuration(e.target.value)}>{durations.map(item => <option key={item}>{item}</option>)}</select></label>
        <label><span>Minimum stipend</span><select value={stipend} onChange={e => setStipend(e.target.value)}>{stipends.map(item => <option key={item}>{item}</option>)}</select></label>
        <label><span>Required skill</span><input value={skill} onChange={e => setSkill(e.target.value)} placeholder="e.g. React"/></label>
        <button onClick={clearFilters} disabled={!activeFilterCount}>Clear all</button>
      </div>}
      <div className="results-summary"><span><ShieldCheck size={15}/>{loading ? 'Checking verified opportunities…' : `${internships.length} verified ${internships.length === 1 ? 'opportunity' : 'opportunities'}`}</span>{activeFilterCount > 0 && <button onClick={clearFilters}>Clear filters <X size={13}/></button>}</div>
      <div className="listing-layout">
        <div className="cards">
          {loading && <div className="empty"><Server size={28}/><h3>Loading verified roles</h3><p>Fetching listings and match scores from the API.</p></div>}
          {!loading && internships.map(i => <InternCard key={i.id} item={i} saved={saved} toggleSave={toggleSave} setSelected={setSelected}/>)}
          {!loading && !internships.length && <div className="empty"><Search size={28}/><h3>No matching roles</h3><p>Try a broader search or another location.</p></div>}
        </div>
        <aside className="profile-card">
          <div className="profile-art"><div className="ring"><b>78%</b><span>profile</span></div></div>
          <h3>Get better matches</h3>
          <p>Add a few more skills and let Internly find roles that fit your strengths.</p>
          <button onClick={() => navigate('profile')}>Complete profile <ArrowRight size={16}/></button>
          <div className="profile-tip"><Sparkles size={17}/><span><b>AI tip</b> Adding projects can improve your match accuracy.</span></div>
        </aside>
      </div>
    </section>

    <section className="how">
      <span className="kicker">HOW IT WORKS</span>
      <h2>Less searching. More growing.</h2>
      <div className="steps">
        <Step n="01" icon={<UserRound/>} title="Build your profile" text="Add skills manually or upload your resume. You stay in control."/>
        <Step n="02" icon={<Sparkles/>} title="See your true fit" text="The API compares your skills with every verified role."/>
        <Step n="03" icon={<Route/>} title="Close the gaps" text="Follow a clear, personalized roadmap for the skills you need."/>
      </div>
    </section>
  </>;
}

function Step({ n, icon, title, text }) {
  return <div className="step"><span className="step-n">{n}</span><div className="step-icon">{icon}</div><h3>{title}</h3><p>{text}</p></div>;
}

function Listings({ title, subtitle, items, saved, toggleSave, setSelected, empty }) {
  return <section className="page"><span className="kicker">YOUR SHORTLIST</span><h1>{title}</h1><p className="page-sub">{subtitle}</p><div className="wide-cards">
    {items.map(i => <InternCard key={i.id} item={i} saved={saved} toggleSave={toggleSave} setSelected={setSelected}/>)}
    {!items.length && <div className="empty"><Bookmark/><h3>{empty}</h3><p>Explore verified roles and tap the bookmark icon.</p></div>}
  </div></section>;
}

function InternCard({ item, saved, toggleSave, setSelected }) {
  return <article className="intern-card" onClick={() => setSelected(item)}>
    <div className="card-top">
      <div className="company-logo" style={{background:item.color}}>{item.initials}</div>
      <div className="card-title"><h3>{item.role}</h3><p>{item.company} <ShieldCheck size={15}/></p></div>
      <button className={saved.includes(item.id) ? 'save saved' : 'save'} onClick={e => {e.stopPropagation(); toggleSave(item.id);}} aria-label="Save internship"><Bookmark size={19}/></button>
    </div>
    <div className="meta"><span><MapPin/>{item.location} · {item.mode}</span><span><Clock3/>{item.duration}</span><span><Wallet/>{item.stipendLabel}</span></div>
    <div className="skill-row">{item.skills.map(s => <span key={s}>{s}</span>)}</div>
    <div className="card-bottom">
      <div className="match"><div className="match-ring" style={{'--score': `${item.match * 3.6}deg`}}><span>{item.match}</span></div><p><b>{item.match > 80 ? 'Great match' : 'Skill gap'}</b><small>{item.missingSkills.length ? `${item.missingSkills.length} missing` : 'Ready to apply'}</small></p></div>
      <span className="posted">{item.posted}</span><button className="open"><ChevronRight/></button>
    </div>
  </article>;
}

function Detail({ internship: i, skills, saved, toggleSave, close, navigate, notify }) {
  return <div className="modal-wrap" onMouseDown={e => e.target === e.currentTarget && close()}>
    <div className="detail">
      <button className="modal-close" onClick={close}><X/></button>
      <div className="detail-head"><div className="company-logo big" style={{background:i.color}}>{i.initials}</div><div><div className="verified"><ShieldCheck size={15}/> VERIFIED OPPORTUNITY</div><h2>{i.role}</h2><p>{i.company} · {i.location}</p></div></div>
      <div className="detail-meta"><span><Clock3/>{i.duration}</span><span><Wallet/>{i.stipendLabel}</span><span><Building2/>{i.mode}</span></div>
      <div className="detail-body">
        <h3>About the role</h3><p>{i.description} You will collaborate with product, design and engineering, own meaningful work, and learn through close mentorship.</p>
        <h3>Skills they are looking for</h3><div className="skill-row">{i.skills.map(s => <span className={skills.includes(s) ? 'have' : ''} key={s}>{skills.includes(s) && <Check size={13}/>} {s}</span>)}</div>
        <h3>Verification checks</h3><div className="verify-list">{i.verification.map(item => <span key={item}><ShieldCheck size={14}/>{item}</span>)}</div>
        <div className="analysis">
          <div className="score-big">{i.match}<small>%</small></div><div><span className="kicker">YOUR MATCH</span><h3>{i.match > 80 ? 'You are a strong fit' : 'You are getting close'}</h3><p>{i.missingSkills.length ? `Build ${i.missingSkills.join(' and ')} to become an even stronger candidate.` : 'You already have all the core skills this role asks for.'}</p></div>
        </div>
        <div className="deadline"><Clock3/> Applications close <b>{i.deadline}</b></div>
      </div>
      <div className="detail-actions"><button className="secondary" onClick={() => toggleSave(i.id)}><Bookmark/> {saved.includes(i.id) ? 'Saved' : 'Save role'}</button><a className="primary apply-link" href={i.sourceUrl} target="_blank" rel="noreferrer" onClick={() => notify('Opening verified source')}>Apply on company site <ExternalLink/></a></div>
      {i.missingSkills.length > 0 && <button className="roadmap-link" onClick={() => {close(); navigate('roadmap');}}>View your skill roadmap <ArrowRight/></button>}
    </div>
  </div>;
}

function Profile({ profile, setProfile, saveProfile, notify }) {
  const [input, setInput] = useState('');
  const skills = profile.skills || [];
  const completion = Math.min(100, Math.round((skills.length / 9) * 100));
  const suggestions = ['TypeScript', 'Node.js', 'UX Research', 'Testing', 'MongoDB'].filter(x => !skills.includes(x));

  const updateSkills = async nextSkills => {
    const next = await saveProfile(nextSkills);
    setProfile(next);
  };

  const add = () => {
    if (!input.trim() || skills.includes(input.trim())) {
      setInput('');
      return;
    }
    updateSkills([...skills, input.trim()]).then(() => notify('Skill added'));
    setInput('');
  };

  const uploadResume = async event => {
    const file = event.target.files?.[0];
    if (!file) return;

    const data = new FormData();
    data.append('resume', file);
    const result = await api('/profile/resume', { method: 'POST', body: data });
    setProfile(result.profile);
    notify(`Resume analyzed - ${result.extractedSkills.length} skills found`);
  };

  return <section className="page profile-page">
    <span className="kicker">YOUR TALENT PROFILE</span><h1>Show us what you can do.</h1><p className="page-sub">A complete profile makes every match score more accurate.</p>
    <div className="profile-grid">
      <div className="panel">
        <div className="panel-head"><div><h2>Your skills</h2><p>Add tools, technologies, and strengths.</p></div><span className="completion">{completion}% complete</span></div>
        <div className="skill-editor">{skills.map(s => <span key={s}>{s}<button onClick={() => updateSkills(skills.filter(x => x !== s))}><X/></button></span>)}</div>
        <div className="add-skill"><input value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} placeholder="e.g. TypeScript"/><button onClick={add}><Plus/> Add skill</button></div>
        <div className="suggestions"><small>SUGGESTED FOR YOU</small>{suggestions.map(s => <button onClick={() => updateSkills([...skills, s]).then(() => notify('Profile updated'))} key={s}><Plus/> {s}</button>)}</div>
      </div>
      <div className="panel resume">
        <div className="upload-icon"><Upload/></div><h2>Upload your resume</h2><p>The backend extracts known skills and lets you keep editing manually.</p>
        <label><input type="file" accept=".pdf,.txt,.doc,.docx" onChange={uploadResume}/><Upload/> Choose resume</label><small>PDF, TXT, or DOCX · Max 5 MB</small>
        <div className="privacy"><ShieldCheck/><span><b>Your data stays yours.</b> The demo API stores only the extracted skill list in memory.</span></div>
      </div>
    </div>
    <button className="save-profile" onClick={() => notify('Profile saved successfully')}>Save changes <Check/></button>
  </section>;
}

function Roadmap({ notify }) {
  const [roadmap, setRoadmap] = useState(null);

  const loadRoadmap = () => api('/roadmap').then(setRoadmap);
  useEffect(() => { loadRoadmap(); }, []);

  const toggle = async module => {
    await api(`/roadmap/${module.id}/toggle`, { method: 'PATCH' });
    await loadRoadmap();
    notify(module.done ? 'Module marked incomplete' : 'Nice work - module complete!');
  };

  if (!roadmap) {
    return <section className="page"><div className="empty"><Route/><h3>Building roadmap</h3><p>Loading recommendations from the API.</p></div></section>;
  }

  return <section className="page roadmap-page">
    <div className="roadmap-hero"><div><span className="kicker">PERSONALIZED ROADMAP</span><h1>Your path to a<br/>{roadmap.targetRole}.</h1><p>{roadmap.recommendedBecause}</p></div><div className="roadmap-stat"><b>{roadmap.completion}%</b><span>completed</span><div><i style={{width:`${roadmap.completion}%`}}/></div></div></div>
    <div className="roadmap-layout"><div className="timeline">{roadmap.modules.map((m, idx) => <div className={`module ${m.done ? 'done' : ''}`} key={m.id}>
      <div className="timeline-dot">{m.done ? <Check/> : idx + 1}</div><div className="module-content"><span>{m.week}</span><h3>{m.title}</h3><p>{m.desc}</p><div><small><GraduationCap/> {m.lessons} lessons</small><small><Clock3/> {m.time}</small></div></div>
      <button onClick={() => toggle(m)}>{m.done ? 'Completed' : 'Start module'} <ChevronRight/></button>
    </div>)}</div>
    <aside className="roadmap-side"><Sparkles/><h3>Why this roadmap?</h3><p>{roadmap.recommendedBecause}</p><hr/><small>UPDATED FROM VERIFIED ROLES</small></aside></div>
  </section>;
}

function Admin({ notify }) {
  const [overview, setOverview] = useState(null);
  const [flags, setFlags] = useState([]);

  const load = () => Promise.all([api('/admin/overview'), api('/admin/flags')]).then(([overviewData, flagData]) => {
    setOverview(overviewData);
    setFlags(flagData);
  });

  useEffect(() => { load(); }, []);

  const action = async (id, label) => {
    await api(`/admin/flags/${id}`, { method: 'PATCH', body: JSON.stringify({ action: label }) });
    await load();
    notify(`Listing ${label === 'approve' ? 'approved' : 'rejected'}`);
  };

  const runScrapers = async () => {
    await api('/admin/scrape/run', { method: 'POST' });
    await load();
    notify('Scrapers finished and review queue updated');
  };

  const stats = overview?.stats || [];
  const sources = overview?.sources || [];
  const activity = overview?.activityBars || [];

  return <section className="admin-page">
    <div className="admin-title"><div><span className="kicker">ADMIN CONTROL CENTER</span><h1>Good morning, Akshath.</h1><p>Scraper health, fraud review, and verification data from the backend.</p></div><button onClick={runScrapers}><RefreshCw/> Run all scrapers</button></div>
    <div className="stats">
      <Stat icon={<BriefcaseBusiness/>} value={stats[0]?.value ?? '--'} label="Active listings" trend={stats[0]?.trend}/>
      <Stat icon={<ShieldCheck/>} value={stats[1]?.value ?? '--'} label="Verified today" trend={stats[1]?.trend}/>
      <Stat icon={<TriangleAlert/>} value={String(stats[2]?.value ?? 0).padStart(2,'0')} label="Needs review" alert/>
      <Stat icon={<Database/>} value={stats[3]?.value ?? '--'} label="Sources healthy" trend={stats[3]?.trend}/>
    </div>
    <div className="admin-grid">
      <div className="admin-panel">
        <div className="panel-head"><div><h2>Flagged listings</h2><p>Review risk signals before they reach students.</p></div><span className="count">{flags.length} pending</span></div>
        <div className="flag-list">{flags.map(f => <div className="flag" key={f.id}><div className={`risk ${f.risk.toLowerCase()}`}>{f.risk}</div><div className="flag-main"><h3>{f.role}</h3><p>{f.company}</p><small><TriangleAlert/> {f.signal}</small></div><div className="flag-actions"><button title="Preview"><Eye/></button><button className="reject" onClick={() => action(f.id, 'reject')}><X/></button><button className="approve" onClick={() => action(f.id, 'approve')}><Check/></button></div></div>)}{!flags.length && <div className="all-clear"><CircleCheck/><h3>Queue cleared</h3><p>All flagged listings have been reviewed.</p></div>}</div>
      </div>
      <div className="admin-panel sources">
        <div className="panel-head"><div><h2>Source health</h2><p>Live scraper status.</p></div><button onClick={runScrapers}>Refresh</button></div>
        {sources.map(s => <div className="source" key={s.id}><span className={`status ${s.status.toLowerCase()}`}/><div><b>{s.name}</b><small>{s.lastRun} · {s.listingsFound} found</small></div><span>{s.status}</span></div>)}
      </div>
    </div>
    <div className="admin-panel activity"><div className="panel-head"><div><h2>Recent scraping activity</h2><p>Results from the last 24 hours.</p></div></div><div className="activity-chart">{activity.map((h,i) => <i style={{height:`${h}%`}} key={i}/>)}</div><div className="chart-labels"><span>12 AM</span><span>6 AM</span><span>12 PM</span><span>Now</span></div></div>
  </section>;
}

function Stat({ icon, value, label, trend, alert }) {
  return <div className="stat"><div className={alert ? 'stat-icon alert' : 'stat-icon'}>{icon}</div><div><b>{value}</b><span>{label}</span></div>{trend && <small>{trend}</small>}</div>;
}

function Analytics() {
  const [analytics, setAnalytics] = useState(null);
  useEffect(() => { api('/analytics').then(setAnalytics); }, []);
  const skills = analytics?.skills || [];

  return <section className="admin-page"><div className="admin-title"><div><span className="kicker">REPORTING</span><h1>Market intelligence.</h1><p>What verified internship data tells us this month.</p></div></div>
    <div className="analytics-grid"><div className="admin-panel demand"><div className="panel-head"><div><h2>Most in-demand skills</h2><p>Share of active verified listings.</p></div><BarChart3/></div>{skills.map(s => <div className="skill-bar" key={s[0]}><span>{s[0]}</span><div><i style={{width:`${s[1]}%`}}/></div><b>{s[1]}%</b></div>)}</div>
    <div className="admin-panel insight"><TrendingUp/><span className="kicker">MONTHLY INSIGHT</span><h2>{analytics?.activeCompanies || 0} verified companies tracked.</h2><p>{analytics?.insight || 'Loading analytics from the API.'}</p></div></div>
  </section>;
}

function Footer({ navigate }) {
  return <footer><div><button className="brand" onClick={() => navigate('discover')}><span className="brand-mark"><Sparkles size={18}/></span>internly<span>.</span></button><p>Good internships. Clear growth.<br/>No guesswork.</p></div><div><b>Platform</b><button onClick={() => navigate('discover')}>Explore roles</button><button onClick={() => navigate('roadmap')}>Skill roadmap</button><button onClick={() => navigate('profile')}>Profile</button></div><div><b>For admins</b><button onClick={() => navigate('admin')}>Admin dashboard</button><button onClick={() => navigate('analytics')}>Analytics</button></div><div className="footer-note"><ShieldCheck/><span>Every role is verified before it reaches you.</span></div><small>© 2026 Internly · Built at St Josephs College Devagiri</small></footer>;
}

function go(path) {
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

function Root() {
  const [path, setPath] = useState(window.location.pathname);
  const [session, setSession] = useState({ loading: true, user: null });
  useEffect(() => {
    const pop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', pop);
    api('/auth/refresh', { method: 'POST' }).then(data => {
      accessToken = data.accessToken;
      setSession({ loading: false, user: data.user });
    }).catch(() => setSession({ loading: false, user: null }));
    return () => window.removeEventListener('popstate', pop);
  }, []);

  const onAuthenticated = data => {
    accessToken = data.accessToken;
    setSession({ loading: false, user: data.user });
    go(data.user.role === 'student' ? '/dashboard' : '/admin/dashboard');
  };
  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    accessToken = null; setSession({ loading: false, user: null }); go('/login');
  };

  if (session.loading) return <FullState title="Restoring your session" text="Checking your secure sign-in cookie." />;
  if (path === '/login') return session.user ? <RedirectForRole user={session.user}/> : <LoginPage onAuthenticated={onAuthenticated}/>;
  if (path === '/register') return session.user ? <RedirectForRole user={session.user}/> : <RegisterPage/>;
  if (path === '/admin/login') return session.user ? <RedirectForRole user={session.user}/> : <LoginPage admin onAuthenticated={onAuthenticated}/>;
  if (path === '/401') return <StatusPage code="401" title="Sign in required" text="Please sign in to continue." action={() => go('/login')}/>;
  if (path === '/403') return <StatusPage code="403" title="Access denied" text="Your account does not have permission to open this page." action={() => go('/')}/>;
  if (path === '/dashboard') return <StudentProtectedRoute session={session}><StudentDashboard logout={logout}/></StudentProtectedRoute>;
  if (path.startsWith('/admin')) return <AdminProtectedRoute session={session}><AdminDashboard logout={logout}/></AdminProtectedRoute>;
  return <PublicLanding session={session}/>;
}

function RedirectForRole({ user }) {
  useEffect(() => go(user.role === 'student' ? '/dashboard' : '/admin/dashboard'), [user]);
  return <FullState title="Opening your dashboard" text="Your session is ready." />;
}

function StudentProtectedRoute({ session, children }) {
  useEffect(() => {
    if (!session.user) go('/login');
    else if (session.user.role !== 'student') go('/403');
  }, [session]);
  if (!session.user || session.user.role !== 'student') return null;
  return children;
}

function AdminProtectedRoute({ session, children }) {
  useEffect(() => {
    if (!session.user) go('/admin/login');
    else if (!['admin', 'super_admin'].includes(session.user.role)) go('/403');
  }, [session]);
  if (!session.user || !['admin', 'super_admin'].includes(session.user.role)) return null;
  return children;
}

function PublicOnlyRoute({ session, children }) {
  return session.user ? <RedirectForRole user={session.user}/> : children;
}

function PublicLanding({ session }) {
  return <div className="auth-shell landing-shell"><header className="topbar"><button className="brand" onClick={() => go('/')}><span className="brand-mark"><Sparkles size={18}/></span>internly<span>.</span></button><div className="landing-actions">{session.user ? <button className="primary compact" onClick={() => go(session.user.role === 'student' ? '/dashboard' : '/admin/dashboard')}>Dashboard <ArrowRight/></button> : <><button className="text-action" onClick={() => go('/login')}>Sign in</button><button className="primary compact" onClick={() => go('/register')}>Create account <ArrowRight/></button></>}</div></header><section className="hero"><div className="eyebrow"><ShieldCheck size={16}/> Risk-scored opportunities, reviewed with care</div><h1>Good internships.<br/><em>Clear growth.</em></h1><p>Build your verified skill profile, compare it with active opportunities, and follow a practical learning roadmap.</p><div className="hero-cta"><button className="primary" onClick={() => go('/register')}>Get started <ArrowRight/></button><button className="secondary hero-secondary" onClick={() => go('/login')}>I already have an account</button></div><div className="trust-row"><span><b>Human review</b> for uncertain listings</span><span><b>Private profiles</b> scoped to your account</span><span><b>Transparent</b> match formulas</span></div></section></div>;
}

function LoginPage({ admin = false, onAuthenticated }) {
  const [form, setForm] = useState({ email: '', password: '', remember: false });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const submit = async event => {
    event.preventDefault(); setError(''); setBusy(true);
    try { onAuthenticated(await api(admin ? '/admin/login' : '/auth/login', { method: 'POST', body: JSON.stringify(form) })); }
    catch (reason) { setError(reason.message); setBusy(false); }
  };
  return <AuthLayout admin={admin} title={admin ? 'Admin access' : 'Welcome back.'} subtitle={admin ? 'Restricted access for authorized Internly administrators.' : 'Sign in to see your matches and roadmap.'}>
    <form className="auth-form" onSubmit={submit} noValidate>
      {error && <div className="form-error" role="alert"><TriangleAlert/>{error}</div>}
      <label><span>Email address</span><input type="email" autoComplete="email" required value={form.email} onChange={e => setForm({...form,email:e.target.value})}/></label>
      <label><span>Password</span><div className="password-field"><input type={show ? 'text' : 'password'} autoComplete="current-password" required value={form.password} onChange={e => setForm({...form,password:e.target.value})}/><button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}><Eye/></button></div></label>
      {!admin && <div className="form-row"><label className="check-label"><input type="checkbox" checked={form.remember} onChange={e => setForm({...form,remember:e.target.checked})}/> Remember me</label><button type="button" className="text-action" onClick={() => notifyUnavailable(setError)}>Forgot password?</button></div>}
      {admin && <label><span>Two-factor code <small>optional structure</small></span><input inputMode="numeric" maxLength="8" onChange={e => setForm({...form,twoFactorCode:e.target.value})}/></label>}
      <button className="primary auth-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} <ArrowRight/></button>
      {!admin && <p className="auth-switch">New to Internly? <button type="button" onClick={() => go('/register')}>Create your account</button></p>}
    </form>
  </AuthLayout>;
}

const notifyUnavailable = setter => setter('Password reset requests are accepted by the API; connect an email provider to deliver reset links.');

function RegisterPage() {
  const currentYear = new Date().getFullYear();
  const [form, setForm] = useState({ fullName:'',email:'',password:'',confirmPassword:'',institution:'',course:'',graduationYear:currentYear+1,phone:'',acceptTerms:false });
  const [error,setError] = useState(''); const [busy,setBusy] = useState(false); const [show,setShow] = useState(false);
  const change = event => setForm({...form,[event.target.name]:event.target.type === 'checkbox' ? event.target.checked : event.target.value});
  const submit = async event => {
    event.preventDefault(); setError('');
    if (form.password !== form.confirmPassword) return setError('Passwords do not match.');
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(form.password)) return setError('Use 8+ characters with uppercase, lowercase, number, and special character.');
    setBusy(true);
    try { await api('/auth/register',{method:'POST',body:JSON.stringify({...form,acceptTerms:String(form.acceptTerms)})}); go('/login'); }
    catch(reason){ setError(reason.message); setBusy(false); }
  };
  return <AuthLayout title="Start with your strengths." subtitle="Create your private student profile in a minute."><form className="auth-form register-form" onSubmit={submit}>
    {error && <div className="form-error" role="alert"><TriangleAlert/>{error}</div>}
    <div className="field-grid"><label><span>Full name</span><input name="fullName" required minLength="2" value={form.fullName} onChange={change}/></label><label><span>Email address</span><input name="email" type="email" required value={form.email} onChange={change}/></label></div>
    <div className="field-grid"><label><span>Password</span><div className="password-field"><input name="password" type={show?'text':'password'} required value={form.password} onChange={change}/><button type="button" onClick={()=>setShow(!show)} aria-label="Toggle password visibility"><Eye/></button></div></label><label><span>Confirm password</span><input name="confirmPassword" type={show?'text':'password'} required value={form.confirmPassword} onChange={change}/></label></div>
    <div className="password-hint">8+ characters · uppercase · lowercase · number · special character</div>
    <div className="field-grid"><label><span>College or institution</span><input name="institution" required value={form.institution} onChange={change}/></label><label><span>Course</span><input name="course" required value={form.course} onChange={change}/></label></div>
    <div className="field-grid"><label><span>Graduation year</span><input name="graduationYear" type="number" min={currentYear-10} max={currentYear+12} required value={form.graduationYear} onChange={change}/></label><label><span>Phone <small>optional</small></span><input name="phone" type="tel" value={form.phone} onChange={change}/></label></div>
    <label className="check-label terms"><input name="acceptTerms" type="checkbox" required checked={form.acceptTerms} onChange={change}/> I accept the terms and privacy policy.</label>
    <button className="primary auth-submit" disabled={busy}>{busy?'Creating account…':'Create student account'} <ArrowRight/></button><p className="auth-switch">Already registered? <button type="button" onClick={()=>go('/login')}>Sign in</button></p>
  </form></AuthLayout>;
}

function AuthLayout({ title, subtitle, children, admin }) {
  return <div className="auth-shell"><button className="brand auth-brand" onClick={()=>go('/')}><span className="brand-mark"><Sparkles size={18}/></span>internly<span>.</span></button><main className="auth-main"><section className="auth-card"><div className="auth-kicker">{admin?<><ShieldCheck/> ADMIN PORTAL</>:<><Sparkles/> STUDENT ACCESS</>}</div><h1>{title}</h1><p>{subtitle}</p>{children}</section><aside className="auth-aside"><ShieldCheck/><h2>{admin?'Protected operations.':'Your progress, protected.'}</h2><p>{admin?'Admin actions are role-checked, rate-limited, and recorded in an audit trail.':'Refresh tokens stay in secure HTTP-only cookies. Your profile and saved opportunities are scoped to your account.'}</p><div><span><Check/> Secure password hashing</span><span><Check/> Account-level data isolation</span><span><Check/> Transparent verification signals</span></div></aside></main></div>;
}

function StudentDashboard({ logout }) {
  const [data,setData]=useState(null); const [error,setError]=useState(''); const [uploading,setUploading]=useState(false);
  useEffect(()=>{api('/student/dashboard').then(setData).catch(reason=>setError(reason.message));},[]);
  const upload = async event => {
    const file = event.target.files?.[0]; if (!file) return;
    setUploading(true); setError('');
    const body = new FormData(); body.append('resume', file);
    try { await api('/student/resume', { method:'POST', body }); setData(await api('/student/dashboard')); }
    catch(reason){ setError(reason.message); }
    finally { setUploading(false); }
  };
  if(error)return <DashboardShell title="Student dashboard" logout={logout}><FullState title="Couldn’t load your dashboard" text={error}/></DashboardShell>;
  if(!data)return <DashboardShell title="Student dashboard" logout={logout}><FullState title="Preparing your dashboard" text="Loading your profile, matches, and roadmap."/></DashboardShell>;
  const profile=data.profile||{}, skills=profile.skills||[];
  return <DashboardShell title={`Welcome, ${data.user.fullName.split(' ')[0]}.`} logout={logout}><div className="dashboard-head"><div><span className="kicker">YOUR INTERNSHIP HQ</span><h1>Build the profile that gets you hired.</h1><p>Your recommendations use confirmed skills and active, reviewed listings.</p></div><div className="completion-card"><b>{profile.profileCompletion||0}%</b><span>profile complete</span><div><i style={{width:`${profile.profileCompletion||0}%`}}/></div></div></div><div className="dashboard-grid"><section className="panel dashboard-profile"><div className="panel-head"><div><h2>Profile summary</h2><p>{data.user.course} · {data.user.institution}</p></div></div><h3>{profile.headline||'Add a headline that shows your direction.'}</h3><div className="skill-row">{skills.length?skills.map(skill=><span key={skill.normalizedName||skill.name}>{skill.name}</span>):<p className="muted-copy">No confirmed skills yet.</p>}</div><label className="resume-quick"><input type="file" accept=".pdf,.docx" onChange={upload}/><Upload/> {uploading?'Analyzing resume…':'Upload PDF or DOCX resume'}</label></section><MetricPanel icon={<Sparkles/>} title="Recommended internships" items={data.recommendedInternships} empty="Calculate a match on an internship to see recommendations."/><MetricPanel icon={<Bookmark/>} title="Saved internships" items={data.savedInternships} empty="You haven’t saved an internship yet."/><MetricPanel icon={<Route/>} title="Learning roadmaps" items={data.roadmaps} empty="Generate a roadmap after calculating a skill match."/></div></DashboardShell>;
}

function MetricPanel({icon,title,items=[],empty}) { return <section className="panel metric-panel"><div className="panel-head"><div><h2>{title}</h2></div>{icon}</div>{items.length?items.map((item,index)=><div className="dashboard-item" key={item._id||index}><b>{item.internshipId?.title||item.targetRole||'Internship'}</b><span>{item.matchScore!==undefined?`${item.matchScore}% match`:item.internshipId?.companyName||`${item.progressPercentage||0}% complete`}</span></div>):<p className="muted-copy">{empty}</p>}</section>; }

function AdminDashboard({ logout }) {
  const [data,setData]=useState(null); const [error,setError]=useState('');
  useEffect(()=>{api('/admin/dashboard').then(setData).catch(reason=>setError(reason.message));},[]);
  return <DashboardShell title="Admin control center" admin logout={logout}>{error?<FullState title="Couldn’t load admin metrics" text={error}/>:!data?<FullState title="Loading system metrics" text="Checking users, listings, and scraper jobs."/>:<><div className="dashboard-head"><div><span className="kicker">ADMIN DASHBOARD</span><h1>Platform health at a glance.</h1><p>All moderation actions are protected and audited.</p></div></div><div className="admin-metric-grid">{Object.entries(data.metrics).map(([key,value])=><div className="stat" key={key}><div><b>{value}{key==='scrapingSuccessRate'?'%':''}</b><span>{key.replace(/([A-Z])/g,' $1')}</span></div></div>)}</div><div className="dashboard-grid"><MetricPanel icon={<TrendingUp/>} title="Most requested skills" items={data.mostRequestedSkills?.map(item=>({_id:item._id,targetRole:item._id,progressPercentage:item.count}))} empty="No verified listings yet."/><MetricPanel icon={<TriangleAlert/>} title="Common skill gaps" items={data.commonSkillGaps?.map(item=>({_id:item._id,targetRole:item._id,progressPercentage:item.count}))} empty="No match calculations yet."/></div></>}</DashboardShell>;
}

function DashboardShell({title,logout,admin,children}) { return <div className={admin?'app admin-mode':'app'}><header className="topbar"><button className="brand" onClick={()=>go('/')}><span className="brand-mark"><Sparkles size={18}/></span>internly<span>.</span></button><nav className="nav dashboard-nav"><span>{title}</span></nav><div className="header-actions"><button className="text-action" onClick={logout}>Sign out</button></div></header><main className="page dashboard-page">{children}</main></div>; }
function FullState({title,text}) { return <div className="full-state"><RefreshCw/><h2>{title}</h2><p>{text}</p></div>; }
function StatusPage({code,title,text,action}) { return <div className="status-page"><b>{code}</b><h1>{title}</h1><p>{text}</p><button className="primary" onClick={action}>Go back <ArrowRight/></button></div>; }

createRoot(document.getElementById('root')).render(<Root />);
