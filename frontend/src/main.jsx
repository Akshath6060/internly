import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Search, MapPin, SlidersHorizontal, ShieldCheck, Sparkles, ArrowRight,
  Bookmark, Clock3, Wallet, Building2, Check, ChevronRight, X, Upload,
  Plus, Route, TrendingUp,
  CircleCheck, TriangleAlert, RefreshCw, Eye, ExternalLink,
  GraduationCap, Menu
} from 'lucide-react';
import './styles.css';

const API_BASE = import.meta.env.VITE_API_URL || '/api';
let accessToken = null;
let refreshPromise = null;
let navigationGuard = null;
const workModes = ['All modes', 'remote', 'hybrid', 'onsite'];

async function api(path, options = {}, allowRefresh = true) {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(options.headers || {})
    },
    ...options
  });

  if (response.status === 401 && allowRefresh && !path.endsWith('/login') && !path.endsWith('/refresh')) {
    const refreshPath = window.location.pathname.startsWith('/admin') ? '/admin/refresh' : '/auth/refresh';
    refreshPromise ||= api(refreshPath, { method: 'POST' }, false)
      .then(data => { accessToken = data.accessToken; return data; })
      .finally(() => { refreshPromise = null; });
    await refreshPromise;
    return api(path, options, false);
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({ message: 'Request failed' }));
    const error = new Error(body.error?.message || body.message || 'Request failed');
    error.status = response.status;
    error.data = body.data ?? body.error?.details;
    throw error;
  }

  const payload = await response.json();
  return payload.data ?? payload;
}

function initialsFor(name) {
  return (name || '').trim().split(/\s+/).map(word => word[0]).join('').slice(0, 2).toUpperCase() || '??';
}

const cardColors = ['#5964dc', '#191919', '#ef5b3f', '#ff6c37', '#e44332', '#efb333', '#1d775d'];
function colorFor(name) {
  const hash = [...(name || '')].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return cardColors[hash % cardColors.length];
}

function formatStipend(stipend, currency) {
  if (!stipend || (!stipend.minimum && !stipend.maximum)) return 'Unpaid / unspecified';
  const format = value => `${currency || 'INR'} ${Math.round(value / 1000)}k`;
  if (stipend.minimum && stipend.maximum && stipend.minimum !== stipend.maximum) return `${format(stipend.minimum)} – ${format(stipend.maximum)} / month`;
  return `${format(stipend.maximum || stipend.minimum)} / month`;
}

function formatDeadline(date) {
  return date ? new Date(date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Rolling basis';
}

function extractionMatchLabel(confidenceScore) {
  if (confidenceScore >= 0.9) return 'Exact text match';
  if (confidenceScore >= 0.8) return 'Alias match';
  return 'Detected match';
}

function profileCriteriaFrom(profile = {}) {
  const fields = [
    ['headline', 'Career headline'], ['bio', 'About you'], ['location', 'Location'],
    ['skills', 'At least one confirmed skill'], ['education', 'Education'],
    ['projects', 'At least one project'], ['resumeId', 'Resume']
  ];
  return fields.map(([key, label]) => ({
    key,
    label,
    complete: Array.isArray(profile[key]) ? profile[key].length > 0 : Boolean(profile[key])
  }));
}

function useDebouncedValue(value, delay = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function activateCard(event, action) {
  if (event.target !== event.currentTarget) return;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    action();
  }
}

function Toast({ message, onDismiss }) {
  useEffect(() => {
    if (!message) return undefined;
    const timer = window.setTimeout(onDismiss, 3200);
    return () => window.clearTimeout(timer);
  }, [message, onDismiss]);
  if (!message) return null;
  return <div className="toast" role="status"><CircleCheck size={17}/><span>{message}</span><button onClick={onDismiss} aria-label="Dismiss notification"><X size={15}/></button></div>;
}

function ListingSkeletons() {
  return <>{[0, 1, 2, 3].map(item => <div className="intern-card skeleton-card" key={item} aria-hidden="true">
    <div className="skeleton skeleton-logo"/><div className="skeleton skeleton-title"/><div className="skeleton skeleton-copy"/><div className="skeleton skeleton-copy short"/><div className="skeleton skeleton-tags"/>
  </div>)}</>;
}

function NavButton({ children, active, onClick }) {
  return <button className={active ? 'nav-link active' : 'nav-link'} onClick={onClick}>{children}</button>;
}

function DiscoverPage() {
  const initialParams = new URLSearchParams(window.location.search);
  const [query, setQuery] = useState(initialParams.get('query') || '');
  const [location, setLocation] = useState(initialParams.get('location') || '');
  const [workMode, setWorkMode] = useState(initialParams.get('workMode') || 'All modes');
  const [minimumStipend, setMinimumStipend] = useState(initialParams.get('minimumStipend') || '');
  const [skill, setSkill] = useState(initialParams.get('skill') || '');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(Number(initialParams.get('page')) || 1);
  const [result, setResult] = useState({ items: [], pagination: { pages: 1, total: 0 } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savedIds, setSavedIds] = useState(new Set());
  const [toast, setToast] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const debouncedQuery = useDebouncedValue(query);
  const debouncedLocation = useDebouncedValue(location);
  const debouncedSkill = useDebouncedValue(skill);

  useEffect(() => {
    api('/student/saved-internships')
      .then(res => setSavedIds(new Set(res.items.map(item => item.internshipId?._id).filter(Boolean))))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true); setError('');
    const params = new URLSearchParams({ page, limit: 12 });
    if (debouncedQuery.trim()) params.set('query', debouncedQuery.trim());
    if (debouncedLocation.trim()) params.set('location', debouncedLocation.trim());
    if (workMode !== 'All modes') params.set('workMode', workMode);
    if (minimumStipend) params.set('minimumStipend', minimumStipend);
    if (debouncedSkill.trim()) params.set('skill', debouncedSkill.trim().toLowerCase());
    window.history.replaceState({}, '', `${window.location.pathname}?${params}`);
    let current = true;
    api(`/internships?${params}`)
      .then(data => { if (current) setResult(data); })
      .catch(reason => { if (current) setError(reason.message); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [debouncedQuery, debouncedLocation, workMode, minimumStipend, debouncedSkill, page, retryKey]);

  const activeFilterCount = [location.trim(), workMode !== 'All modes', minimumStipend, skill.trim()].filter(Boolean).length;
  const clearFilters = () => { setLocation(''); setWorkMode('All modes'); setMinimumStipend(''); setSkill(''); setPage(1); };

  const toggleSave = async (id, event) => {
    event.stopPropagation();
    const isSaved = savedIds.has(id);
    setSavedIds(current => { const next = new Set(current); isSaved ? next.delete(id) : next.add(id); return next; });
    try {
      await api(`/student/saved-internships/${id}`, { method: isSaved ? 'DELETE' : 'POST' });
      setToast(isSaved ? 'Removed from saved internships' : 'Saved to your shortlist');
    } catch {
      setSavedIds(current => { const next = new Set(current); isSaved ? next.add(id) : next.delete(id); return next; });
      setToast('That change could not be saved. Please try again.');
    }
  };

  const items = result.items || [];
  const pagination = result.pagination || { pages: 1, total: 0 };

  return <section className="page">
    <span className="kicker">CURATED FOR YOU</span><h1>Find the internship that fits you.</h1>
    <p className="page-sub">Verified opportunities, matched against your confirmed skills.</p>
    <div className="search-panel">
      <label><Search/><input value={query} onChange={e => { setPage(1); setQuery(e.target.value); }} placeholder="Role, company, or skill"/></label>
      <div className="divider"/>
      <label><MapPin/><input value={location} onChange={e => { setPage(1); setLocation(e.target.value); }} placeholder="Location or Remote"/></label>
      <button className="filter-btn" onClick={() => setFiltersOpen(open => !open)} aria-expanded={filtersOpen}><SlidersHorizontal size={17}/> Filters {activeFilterCount > 0 && <span>{activeFilterCount}</span>}</button>
    </div>
    {filtersOpen && <div className="advanced-filters">
      <label><span>Work mode</span><select value={workMode} onChange={e => { setPage(1); setWorkMode(e.target.value); }}>{workModes.map(item => <option key={item}>{item}</option>)}</select></label>
      <label><span>Minimum stipend</span><input type="number" min="0" value={minimumStipend} onChange={e => { setPage(1); setMinimumStipend(e.target.value); }} placeholder="e.g. 15000"/></label>
      <label><span>Required skill</span><input value={skill} onChange={e => { setPage(1); setSkill(e.target.value); }} placeholder="e.g. react"/></label>
      <button onClick={clearFilters} disabled={!activeFilterCount}>Clear all</button>
    </div>}
    {activeFilterCount > 0 && <div className="active-filters" aria-label="Active filters">
      {location.trim() && <button onClick={() => { setLocation(''); setPage(1); }}>Location: {location}<X size={12}/></button>}
      {workMode !== 'All modes' && <button onClick={() => { setWorkMode('All modes'); setPage(1); }}>{workMode}<X size={12}/></button>}
      {minimumStipend && <button onClick={() => { setMinimumStipend(''); setPage(1); }}>From INR {Number(minimumStipend).toLocaleString('en-IN')}<X size={12}/></button>}
      {skill.trim() && <button onClick={() => { setSkill(''); setPage(1); }}>Skill: {skill}<X size={12}/></button>}
    </div>}
    <div className="results-summary" aria-live="polite">
      <span><ShieldCheck size={15}/>{loading && items.length ? 'Updating results…' : loading ? 'Checking verified opportunities…' : `${pagination.total} verified ${pagination.total === 1 ? 'opportunity' : 'opportunities'}`}</span>
      {activeFilterCount > 0 && <button onClick={clearFilters}>Clear filters <X size={13}/></button>}
    </div>
    {error && <div className="empty"><TriangleAlert size={28}/><h3>Couldn’t load listings</h3><p>{error}</p><button className="secondary empty-action" onClick={() => setRetryKey(value => value + 1)}><RefreshCw size={15}/> Try again</button></div>}
    {!error && <div className={loading && items.length ? 'wide-cards results-updating' : 'wide-cards'} aria-busy={loading}>
      {loading && !items.length && <ListingSkeletons/>}
      {items.map(item => <InternshipCard key={item._id} item={item} saved={savedIds.has(item._id)} onToggleSave={event => toggleSave(item._id, event)}/>)}
      {!loading && !items.length && <div className="empty"><Search size={28}/><h3>No matching roles</h3><p>Try a broader search or fewer filters.</p></div>}
    </div>}
    {pagination.pages > 1 && <div className="results-summary">
      <button className="filter-btn" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button>
      <span>Page {pagination.page || page} of {pagination.pages}</span>
      <button className="filter-btn" disabled={page >= pagination.pages} onClick={() => setPage(p => p + 1)}>Next</button>
    </div>}
    <Toast message={toast} onDismiss={() => setToast('')}/>
  </section>;
}

function InternshipCard({ item, saved, onToggleSave }) {
  const open = () => go(`/internships/${item._id}`);
  return <article className="intern-card" onClick={open}>
    <div className="card-top">
      <div className="company-logo" style={{ background: colorFor(item.companyName) }}>{initialsFor(item.companyName)}</div>
      <div className="card-title"><h3>{item.title}</h3><p>{item.companyName} <ShieldCheck size={15}/></p></div>
      <button className={saved ? 'save saved' : 'save'} onClick={onToggleSave} aria-label={saved ? 'Remove from saved internships' : 'Save internship'} aria-pressed={saved}><Bookmark size={19}/></button>
    </div>
    <div className="meta"><span><MapPin/>{item.location || 'Location not specified'} · {item.workMode}</span><span><Clock3/>{item.duration || 'Duration not specified'}</span><span><Wallet/>{formatStipend(item.stipend, item.currency)}</span></div>
    <div className="skill-row">{item.requiredSkills.slice(0, 6).map(s => <span key={s}>{s}</span>)}</div>
    <div className="card-bottom"><span className="posted">Apply by {formatDeadline(item.applicationDeadline)}</span><button className="open" onClick={event => { event.stopPropagation(); open(); }} aria-label={`View ${item.title}`}><ChevronRight/></button></div>
  </article>;
}

function InternshipDetailPage({ id }) {
  const [internship, setInternship] = useState(null);
  const [match, setMatch] = useState(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    api(`/internships/${id}`).then(res => setInternship(res.internship)).catch(reason => setError(reason.message));
    api(`/internships/${id}/match`).then(res => setMatch(res.match)).catch(() => setMatch(null));
    api('/student/saved-internships').then(res => setSaved(res.items.some(item => item.internshipId?._id === id))).catch(() => {});
  }, [id]);

  const calculateMatch = async () => {
    setBusy('match'); setNotice('');
    try {
      const result = await api(`/internships/${id}/match`, { method: 'POST' });
      setMatch(result.match);
      setNotice(result.roadmapRefreshed ? 'Gap report and existing roadmap updated.' : 'Gap report updated.');
    }
    catch (reason) { setNotice(reason.message); }
    finally { setBusy(''); }
  };

  const toggleSave = async () => {
    setBusy('save');
    try { await api(`/student/saved-internships/${id}`, { method: saved ? 'DELETE' : 'POST' }); setSaved(!saved); }
    catch (reason) { setNotice(reason.message); }
    finally { setBusy(''); }
  };

  const buildRoadmap = async () => {
    setBusy('roadmap');
    try { await api(`/internships/${id}/roadmap`, { method: 'POST' }); go(`/roadmap/${id}`); }
    catch (reason) { setNotice(reason.message); }
    finally { setBusy(''); }
  };

  if (error) return <section className="page"><FullState title="Couldn’t load this internship" text={error}/></section>;
  if (!internship) return <section className="page"><FullState title="Loading internship" text="Fetching verified details from the API."/></section>;

  const i = internship;
  return <section className="page">
    <button className="filter-btn" onClick={() => go('/discover')}>← Back to discover</button>
    <div className="detail-head" style={{ marginTop: 20 }}>
      <div className="company-logo big" style={{ background: colorFor(i.companyName) }}>{initialsFor(i.companyName)}</div>
      <div><div className="verified"><ShieldCheck size={15}/> VERIFIED OPPORTUNITY</div><h2>{i.title}</h2><p>{i.companyName} · {i.location || 'Remote'}</p></div>
    </div>
    <div className="detail-meta"><span><Clock3/>{i.duration || 'Duration not specified'}</span><span><Wallet/>{formatStipend(i.stipend, i.currency)}</span><span><Building2/>{i.workMode}</span></div>
    <div className="detail-body">
      <h3>About the role</h3><p>{i.description}</p>
      <h3>Required skills</h3><div className="skill-row">{i.requiredSkills.map(s => <span key={s}>{s}</span>)}</div>
      {i.preferredSkills?.length > 0 && <><h3>Preferred skills</h3><div className="skill-row">{i.preferredSkills.map(s => <span key={s}>{s}</span>)}</div></>}
      {i.verificationSignals?.length > 0 && <><h3>Verification checks</h3><div className="verify-list">{i.verificationSignals.map(sig => <span key={sig.code}><ShieldCheck size={14}/>{sig.label}</span>)}</div></>}
      <div className="analysis">
        {match ? <>
          <div className="score-big">{match.matchScore}<small>%</small></div>
          <div><span className="kicker">YOUR MATCH</span><h3>{match.matchScore > 80 ? 'You are a strong fit' : 'You are getting close'}</h3>
            <p>{match.missingSkills.length ? `Build ${match.missingSkills.join(', ')} to become a stronger candidate.` : 'You already have the core skills this role asks for.'}</p>
          </div>
        </> : <div><span className="kicker">YOUR MATCH</span><h3>Calculate your fit</h3><p>Run the match to compare your confirmed skills against this role.</p></div>}
      </div>
      <button className="primary" disabled={busy === 'match'} onClick={calculateMatch} style={{ marginTop: 16 }}>{busy === 'match' ? 'Calculating…' : match ? 'Recalculate gap report' : 'Calculate match'} <Sparkles size={16}/></button>
      <div className="deadline"><Clock3/> Applications close <b>{formatDeadline(i.applicationDeadline)}</b></div>
    </div>
    {notice && <div className="upload-feedback" role="status">{notice}</div>}
    <div className="detail-actions" style={{ position: 'static', bottom: 'auto' }}>
      <button className="secondary" disabled={busy === 'save'} onClick={toggleSave}><Bookmark/> {saved ? 'Saved' : 'Save role'}</button>
      <a className="primary apply-link" href={i.applicationUrl} target="_blank" rel="noreferrer">Apply on company site <ExternalLink/></a>
    </div>
    {match && (match.missingSkills.length > 0 || match.underdevelopedSkills?.length > 0) && <button className="roadmap-link" disabled={busy === 'roadmap'} onClick={buildRoadmap}>{busy === 'roadmap' ? 'Building roadmap…' : 'View your skill roadmap'} <ArrowRight/></button>}
  </section>;
}

function SavedPage() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const load = () => api('/student/saved-internships').then(res => setItems(res.items)).catch(reason => setError(reason.message));
  useEffect(() => { load(); }, []);

  const unsave = async internshipId => {
    const previous = items;
    setItems(current => current.filter(entry => entry.internshipId?._id !== internshipId));
    try {
      await api(`/student/saved-internships/${internshipId}`, { method: 'DELETE' });
      setToast('Removed from saved internships');
    } catch (reason) {
      setItems(previous);
      setToast(reason.message || 'Could not remove that internship.');
    }
  };

  if (error) return <section className="page"><FullState title="Couldn’t load saved internships" text={error}/></section>;
  if (!items) return <section className="page"><FullState title="Loading saved internships" text="Fetching your shortlist."/></section>;

  const validItems = items.filter(entry => entry.internshipId);
  return <section className="page">
    <span className="kicker">YOUR SHORTLIST</span><h1>Saved internships</h1><p className="page-sub">The roles you want to come back to.</p>
    <div className="wide-cards">
      {validItems.map(entry => {
        const item = entry.internshipId;
        const open = () => go(`/internships/${item._id}`);
        return <article className="intern-card" key={entry._id} onClick={open}>
          <div className="card-top">
            <div className="company-logo" style={{ background: colorFor(item.companyName) }}>{initialsFor(item.companyName)}</div>
            <div className="card-title"><h3>{item.title}</h3><p>{item.companyName} <ShieldCheck size={15}/></p></div>
            <button className="save saved" onClick={event => { event.stopPropagation(); unsave(item._id); }} aria-label="Remove from saved"><Bookmark size={19}/></button>
          </div>
          <div className="meta"><span><MapPin/>{item.location || 'Location not specified'} · {item.workMode}</span><span><Clock3/>{item.duration || 'Duration not specified'}</span><span><Wallet/>{formatStipend(item.stipend, item.currency)}</span></div>
          <div className="card-bottom"><span className="posted">Open role details</span><button className="open" onClick={event => { event.stopPropagation(); open(); }} aria-label={`View ${item.title}`}><ChevronRight/></button></div>
        </article>;
      })}
      {!validItems.length && <div className="empty"><Bookmark/><h3>No saved internships yet.</h3><p>Explore verified roles and tap the bookmark icon.</p><button className="primary empty-action" onClick={() => go('/discover')}>Explore internships <ArrowRight size={15}/></button></div>}
    </div>
    <Toast message={toast} onDismiss={() => setToast('')}/>
  </section>;
}

function RoadmapViewPage({ internshipId }) {
  const [roadmap, setRoadmap] = useState(null);
  const [error, setError] = useState('');
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    setError('');
    api(`/internships/${internshipId}/roadmap`, { method: 'POST' }).then(res => setRoadmap(res.roadmap)).catch(reason => setError(reason.message));
  }, [internshipId,retryKey]);

  if (error) return <section className="page"><div className="empty"><TriangleAlert/><h3>Couldn’t build this roadmap</h3><p>{error}</p><div className="state-actions"><button className="secondary" onClick={()=>go('/skills')}>Back to skill tools</button><button className="primary" onClick={()=>setRetryKey(value=>value+1)}><RefreshCw size={15}/> Try again</button></div></div></section>;
  if (!roadmap) return <section className="page"><div className="empty"><Route/><h3>Building roadmap</h3><p>Loading recommendations from the API.</p></div></section>;

  return <section className="page roadmap-page">
    <button className="filter-btn roadmap-back" onClick={()=>go('/skills')}>← Back to skill tools</button>
    <div className="roadmap-hero">
      <div><span className="kicker">PERSONALIZED ROADMAP</span><h1>Your path to<br/>{roadmap.targetRole}.</h1><p>Steps are generated from your current skill gaps.</p></div>
      <div className="roadmap-stat"><b>{roadmap.progressPercentage}%</b><span>completed</span><div><i style={{ width: `${roadmap.progressPercentage}%` }}/></div></div>
    </div>
    <div className="roadmap-layout">
      <div className="timeline">
        {roadmap.steps.map(step => <div className={`module ${step.completionStatus === 'completed' ? 'done' : ''}`} key={step._id || step.order}>
          <div className="timeline-dot">{step.completionStatus === 'completed' ? <Check/> : step.order}</div>
          <div className="module-content">
            <span>STEP {step.order}</span><h3>{step.topic}</h3><p>{step.description}</p>
            <div><small><GraduationCap/> {step.learningResources?.length || 0} resources</small><small><Clock3/> {step.estimatedHours}h</small></div>
            {step.prerequisites?.length > 0 && <p><b>Prerequisites:</b> {step.prerequisites.join(', ')}</p>}
            {step.miniProject && <p><b>Portfolio project:</b> {step.miniProject}</p>}
            {step.learningResources?.length > 0 && <div className="resource-links">{step.learningResources.map(resource => <a key={resource.url} href={resource.url} target="_blank" rel="noreferrer">{resource.title} · {resource.provider}<ExternalLink size={13}/></a>)}</div>}
          </div>
        </div>)}
        {!roadmap.steps.length && <div className="empty"><CircleCheck/><h3>No skill gaps found</h3><p>You already match every required skill for this role.</p></div>}
      </div>
      <aside className="roadmap-side"><Sparkles/><h3>Why this roadmap?</h3><p>Steps are ordered by prerequisite depth from your missing skills: {roadmap.missingSkills.join(', ') || 'none'}.</p><hr/><small>ESTIMATED {(roadmap.estimatedDuration || '').toUpperCase()}</small></aside>
    </div>
  </section>;
}

function go(path) {
  if (navigationGuard && !navigationGuard(path)) return false;
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
  return true;
}

function Root() {
  const [path, setPath] = useState(window.location.pathname);
  const [session, setSession] = useState({ loading: true, user: null });
  useEffect(() => {
    const routeTitles = {
      '/': 'Internly — Find your next internship',
      '/login': 'Student sign in | Internly',
      '/register': 'Create your account | Internly',
      '/admin/login': 'Admin sign in | Internly'
    };
    document.title = routeTitles[path] || 'Internly';
  }, [path]);
  useEffect(() => {
    const pop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', pop);
    const refreshPath = window.location.pathname.startsWith('/admin') ? '/admin/refresh' : '/auth/refresh';
    api(refreshPath, { method: 'POST' }).then(data => {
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
    const endpoint = ['admin', 'super_admin'].includes(session.user?.role) ? '/admin/logout' : '/auth/logout';
    await api(endpoint, { method: 'POST' }).catch(() => {});
    accessToken = null; setSession({ loading: false, user: null }); go('/login');
  };

  if (session.loading) return <FullState title="Restoring your session" text="Checking your secure sign-in cookie." />;
  if (path === '/login') return session.user ? <RedirectForRole user={session.user}/> : <LoginPage onAuthenticated={onAuthenticated}/>;
  if (path === '/register') return session.user ? <RedirectForRole user={session.user}/> : <RegisterPage/>;
  if (path === '/admin/login') return session.user ? <RedirectForRole user={session.user}/> : <LoginPage admin onAuthenticated={onAuthenticated}/>;
  if (path === '/401') return <StatusPage code="401" title="Sign in required" text="Please sign in to continue." action={() => go('/login')}/>;
  if (path === '/403') return <StatusPage code="403" title="Access denied" text="Your account does not have permission to open this page." action={() => go('/')}/>;
  if (path === '/dashboard') return <StudentProtectedRoute session={session}><StudentDashboard logout={logout}/></StudentProtectedRoute>;
  if (path === '/profile') return <StudentProtectedRoute session={session}><DashboardShell title="Profile" logout={logout}><ProfilePage/></DashboardShell></StudentProtectedRoute>;
  if (path === '/discover') return <StudentProtectedRoute session={session}><DashboardShell title="Discover" logout={logout}><DiscoverPage/></DashboardShell></StudentProtectedRoute>;
  if (path === '/skills') return <StudentProtectedRoute session={session}><DashboardShell title="Skill tools" logout={logout}><SkillTools/></DashboardShell></StudentProtectedRoute>;
  if (path === '/saved') return <StudentProtectedRoute session={session}><DashboardShell title="Saved" logout={logout}><SavedPage/></DashboardShell></StudentProtectedRoute>;
  if (path.startsWith('/internships/')) return <StudentProtectedRoute session={session}><DashboardShell title="Internship" logout={logout}><InternshipDetailPage id={path.split('/')[2]}/></DashboardShell></StudentProtectedRoute>;
  if (path.startsWith('/roadmap/')) return <StudentProtectedRoute session={session}><DashboardShell title="Roadmap" logout={logout}><RoadmapViewPage internshipId={path.split('/')[2]}/></DashboardShell></StudentProtectedRoute>;
  if (path === '/admin/dashboard') return <AdminProtectedRoute session={session}><AdminDashboard logout={logout}/></AdminProtectedRoute>;
  if (path === '/admin/sources' || path === '/admin/scrapers') return <AdminProtectedRoute session={session}><DashboardShell title="Source management" admin logout={logout}><AdminSources/></DashboardShell></AdminProtectedRoute>;
  if (path === '/admin/analytics') return <AdminProtectedRoute session={session}><DashboardShell title="Analytics" admin logout={logout}><AdminAnalytics/></DashboardShell></AdminProtectedRoute>;
  if (path.startsWith('/admin')) return <AdminProtectedRoute session={session}><AdminDashboard logout={logout}/></AdminProtectedRoute>;
  if (path === '/') return <PublicLanding session={session}/>;
  return <StatusPage code="404" title="Page not found" text="The page you’re looking for may have moved or no longer exists." action={() => go(session.user ? (session.user.role === 'student' ? '/dashboard' : '/admin/dashboard') : '/')}/>;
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
  const dashboardPath=session.user?.role==='student'?'/dashboard':'/admin/dashboard';
  const scrollToHow=()=>document.getElementById('how-it-works')?.scrollIntoView({behavior:'smooth'});
  return <div className="auth-shell landing-shell">
    <header className="topbar"><button className="brand" onClick={()=>go('/')}><span className="brand-mark"><Sparkles size={18}/></span>internly<span>.</span></button><div className="landing-actions">{session.user?<button className="primary compact" onClick={()=>go(dashboardPath)}>Dashboard <ArrowRight/></button>:<><button className="admin-login-action" onClick={()=>go('/admin/login')}><ShieldCheck size={15}/> Admin login</button><button className="text-action" onClick={()=>go('/login')}>Student sign in</button><button className="primary compact" onClick={()=>go('/register')}>Create account <ArrowRight/></button></>}</div></header>
    <main>
      <section className="hero"><div className="eyebrow"><ShieldCheck size={16}/> Risk-scored opportunities, reviewed with care</div><h1>Good internships.<br/><em>Clear growth.</em></h1><p>Build your verified skill profile, compare it with active opportunities, and follow a practical learning roadmap.</p><div className="hero-cta"><button className="primary" onClick={()=>go(session.user?dashboardPath:'/register')}>{session.user?'Open dashboard':'Get started'} <ArrowRight/></button>{!session.user&&<button className="secondary hero-secondary" onClick={()=>go('/login')}>I already have an account</button>}</div><div className="trust-row"><span><b>Human review</b> for uncertain listings</span><span><b>Private profiles</b> scoped to your account</span><span><b>Transparent</b> match formulas</span></div></section>
      <section className="content-section landing-benefits" aria-labelledby="benefits-title"><div className="section-head"><div><span className="kicker">BUILT FOR BETTER DECISIONS</span><h2 id="benefits-title">Less noise. More direction.</h2><p>Everything you need to move from searching to skill-building with confidence.</p></div><button className="text-action section-link" onClick={scrollToHow}>See how it works <ArrowRight size={16}/></button></div><div className="value-grid">
        <article className="value-card"><div><ShieldCheck/></div><h3>Review the evidence</h3><p>See only active opportunities that passed automated checks or human review.</p></article>
        <article className="value-card"><div><TrendingUp/></div><h3>Understand your match</h3><p>Compare confirmed skills with role requirements using an explainable score.</p></article>
        <article className="value-card"><div><Route/></div><h3>Close the right gaps</h3><p>Turn missing skills into an ordered roadmap with practical learning resources.</p></article>
      </div></section>
      <section className="how" id="how-it-works" aria-labelledby="how-title"><span className="kicker">HOW INTERNLY WORKS</span><h2 id="how-title">Three steps from profile to progress.</h2><div className="steps">
        <article className="step"><span className="step-n">01</span><div className="step-icon"><Upload/></div><h3>Build your profile</h3><p>Add your goals and confirm skills extracted from your resume. You stay in control of what counts.</p></article>
        <article className="step"><span className="step-n">02</span><div className="step-icon"><Search/></div><h3>Compare opportunities</h3><p>Explore reviewed listings and calculate a transparent match before you invest time applying.</p></article>
        <article className="step"><span className="step-n">03</span><div className="step-icon"><GraduationCap/></div><h3>Follow a focused plan</h3><p>Use your skill gaps to generate a sequenced roadmap with resources and portfolio projects.</p></article>
      </div><button className="primary how-cta" onClick={()=>go(session.user?dashboardPath:'/register')}>{session.user?'Continue to dashboard':'Create your free profile'} <ArrowRight/></button></section>
      <section className="content-section safety-callout"><div className="safety-icon"><ShieldCheck/></div><div><span className="kicker">A SAFER SEARCH, NOT A GUARANTEE</span><h2>Verification should support your judgment.</h2><p>Internly surfaces evidence and routes uncertain listings for review. Always confirm company details and never pay to apply for a role.</p></div></section>
    </main>
    <footer><div><button className="brand" onClick={()=>go('/')}><span className="brand-mark"><Sparkles size={18}/></span>internly<span>.</span></button><p>Verified internship discovery and practical skill roadmaps for students.</p></div><div><b>STUDENTS</b><button onClick={()=>go(session.user?dashboardPath:'/register')}>{session.user?'Dashboard':'Create account'}</button><button onClick={()=>go('/login')}>Sign in</button><button onClick={scrollToHow}>How it works</button></div><div><b>OPERATORS</b><button onClick={()=>go('/admin/login')}>Admin access</button></div><div className="footer-note"><ShieldCheck/><span>Verification is decision support, not a guarantee. Never send money or sensitive documents before confirming an employer.</span></div><small>© {new Date().getFullYear()} Internly. Built for thoughtful career decisions.</small></footer>
  </div>;
}

function LoginPage({ admin = false, onAuthenticated }) {
  const [form, setForm] = useState({ email: '', password: '', remember: false });
  const [error, setError] = useState('');
  const [success] = useState(() => {
    if (admin) return '';
    const message = sessionStorage.getItem('internly.authNotice') || '';
    sessionStorage.removeItem('internly.authNotice');
    return message;
  });
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const submit = async event => {
    event.preventDefault(); setError(''); setBusy(true);
    try { onAuthenticated(await api(admin ? '/admin/login' : '/auth/login', { method: 'POST', body: JSON.stringify(form) })); }
    catch (reason) { setError(reason.message); setBusy(false); }
  };
  return <AuthLayout admin={admin} title={admin ? 'Admin access' : 'Welcome back.'} subtitle={admin ? 'Restricted access for authorized Internly administrators.' : 'Sign in to see your matches and roadmap.'}>
    <form className="auth-form" onSubmit={submit} noValidate>
      {success && <div className="form-success" role="status"><CircleCheck/>{success}</div>}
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
    try {
      await api('/auth/register',{method:'POST',body:JSON.stringify({...form,acceptTerms:String(form.acceptTerms)})});
      sessionStorage.setItem('internly.authNotice', 'Account created. Sign in to finish setting up your profile.');
      go('/login');
    }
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

function ProfilePage() {
  const [data,setData]=useState(null);const [form,setForm]=useState(null);const [initialForm,setInitialForm]=useState(null);const [saving,setSaving]=useState(false);const [uploading,setUploading]=useState(false);const [notice,setNotice]=useState('');
  const load=()=>api('/student/profile').then(result=>{
    setData(result);
    const p=result.profile||{},u=result.user||{},education=p.education?.[0]||{},project=p.projects?.[0]||{};
    const nextForm={fullName:u.fullName||'',phone:u.phone||'',institution:u.institution||education.institution||'',course:u.course||education.course||'',graduationYear:u.graduationYear||education.graduationYear||'',headline:p.headline||'',bio:p.bio||'',location:p.location||'',preferredRoles:(p.preferredRoles||[]).join(', '),preferredLocations:(p.preferredLocations||[]).join(', '),preferredWorkModes:p.preferredWorkModes||[],minimumStipend:p.minimumStipend||'',projectTitle:project.title||'',projectDescription:project.description||'',projectSkills:(project.skills||[]).join(', '),projectUrl:project.url||''};
    setForm(nextForm);setInitialForm(nextForm);
  }).catch(reason=>setNotice(reason.message));
  useEffect(()=>{load();},[]);
  const dirty=Boolean(form&&initialForm&&JSON.stringify(form)!==JSON.stringify(initialForm));
  useEffect(()=>{
    const warn=event=>{if(!dirty)return;event.preventDefault();event.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return()=>window.removeEventListener('beforeunload',warn);
  },[dirty]);
  useEffect(()=>{
    const guard=()=>window.confirm('Discard your unsaved profile changes?');
    navigationGuard=dirty?guard:null;
    return()=>{if(navigationGuard===guard)navigationGuard=null;};
  },[dirty]);
  const set=(key,value)=>setForm(current=>({...current,[key]:value}));
  const list=value=>value.split(',').map(item=>item.trim()).filter(Boolean);
  const save=async event=>{
    event.preventDefault();setSaving(true);setNotice('');
    const project=form.projectTitle.trim()?{title:form.projectTitle.trim(),description:form.projectDescription.trim(),skills:list(form.projectSkills),url:form.projectUrl.trim()}:null;
    try{await api('/student/profile',{method:'PUT',body:JSON.stringify({fullName:form.fullName,phone:form.phone,institution:form.institution,course:form.course,graduationYear:Number(form.graduationYear),headline:form.headline,bio:form.bio,location:form.location,preferredRoles:list(form.preferredRoles),preferredLocations:list(form.preferredLocations),preferredWorkModes:form.preferredWorkModes,minimumStipend:Number(form.minimumStipend||0),education:[{institution:form.institution,course:form.course,graduationYear:Number(form.graduationYear)}],projects:project?[project]:[]})});setNotice('Profile updated successfully. Existing matches and roadmaps were refreshed.');await load();}
    catch(reason){setNotice(reason.message);}finally{setSaving(false);}
  };
  const replaceResume=async event=>{
    const file=event.target.files?.[0];if(!file)return;
    if(dirty&&!window.confirm('Uploading a new CV will reload this page and discard unsaved profile edits. Continue?')){event.target.value='';return;}
    if(!['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(file.type)||file.size>5*1024*1024){setNotice('Choose a PDF or DOCX file up to 5 MB.');event.target.value='';return;}
    setUploading(true);setNotice('');const body=new FormData();body.append('resume',file);
    try{await api('/student/resume',{method:'POST',body});setNotice('CV replaced successfully. Review and confirm the newly extracted skills.');await load();}
    catch(reason){setNotice(reason.message);}finally{setUploading(false);event.target.value='';}
  };
  if(!form)return <FullState title="Loading your profile" text={notice||'Fetching your saved details.'}/>;
  const resume=data?.profile?.resumeId;
  const cancel=()=>go('/dashboard');
  return <section className="flow-page profile-editor"><span className="kicker">YOUR PROFILE</span><h1>Keep your details current.</h1><p className="page-sub">Update the information used for recommendations, matching, and your profile completion score.</p>
    {notice&&<div className={notice.includes('successfully')?'upload-feedback success':'upload-feedback'} role="status">{notice}</div>}
    <form onSubmit={save} className="profile-form">
      <section className="panel"><div className="panel-head"><div><h2>Personal and academic details</h2><p>Your sign-in email cannot be changed here.</p></div></div><div className="profile-fields">
        <label><span>Full name</span><input required value={form.fullName} onChange={e=>set('fullName',e.target.value)}/></label><label><span>Phone</span><input value={form.phone} onChange={e=>set('phone',e.target.value)}/></label>
        <label><span>Institution</span><input required value={form.institution} onChange={e=>set('institution',e.target.value)}/></label><label><span>Course</span><input required value={form.course} onChange={e=>set('course',e.target.value)}/></label>
        <label><span>Graduation year</span><input required type="number" min="2000" max="2200" value={form.graduationYear} onChange={e=>set('graduationYear',e.target.value)}/></label><label><span>Location</span><input value={form.location} onChange={e=>set('location',e.target.value)} placeholder="City or Remote"/></label>
        <label className="full"><span>Career headline</span><input maxLength="160" value={form.headline} onChange={e=>set('headline',e.target.value)} placeholder="Frontend developer focused on accessible products"/></label><label className="full"><span>About you</span><textarea maxLength="2000" value={form.bio} onChange={e=>set('bio',e.target.value)} placeholder="Your interests, strengths, and goals"/></label>
      </div></section>
      <section className="panel"><div className="panel-head"><div><h2>Internship preferences</h2><p>Separate multiple roles or locations with commas.</p></div></div><div className="profile-fields">
        <label><span>Preferred roles</span><input value={form.preferredRoles} onChange={e=>set('preferredRoles',e.target.value)} placeholder="Frontend, Full stack"/></label><label><span>Preferred locations</span><input value={form.preferredLocations} onChange={e=>set('preferredLocations',e.target.value)} placeholder="Bengaluru, Remote"/></label><label><span>Minimum monthly stipend</span><input type="number" min="0" value={form.minimumStipend} onChange={e=>set('minimumStipend',e.target.value)}/></label><fieldset><legend>Work modes</legend>{['remote','hybrid','onsite'].map(mode=><label className="mode-check" key={mode}><input type="checkbox" checked={form.preferredWorkModes.includes(mode)} onChange={e=>set('preferredWorkModes',e.target.checked?[...form.preferredWorkModes,mode]:form.preferredWorkModes.filter(item=>item!==mode))}/>{mode}</label>)}</fieldset>
      </div></section>
      <section className="panel"><div className="panel-head"><div><h2>Featured project</h2><p>A project helps explain practical relevance during matching.</p></div></div><div className="profile-fields">
        <label><span>Project title</span><input value={form.projectTitle} onChange={e=>set('projectTitle',e.target.value)}/></label><label><span>Project URL</span><input type="url" value={form.projectUrl} onChange={e=>set('projectUrl',e.target.value)} placeholder="https://"/></label><label className="full"><span>Skills used</span><input value={form.projectSkills} onChange={e=>set('projectSkills',e.target.value)} placeholder="React, Node.js, MongoDB"/></label><label className="full"><span>Description</span><textarea value={form.projectDescription} onChange={e=>set('projectDescription',e.target.value)}/></label>
      </div></section>
      <section className="panel cv-panel"><div><h2>CV or resume</h2><p>{resume?.originalFileName?`Current file: ${resume.originalFileName}`:'No CV uploaded yet.'}</p><small>Replacing it removes the previous stored resume record and extracts skills again.</small></div><label className="resume-quick"><input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={replaceResume}/><Upload/> {uploading?'Replacing CV…':resume?'Replace CV':'Upload CV'}</label></section>
      <div className="profile-savebar"><span className={dirty?'unsaved-status active':'unsaved-status'}>{dirty?'Unsaved changes':'All changes saved'}</span><button type="button" className="secondary" onClick={cancel}>Cancel</button><button className="primary" disabled={saving||uploading||!dirty}>{saving?'Saving changes…':'Save profile'} <Check size={17}/></button></div>
    </form>
  </section>;
}

function StudentDashboard({ logout }) {
  const [data,setData]=useState(null); const [error,setError]=useState(''); const [uploading,setUploading]=useState(false); const [skillsBusy,setSkillsBusy]=useState(false); const [uploadMessage,setUploadMessage]=useState(''); const [skillInput,setSkillInput]=useState('');
  const load = () => api('/student/dashboard').then(setData).catch(reason=>setError(reason.message));
  useEffect(() => { load(); }, []);
  const upload = async event => {
    const file = event.target.files?.[0]; if (!file) return;
    if (!['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(file.type)) {
      setUploadMessage('Please select a PDF or DOCX file.');
      event.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadMessage('The resume must be 5 MB or smaller.');
      event.target.value = '';
      return;
    }
    setUploading(true); setError(''); setUploadMessage('');
    const body = new FormData(); body.append('resume', file);
    try {
      const result = await api('/student/resume', { method:'POST', body });
      setUploadMessage(`Resume processed — ${result.extractedSkills.length} skills found. Review them before confirming.`);
      await load();
    } catch(reason){ setUploadMessage(reason.message); }
    finally { setUploading(false); event.target.value = ''; }
  };
  const saveSkills = async nextSkills => {
    setSkillsBusy(true);setUploadMessage('');
    try{await api('/student/skills',{method:'PUT',body:JSON.stringify({skills:nextSkills})});await load();setUploadMessage('Skills updated successfully.');return true;}
    catch(reason){setUploadMessage(reason.message||'Could not update your skills.');return false;}
    finally{setSkillsBusy(false);}
  };
  if(error)return <DashboardShell title="Student dashboard" logout={logout}><FullState title="Couldn’t load your dashboard" text={error}/></DashboardShell>;
  if(!data)return <DashboardShell title="Student dashboard" logout={logout}><FullState title="Preparing your dashboard" text="Loading your profile, matches, and roadmap."/></DashboardShell>;
  const profile=data.profile||{}, skills=profile.skills||[], resumeSkills=profile.resumeExtractedSkills||[];
  const completionCriteria=data.profileCompletionCriteria?.length ? data.profileCompletionCriteria : profileCriteriaFrom(profile);
  const completedCriteria=completionCriteria.filter(item=>item.complete).length;
  const displayedCompletion=Math.round(completedCriteria/completionCriteria.length*100);
  const confirmSkill = skill => saveSkills([...skills.filter(s => s.normalizedName !== skill.normalizedName), { ...skill, source: 'resume' }]);
  const removeSkill = normalizedName => saveSkills(skills.filter(s => s.normalizedName !== normalizedName));
  const addManualSkill = async () => {
    const name = skillInput.trim();
    if (!name || skills.some(s => s.normalizedName === name.toLowerCase())) { setSkillInput(''); return; }
    if(await saveSkills([...skills,{name,normalizedName:name.toLowerCase(),source:'manual'}]))setSkillInput('');
  };
  const openInternship = item => item.internshipId?._id && go(`/internships/${item.internshipId._id}`);
  const openRoadmap = item => item.internshipId?._id && go(`/roadmap/${item.internshipId._id}`);
  return <DashboardShell title={`Welcome, ${data.user.fullName.split(' ')[0]}.`} logout={logout}>
    <div className="dashboard-head">
      <div><span className="kicker">YOUR INTERNSHIP HQ</span><h1>Build the profile that gets you hired.</h1><p>Your recommendations use confirmed skills and active, reviewed listings.</p></div>
      <div className="completion-card"><b>{displayedCompletion}%</b><span>profile complete · {completedCriteria}/{completionCriteria.length} criteria</span><div><i style={{width:`${displayedCompletion}%`}}/></div><details><summary>View criteria</summary><ul>{completionCriteria.map(item=><li className={item.complete?'complete':''} key={item.key}>{item.complete?<Check size={13}/>:<span/>}{item.label}</li>)}</ul></details></div>
    </div>
    <div className="dashboard-grid">
      <section className="panel dashboard-profile">
        <div className="panel-head"><div><h2>Profile summary</h2><p>{data.user.course} · {data.user.institution}</p></div><button onClick={() => go('/profile')}>Edit profile</button></div>
        <h3>{profile.headline||'Add a headline that shows your direction.'}</h3>
        <div className="skill-editor">
          {skills.map(skill=><span key={skill.normalizedName}>{skill.name}<button disabled={skillsBusy} aria-label={`Remove ${skill.name}`} onClick={() => removeSkill(skill.normalizedName)}><X/></button></span>)}
          {!skills.length && <p className="muted-copy">No confirmed skills yet.</p>}
        </div>
        <div className="add-skill"><input value={skillInput} disabled={skillsBusy} onChange={e=>setSkillInput(e.target.value)} onKeyDown={e=>e.key==='Enter' && addManualSkill()} placeholder="e.g. TypeScript"/><button disabled={skillsBusy||!skillInput.trim()} onClick={addManualSkill}><Plus/> {skillsBusy?'Saving…':'Add skill'}</button></div>
        {resumeSkills.length>0 && <div className="resume-results">
          <small>EXTRACTED FROM RESUME — CONFIRM TO ADD TO YOUR PROFILE</small>
          <div className="suggestions">{resumeSkills.filter(skill => !skills.some(s => s.normalizedName === skill.normalizedName)).map(skill=><button disabled={skillsBusy} title="Resume taxonomy match quality, not skill proficiency" onClick={() => confirmSkill(skill)} key={skill.normalizedName}><Plus/> {skill.name} · {extractionMatchLabel(skill.confidenceScore||0)}</button>)}</div>
        </div>}
        {uploadMessage&&<div className={/(processed|successfully)/.test(uploadMessage)?'upload-feedback success':'upload-feedback'} role="status">{uploadMessage}</div>}
        <label className="resume-quick"><input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={upload}/><Upload/> {uploading?'Analyzing resume…':'Upload PDF or DOCX resume'}</label>
      </section>
      <MetricPanel icon={<Sparkles/>} title="Recommended internships" items={data.recommendedInternships} empty="Calculate a match on an internship to see recommendations." onItemClick={openInternship}/>
      <MetricPanel icon={<Bookmark/>} title="Saved internships" items={data.savedInternships} empty="You haven’t saved an internship yet." onItemClick={openInternship}/>
      <MetricPanel icon={<Route/>} title="Learning roadmaps" items={data.roadmaps} empty="Generate a roadmap after calculating a skill match." onItemClick={openRoadmap}/>
    </div>
  </DashboardShell>;
}

function MetricPanel({icon,title,items=[],empty,onItemClick}) { return <section className="panel metric-panel"><div className="panel-head"><div><h2>{title}</h2></div>{icon}</div>{items.length?items.map((item,index)=>{const open=onItemClick?()=>onItemClick(item):null;return <div className={open?'dashboard-item interactive':'dashboard-item'} role={open?'link':undefined} tabIndex={open?0:undefined} key={item._id||index} onClick={open||undefined} onKeyDown={open?event=>activateCard(event,open):undefined}><b>{item.internshipId?.title||item.targetRole||'Internship'}</b><span>{item.matchScore!==undefined?`${item.matchScore}% match`:item.internshipId?.companyName||`${item.progressPercentage||0}% complete`}</span>{open&&<ChevronRight size={15}/>}</div>}):<p className="muted-copy">{empty}</p>}</section>; }

function SkillTools() {
  const [tab,setTab]=useState('profile'); const [data,setData]=useState(null); const [error,setError]=useState(''); const [input,setInput]=useState(''); const [skillsBusy,setSkillsBusy]=useState(false); const [buildingRoadmap,setBuildingRoadmap]=useState(''); const [notice,setNotice]=useState('');
  const load=()=>api('/student/dashboard').then(setData).catch(reason=>setError(reason.message));
  useEffect(()=>{load();},[]);
  const saveSkills=async skills=>{setSkillsBusy(true);setNotice('');try{await api('/student/skills',{method:'PUT',body:JSON.stringify({skills})});await load();setNotice('Skills updated successfully.');return true;}catch(reason){setNotice(reason.message||'Could not update your skills.');return false;}finally{setSkillsBusy(false);}};
  if(error)return <FullState title="Couldn’t load skill tools" text={error}/>;
  if(!data)return <FullState title="Loading skill tools" text="Fetching your profile, gap reports, and roadmaps."/>;
  const profile=data.profile||{},skills=profile.skills||[],resumeSkills=profile.resumeExtractedSkills||[];
  const gapReports=(data.recommendedInternships||[]).filter(item=>item.internshipId);
  const roadmaps=(data.roadmaps||[]).filter(item=>item.internshipId);
  const add=async()=>{const name=input.trim();if(!name||skills.some(skill=>skill.normalizedName===name.toLowerCase()))return;if(await saveSkills([...skills,{name,normalizedName:name.toLowerCase(),source:'manual'}]))setInput('');};
  const createRoadmap=async item=>{
    const internshipId=item.internshipId?._id;
    if(!internshipId)return;
    setBuildingRoadmap(item._id);setNotice('');
    try{await api(`/internships/${internshipId}/roadmap`,{method:'POST'});await load();setTab('roadmap');setNotice('Roadmap generated successfully.');}
    catch(reason){setNotice(reason.message);}
    finally{setBuildingRoadmap('');}
  };
  return <section className="flow-page"><span className="kicker">SKILL TOOLS</span><h1>Turn gaps into a plan.</h1><p className="page-sub">Confirm your skills, understand each match, and follow sequenced learning steps.</p>
    <div className="tool-tabs"><button className={tab==='profile'?'active':''} onClick={()=>setTab('profile')}>Skill profile</button><button className={tab==='gaps'?'active':''} onClick={()=>setTab('gaps')}>Gap report</button><button className={tab==='roadmap'?'active':''} onClick={()=>setTab('roadmap')}>Roadmap</button></div>
    {notice&&<div className={notice.includes('successfully')?'upload-feedback success':'upload-feedback'} role="status">{notice}</div>}
    {tab==='profile'&&<div className="panel"><div className="panel-head"><div><h2>Confirmed skills</h2><p>Only confirmed skills are used for matching.</p></div><span className="completion">{skills.length} skills</span></div><div className="skill-editor">{skills.map(skill=><span key={skill.normalizedName}>{skill.name}<button disabled={skillsBusy} aria-label={`Remove ${skill.name}`} onClick={()=>saveSkills(skills.filter(item=>item.normalizedName!==skill.normalizedName))}><X/></button></span>)}</div><div className="add-skill"><input value={input} disabled={skillsBusy} onChange={e=>setInput(e.target.value)} onKeyDown={e=>e.key==='Enter'&&add()} placeholder="Add a skill"/><button disabled={skillsBusy||!input.trim()} onClick={add}><Plus/> {skillsBusy?'Saving…':'Add'}</button></div>{resumeSkills.length>0&&<div className="resume-results"><small>EXTRACTED FROM RESUME — LABELS SHOW TEXT-MATCH QUALITY, NOT PROFICIENCY</small><div className="candidate-skills">{resumeSkills.map(skill=><button title="Resume taxonomy match quality, not skill proficiency" key={skill.normalizedName} disabled={skillsBusy||skills.some(item=>item.normalizedName===skill.normalizedName)} onClick={()=>saveSkills([...skills,{...skill,source:'resume'}])}><Plus/> {skill.name} · {extractionMatchLabel(skill.confidenceScore||0)}</button>)}</div></div>}</div>}
    {tab==='gaps'&&<div className="tool-list">{gapReports.map(item=>{
      const hasGaps=(item.missingSkills?.length||0)+(item.underdevelopedSkills?.length||0)>0;
      return <article className="panel gap-card" key={item._id}><div className="gap-score">{item.matchScore}%</div><div><h3>{item.internshipId.title}</h3><p>{item.internshipId.companyName}</p><div className="gap-columns"><span><b>Missing</b>{item.missingSkills?.join(', ')||'None'}</span><span><b>Underdeveloped</b>{item.underdevelopedSkills?.join(', ')||'None'}</span></div><div className="gap-actions"><button className="secondary" onClick={()=>go(`/internships/${item.internshipId._id}`)}>View internship</button>{hasGaps?<button className="primary" disabled={buildingRoadmap===item._id} onClick={()=>createRoadmap(item)}>{buildingRoadmap===item._id?'Generating…':'Generate roadmap'} <Route size={15}/></button>:<span className="gap-complete"><CircleCheck size={15}/> No roadmap needed</span>}</div></div></article>;
    })}{!gapReports.length&&<div className="empty"><Sparkles/><h3>No gap reports yet</h3><p>Open a verified internship and calculate your match.</p><button className="primary" onClick={()=>go('/discover')}>Search internships <ArrowRight/></button></div>}</div>}
    {tab==='roadmap'&&<div className="tool-list">{roadmaps.map(item=>{const open=()=>go(`/roadmap/${item.internshipId._id}`);return <article className="panel roadmap-summary" role="link" tabIndex="0" aria-label={`Open roadmap for ${item.targetRole}`} key={item._id} onClick={open} onKeyDown={event=>activateCard(event,open)}><Route/><div><h3>{item.targetRole}</h3><p>{item.estimatedDuration} · {item.missingSkills?.join(', ')}</p><div className="progress-line"><i style={{width:`${item.progressPercentage||0}%`}}/></div></div><b>{item.progressPercentage||0}%</b></article>})}{!roadmaps.length&&<div className="empty"><Route/><h3>No roadmaps yet</h3><p>Open the Gap report tab and generate one for a role with missing skills.</p><button className="secondary empty-action" onClick={()=>setTab('gaps')}>View gap reports <ArrowRight size={15}/></button></div>}</div>}
  </section>;
}

const ACTIVE_JOBS_STORAGE_KEY = 'internly.activeScrapeJobs';
const TERMINAL_JOB_STATUSES = ['completed', 'partially_completed', 'failed', 'blocked', 'cancelled'];

// How each integration state is presented. A source is never shown as working
// unless its integration is actually available and connected.
const INTEGRATION_LABELS = {
  available: { label: 'Available', className: 'integration-available' },
  requires_credentials: { label: 'API authorization required', className: 'integration-credentials' },
  restricted: { label: 'Restricted', className: 'integration-restricted' },
  broken: { label: 'Failed', className: 'integration-broken' },
  disabled: { label: 'Disabled', className: 'integration-disabled' }
};

function IntegrationStatus({ source }) {
  const state = INTEGRATION_LABELS[source.integrationStatus] || INTEGRATION_LABELS.disabled;
  return <div className="integration-status">
    <span className={`integration-badge ${state.className}`}>{state.label}</span>
    {source.integrationMessage && <small className="integration-message">{source.integrationMessage}</small>}
  </div>;
}

/** Result of the admin "Test Connection" button - always the real outcome. */
function TestConnectionResult({ result }) {
  if (!result) return null;
  if (result.pending) return <p className="test-result"><small>Testing connection…</small></p>;
  if (!result.success) {
    return <div className="test-result test-result-fail">
      <b><TriangleAlert size={13}/> {result.source}: not connected</b>
      <small>{result.reason}</small>
    </div>;
  }
  return <div className="test-result test-result-ok">
    <b><Check size={13}/> {result.source}: HTTP {result.responseStatus}</b>
    <small>{result.listingsDetected} listings detected · {result.internshipsDetected} internships detected · nothing saved</small>
    {result.sampleListings?.length > 0 && <ul className="test-samples">
      {result.sampleListings.map(item => <li key={item.applicationUrl}>{item.title}{item.location ? ` — ${item.location}` : ''}</li>)}
    </ul>}
  </div>;
}

/** Live per-source log lines streamed from the job, exactly as the backend recorded them. */
function ScrapeJobLogs({ logs }) {
  if (!logs?.length) return null;
  const icon = level => (level === 'error' ? '✗' : level === 'warning' ? '⚠' : '✓');
  return <ul className="scrape-log">
    {logs.map((entry, index) => <li key={index} className={`scrape-log-${entry.level}`}>
      <span>{icon(entry.level)}</span> {entry.message}
    </li>)}
  </ul>;
}

function loadStoredActiveJobs() {
  try { return JSON.parse(localStorage.getItem(ACTIVE_JOBS_STORAGE_KEY) || '{}'); } catch { return {}; }
}

function ScrapeJobProgress({ job }) {
  if (job.pagesVisited === undefined) return <p className="scrape-progress"><small>Starting…</small></p>;
  const isTerminal = TERMINAL_JOB_STATUSES.includes(job.status);
  const elapsedMs = job.startedAt ? new Date(job.completedAt || Date.now()) - new Date(job.startedAt) : 0;
  const elapsed = elapsedMs > 0 ? `${Math.round(elapsedMs / 1000)}s` : '—';
  const summary = {
    completed: `Scraping completed successfully. ${job.itemsFound} listings found, ${job.itemsInserted} new, ${job.itemsUpdated} updated, ${job.duplicatesFound} duplicates, ${job.itemsFlagged} flagged for review.`,
    partially_completed: `Scraping completed with some errors. ${job.itemsInserted} new, ${job.itemsUpdated} updated, ${job.duplicatesFound} duplicates, ${job.itemsFlagged} flagged.`,
    failed: 'Scraping failed to collect any usable listings.',
    // Distinct from a failure: the source was never contacted because robots.txt,
    // its terms, or missing credentials disallow it.
    blocked: 'This source was not contacted - automated collection is not permitted or not authorized.',
    cancelled: 'Scraping job was cancelled.'
  }[job.status];

  return <div className="scrape-progress">
    <div className="scrape-progress-head">
      <span className={`scrape-status scrape-status-${job.status}`}>{job.status.replace('_', ' ')}</span>
      <small>{job.currentMessage || (isTerminal ? 'No further updates.' : 'Waiting for the worker to pick up this job…')}</small>
    </div>
    <div className="scrape-progress-grid">
      <span><b>{job.pagesVisited}</b>Pages visited</span>
      <span><b>{job.itemsFound}</b>Listings found</span>
      <span><b>{job.itemsInserted}</b>New listings</span>
      <span><b>{job.itemsUpdated}</b>Updated</span>
      <span><b>{job.duplicatesFound}</b>Duplicates</span>
      <span><b>{job.itemsFlagged}</b>Flagged</span>
      <span><b>{elapsed}</b>Elapsed</span>
    </div>
    {job.errorMessage && <p className="scrape-error"><TriangleAlert size={13}/> {job.errorMessage}</p>}
    {isTerminal && summary && <p className="scrape-summary">{summary}</p>}
    <ScrapeJobLogs logs={job.logs}/>
  </div>;
}

function AdminSources() {
  const [sources,setSources]=useState(null);const [flags,setFlags]=useState(null);const [error,setError]=useState('');const [notice,setNotice]=useState('');
  const [activeJobs,setActiveJobs]=useState(loadStoredActiveJobs);
  const [jobStatuses,setJobStatuses]=useState({});
  const [startingSourceId,setStartingSourceId]=useState(null);
  const [startingAll,setStartingAll]=useState(false);
  const [testResults,setTestResults]=useState({});

  const load=()=>Promise.all([api('/admin/scrape-sources'),api('/admin/internships/flagged')]).then(([a,b])=>{setSources(a.sources);setFlags(b.internships);}).catch(reason=>setError(reason.message));
  useEffect(()=>{load();},[]);
  useEffect(()=>{localStorage.setItem(ACTIVE_JOBS_STORAGE_KEY, JSON.stringify(activeJobs));},[activeJobs]);

  // Live progress: polls every 3s while any job is queued/running, stops per job once it reaches a terminal status.
  // Persisted to localStorage so progress survives a page refresh, matching the backend job that keeps running regardless.
  useEffect(() => {
    const jobIds = Object.values(activeJobs);
    if (!jobIds.length) return undefined;
    let cancelled = false;
    const poll = async () => {
      // Progress counters and the source's own log lines are fetched together so the
      // admin sees the real per-source output, not a summary generated in the browser.
      const results = await Promise.all(jobIds.map(async jobId => {
        const [job, logs] = await Promise.all([
          api(`/admin/scrape-jobs/${jobId}`).catch(() => null),
          api(`/admin/scrape-jobs/${jobId}/logs`).catch(() => null)
        ]);
        return job ? { ...job, logs: logs?.logs || [] } : null;
      }));
      if (cancelled) return;
      setJobStatuses(current => {
        const next = { ...current };
        results.forEach(job => { if (job) next[job.jobId] = job; });
        return next;
      });
      const finishedJobIds = new Set(results.filter(job => job && TERMINAL_JOB_STATUSES.includes(job.status)).map(job => job.jobId));
      if (finishedJobIds.size) {
        setActiveJobs(current => {
          const next = { ...current };
          for (const [sourceId, jobId] of Object.entries(current)) if (finishedJobIds.has(jobId)) delete next[sourceId];
          return next;
        });
        load();
      }
    };
    poll();
    const interval = setInterval(poll, 3000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [activeJobs]);

  const updateSource=async(source,updates)=>{setNotice('');try{await api(`/admin/scrape-sources/${source._id}`,{method:'PUT',body:JSON.stringify(updates)});setNotice('Source updated.');await load();}catch(reason){setNotice(reason.message);}};

  const attachJob = (sourceId, jobId, status) => {
    setActiveJobs(current => ({ ...current, [sourceId]: jobId }));
    if (status) setJobStatuses(current => ({ ...current, [jobId]: { ...current[jobId], jobId, status } }));
  };

  const runSource = async source => {
    if (!window.confirm(`Run the scraper for "${source.name}" now?`)) return;
    setStartingSourceId(source._id); setNotice('');
    try {
      const job = await api(`/admin/scrape-sources/${source._id}/run`, { method: 'POST' });
      attachJob(source._id, job.jobId, job.status);
      setNotice('Scraping job started');
    } catch (reason) {
      if (reason.status === 409 && reason.data?.jobId) {
        attachJob(source._id, reason.data.jobId, reason.data.status);
        setNotice('This source is already being scraped');
      } else {
        setNotice(reason.message || 'Unable to start the scraper.');
      }
    } finally {
      setStartingSourceId(null);
    }
  };

  /**
   * Makes one real request against the source and reports what came back. Saves
   * nothing, so it is safe to run against any source at any time.
   */
  const testConnection = async source => {
    setTestResults(current => ({ ...current, [source._id]: { pending: true } }));
    try {
      const result = await api(`/admin/scrape-sources/${source._id}/test`, { method: 'POST' });
      setTestResults(current => ({ ...current, [source._id]: result }));
      await load();
    } catch (reason) {
      setTestResults(current => ({
        ...current,
        [source._id]: { success: false, source: source.name, reason: reason.message || 'The connection test could not be completed.' }
      }));
    }
  };

  const runAll = async () => {
    if (!window.confirm('Run every enabled, approved scraper now?')) return;
    setStartingAll(true); setNotice('');
    try {
      const result = await api('/admin/scrape-sources/run-all', { method: 'POST' });
      setActiveJobs(current => {
        const next = { ...current };
        for (const item of result.queued) next[item.sourceId] = item.jobId;
        return next;
      });
      setNotice(`Queued ${result.queued.length} scraper job(s); skipped ${result.skipped.length}.`);
    } catch (reason) {
      setNotice(reason.message || 'Unable to start scrapers.');
    } finally {
      setStartingAll(false);
    }
  };

  const review=async(item,action)=>{if(!window.confirm(`${action==='approve'?'Approve':'Reject'} ${item.title}?`))return;try{await api(`/admin/internships/${item._id}/${action}`,{method:'PATCH',body:JSON.stringify({reason:'Reviewed in admin source management'})});await load();}catch(reason){setNotice(reason.message);}};
  if(error)return <FullState title="Couldn’t load source management" text={error}/>;
  if(!sources||!flags)return <FullState title="Loading source management" text="Fetching source configuration and review queue."/>;

  const runnableCount = sources.filter(source =>
    source.isEnabled && source.robotsTxtAllowed && source.termsReviewed && source.integrationStatus === 'available').length;

  return <section className="flow-page"><span className="kicker">SOURCE MANAGEMENT</span><h1>Control what reaches students.</h1><p className="page-sub">A listing becomes visible only after its verification status is approved.</p>{notice&&<div className="upload-feedback" role="status">{notice}</div>}
    <div className="admin-flow-grid"><div className="panel"><div className="panel-head"><div><h2>Scrape sources</h2><p>Enable only after robots.txt and terms review.</p></div><button className="filter-btn" type="button" disabled={startingAll || !runnableCount} onClick={runAll}>{startingAll ? 'Starting...' : 'Run All Enabled Scrapers'}</button></div><div className="source-table">{sources.map(source=>{
      const jobId = activeJobs[source._id];
      const job = jobId ? jobStatuses[jobId] : null;
      const isBusy = Boolean(job && !TERMINAL_JOB_STATUSES.includes(job.status));
      const isAvailable = source.integrationStatus === 'available';
      return <div className="source-row" key={source._id}>
        <div>
          <b>{source.name}</b>
          <small>{source.sourceType} · {source.adapter} · {source.baseUrl}</small>
          <IntegrationStatus source={source}/>
          <TestConnectionResult result={testResults[source._id]}/>
          {job && <ScrapeJobProgress job={job}/>}
        </div>
        <label className="source-toggle"><input type="checkbox" checked={source.isEnabled} onChange={e=>updateSource(source,{isEnabled:e.target.checked})}/> Enabled</label>
        <div className="source-actions">
          {/* Available for every source, including restricted ones: the test is how
              an admin confirms the restriction is still what the site reports. */}
          <button type="button" className="filter-btn" onClick={() => testConnection(source)}
            disabled={testResults[source._id]?.pending}>
            {testResults[source._id]?.pending ? 'Testing...' : 'Test Connection'}
          </button>
          <button
            type="button"
            className="filter-btn"
            onClick={() => runSource(source)}
            disabled={!source.isEnabled || !isAvailable || !source.robotsTxtAllowed || !source.termsReviewed || startingSourceId === source._id || isBusy}
            title={isAvailable ? undefined : source.integrationMessage}
          >{startingSourceId === source._id ? 'Starting...' : isBusy ? 'Scraping...' : 'Run Scraper'}</button>
        </div>
      </div>;
    })}</div></div>
    <div className="panel"><div className="panel-head"><div><h2>Flagged review queue</h2><p>Review evidence before publishing.</p></div><span className="count">{flags.length} pending</span></div><div className="review-list">{flags.map(item=><article className="review-card" key={item._id}><div><span className="risk">{item.verificationScore}/100</span><h3>{item.title}</h3><p>{item.companyName}</p></div><small>{item.verificationExplanation}</small><div className="review-signals">{item.verificationSignals?.map(signal=><span key={signal.code}>{signal.label}</span>)}</div><div className="review-actions"><button className="secondary" onClick={()=>review(item,'reject')}><X/> Reject</button><button className="primary" onClick={()=>review(item,'approve')}><Check/> Approve</button></div></article>)}{!flags.length&&<div className="empty"><CircleCheck/><h3>Review queue cleared</h3><p>No flagged internships are waiting.</p></div>}</div></div></div>
  </section>;
}

function AdminAnalytics() {
  const [data,setData]=useState(null);const [error,setError]=useState('');
  useEffect(()=>{api('/admin/dashboard').then(setData).catch(reason=>setError(reason.message));},[]);
  if(error)return <FullState title="Couldn’t load analytics" text={error}/>;
  if(!data)return <FullState title="Loading analytics" text="Aggregating verified listings and student skill gaps."/>;
  const requested=data.mostRequestedSkills||[],gaps=data.commonSkillGaps||[],max=Math.max(1,...requested.map(item=>item.count),...gaps.map(item=>item.count));
  return <section className="flow-page"><span className="kicker">ANALYTICS</span><h1>Trends from verified data.</h1><p className="page-sub">Demand signals come only from active internship records; gap signals come from student matches.</p><div className="analytics-flow-grid"><div className="panel"><h2>In-demand skills</h2>{requested.map(item=><div className="analytics-bar" key={item._id}><span>{item._id}</span><div><i style={{width:`${item.count/max*100}%`}}/></div><b>{item.count}</b></div>)}{!requested.length&&<p className="muted-copy">No verified internship skill data yet.</p>}</div><div className="panel"><h2>Common student skill gaps</h2>{gaps.map(item=><div className="analytics-bar gaps" key={item._id}><span>{item._id}</span><div><i style={{width:`${item.count/max*100}%`}}/></div><b>{item.count}</b></div>)}{!gaps.length&&<p className="muted-copy">No student match data yet.</p>}</div></div></section>;
}

function AdminDashboard({ logout }) {
  const [data,setData]=useState(null); const [error,setError]=useState('');
  useEffect(()=>{api('/admin/dashboard').then(setData).catch(reason=>setError(reason.message));},[]);
  return <DashboardShell title="Admin control center" admin logout={logout}>{error?<FullState title="Couldn’t load admin metrics" text={error}/>:!data?<FullState title="Loading system metrics" text="Checking users, listings, and scraper jobs."/>:<><div className="dashboard-head"><div><span className="kicker">ADMIN DASHBOARD</span><h1>Platform health at a glance.</h1><p>All moderation actions are protected and audited.</p></div></div><div className="admin-metric-grid">{Object.entries(data.metrics).map(([key,value])=><div className="stat" key={key}><div><b>{value}{key==='scrapingSuccessRate'?'%':''}</b><span>{key.replace(/([A-Z])/g,' $1')}</span></div></div>)}</div><div className="dashboard-grid"><MetricPanel icon={<TrendingUp/>} title="Most requested skills" items={data.mostRequestedSkills?.map(item=>({_id:item._id,targetRole:item._id,progressPercentage:item.count}))} empty="No verified listings yet."/><MetricPanel icon={<TriangleAlert/>} title="Common skill gaps" items={data.commonSkillGaps?.map(item=>({_id:item._id,targetRole:item._id,progressPercentage:item.count}))} empty="No match calculations yet."/></div></>}</DashboardShell>;
}

function DashboardShell({title,logout,admin,children}) {
  const path = window.location.pathname;
  const [navigationOpen, setNavigationOpen] = useState(false);
  useEffect(() => {
    document.title = `${title} | Internly`;
  }, [title]);
  useEffect(() => {
    if (!navigationOpen) return undefined;
    const closeOnEscape = event => { if (event.key === 'Escape') setNavigationOpen(false); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [navigationOpen]);
  const navigate = destination => {
    setNavigationOpen(false);
    go(destination);
  };
  return <div className={admin?'app admin-mode':'app'}>
    <header className="topbar">
      <button className="brand" onClick={()=>go('/')}><span className="brand-mark"><Sparkles size={18}/></span>internly<span>.</span></button>
      {admin ? <nav className={navigationOpen ? 'nav dashboard-nav open' : 'nav dashboard-nav'} aria-label="Admin navigation">
        <NavButton active={path === '/admin/dashboard'} onClick={() => navigate('/admin/dashboard')}>Dashboard</NavButton>
        <NavButton active={path === '/admin/sources'} onClick={() => navigate('/admin/sources')}>Source management</NavButton>
        <NavButton active={path === '/admin/analytics'} onClick={() => navigate('/admin/analytics')}>Analytics</NavButton>
      </nav> : <nav className={navigationOpen ? 'nav dashboard-nav open' : 'nav dashboard-nav'} aria-label="Student navigation">
        <NavButton active={path === '/dashboard'} onClick={() => navigate('/dashboard')}>Dashboard</NavButton>
        <NavButton active={path === '/profile'} onClick={() => navigate('/profile')}>Profile</NavButton>
        <NavButton active={path === '/discover'} onClick={() => navigate('/discover')}>Search & apply</NavButton>
        <NavButton active={path === '/skills'} onClick={() => navigate('/skills')}>Skill tools</NavButton>
        <NavButton active={path === '/saved'} onClick={() => navigate('/saved')}>Saved</NavButton>
      </nav>}
      <div className="header-actions"><button className="text-action" onClick={logout}>Sign out</button><button className="menu" type="button" aria-label="Toggle navigation" aria-expanded={navigationOpen} onClick={() => setNavigationOpen(open => !open)}><Menu size={19}/></button></div>
    </header>
    {navigationOpen && <button className="nav-backdrop" aria-label="Close navigation" onClick={() => setNavigationOpen(false)}/>}
    <main className="page dashboard-page">{children}</main>
  </div>;
}
function FullState({title,text}) { return <div className="full-state"><RefreshCw/><h2>{title}</h2><p>{text}</p></div>; }
function StatusPage({code,title,text,action}) { return <div className="status-page"><b>{code}</b><h1>{title}</h1><p>{text}</p><button className="primary" onClick={action}>Go back <ArrowRight/></button></div>; }

createRoot(document.getElementById('root')).render(<Root />);
