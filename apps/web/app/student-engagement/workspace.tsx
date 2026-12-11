'use client';
import { useCallback, useEffect, useState } from 'react';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/+$/, '');
type Membership = { id: string; role: string; user: { displayName: string; email: string } };
type DemoContext = { institution: { id: string; name: string }; memberships: Membership[] };
type Source = { id: string; title: string; sourceType: string; status: string; version: number; _count: { chunks: number } };
type Escalation = {
  id: string; status: string; priority: string; reason: string; assignedTo?: { user: { displayName: string; email: string } } | null;
  inquiry: {
    fullName: string; email: string; phone?: string | null; programmeCode?: string | null; question: string;
    prospect: { firstName: string; lastName: string; email: string };
    conversation: { messages: { role: string; content: string; citations?: { sourceId: string; chunkId: string }[] | null }[] };
  };
};

async function api<T>(path: string, ctx: DemoContext, membershipId: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(API_BASE + path, {
    method,
    headers: { 'content-type': 'application/json', 'x-institution-id': ctx.institution.id, 'x-membership-id': membershipId },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: 'no-store',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'Request failed.');
  return data as T;
}
function titleCase(value: string) { return value.toLowerCase().replaceAll('_', ' ').replace(/\b\w/g, (x) => x.toUpperCase()); }

export default function StudentEngagementWorkspace() {
  const [context, setContext] = useState<DemoContext | null>(null);
  const [membershipId, setMembershipId] = useState('');
  const [sources, setSources] = useState<Source[]>([]);
  const [queue, setQueue] = useState<Escalation[]>([]);
  const [tab, setTab] = useState<'overview' | 'knowledge' | 'queue'>('overview');
  const [title, setTitle] = useState('Northstar admissions FAQ');
  const [sourceType, setSourceType] = useState('FAQ');
  const [sourceUrl, setSourceUrl] = useState('');
  const [content, setContent] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const membership = context?.memberships.find((member) => member.id === membershipId) ?? null;
  const refresh = useCallback(async (ctx: DemoContext, memberId: string) => {
    const [knowledge, escalations] = await Promise.all([
      api<Source[]>('/student-engagement/staff/knowledge', ctx, memberId),
      api<Escalation[]>('/student-engagement/staff/counselor-queue', ctx, memberId),
    ]);
    setSources(knowledge); setQueue(escalations);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch(API_BASE + '/student-engagement/staff/demo-context', { cache: 'no-store' });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Could not load staff demo context.');
        if (cancelled) return;
        const ctx = data as DemoContext;
        setContext(ctx);
        const preferred = ctx.memberships.find((member) => member.role === 'COUNSELOR') ?? ctx.memberships[0];
        if (preferred) { setMembershipId(preferred.id); await refresh(ctx, preferred.id); }
      } catch (reason) {
        if (!cancelled) setError(reason instanceof Error ? reason.message : 'Could not connect to API.');
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [refresh]);

  useEffect(() => {
    if (!context || !membershipId) return;
    setBusy(true);
    refresh(context, membershipId)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Refresh failed.'))
      .finally(() => setBusy(false));
  }, [context, membershipId, refresh]);

  async function action(work: () => Promise<unknown>, success: string) {
    if (!context || !membershipId) return;
    setBusy(true); setError(''); setNotice('');
    try { await work(); setNotice(success); await refresh(context, membershipId); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Operation failed.'); }
    finally { setBusy(false); }
  }
  async function ingest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!context) return;
    await action(() => api('/student-engagement/staff/knowledge', context, membershipId, 'POST', {
      title, sourceType, sourceUrl: sourceUrl.trim() || undefined, content,
    }), 'Knowledge source indexed.');
    setContent('');
  }
  async function claim(item: Escalation) {
    if (!context) return;
    await action(() => api('/student-engagement/staff/counselor-queue/' + item.id + '/claim', context, membershipId, 'POST'), 'Escalation assigned to you.');
  }
  async function resolve(item: Escalation) {
    if (!context) return;
    await action(() => api('/student-engagement/staff/counselor-queue/' + item.id + '/resolve', context, membershipId, 'POST'), 'Escalation resolved.');
  }

  const canCounsel = membership ? ['COUNSELOR', 'ADMISSIONS_OFFICER', 'ADMISSIONS_REVIEWER', 'INSTITUTION_ADMIN'].includes(membership.role) : false;
  return (
    <main className="se-staff-shell">
      <aside className="se-staff-sidebar">
        <a href="/" className="se-brand"><span className="se-brand-mark">E</span><span>edmo<span className="se-brand-dot">.</span><small>UNIVERSITY OS</small></span></a>
        <div className="se-staff-tenant"><span>N</span><div><strong>{context?.institution.name ?? 'Northstar University'}</strong><small>Demo institution</small></div></div>
        <div className="se-staff-nav-label">WORKSPACE</div>
        <a className="se-staff-nav" href="/">▦ Overview</a>
        <a className="se-staff-nav" href="/marketing">◈ Marketing operations</a>
        <div className="se-staff-nav-label">STUDENT ENGAGEMENT</div>
        {([['overview','Overview'],['knowledge','University knowledge'],['queue','Counsellor queue']] as const).map(([key,label]) => (
          <button className={'se-staff-nav ' + (tab === key ? 'active' : '')} key={key} onClick={() => setTab(key)}>
            {key === 'queue' ? '✓' : key === 'knowledge' ? '▤' : '▦'} {label}{key === 'queue' && queue.length ? <b>{queue.length}</b> : null}
          </button>
        ))}
        <div className="se-staff-bottom"><span className="se-demo-chip"><i/>DEMO MODE</span><small>Fictional records only</small></div>
      </aside>
      <section className="se-staff-main">
        <header className="se-staff-topbar">
          <span>Workspace / Student engagement</span>
          <label>Acting as <select value={membershipId} onChange={(event) => setMembershipId(event.target.value)}>{context?.memberships.map((member) => <option key={member.id} value={member.id}>{member.user.displayName} · {titleCase(member.role)}</option>)}</select></label>
        </header>
        <div className="se-staff-content">
          <div className="se-staff-title">
            <div><div className="se-kicker">NORTHSTAR UNIVERSITY / STUDENT SUPPORT</div><h1>Student engagement</h1><p>Manage university knowledge and admissions counsellor follow-ups.</p></div>
            <a href="/student-chat" target="_blank" rel="noreferrer" className="se-staff-primary">Open student chat ↗</a>
          </div>
          {error ? <div className="se-staff-alert error">{error}</div> : null}
          {notice ? <div className="se-staff-alert success">{notice}</div> : null}
          <div className="se-staff-stats">
            <div><small>Knowledge sources</small><strong>{sources.length}</strong></div>
            <div><small>Indexed chunks</small><strong>{sources.reduce((total, source) => total + source._count.chunks, 0)}</strong></div>
            <div><small>Open escalations</small><strong>{queue.length}</strong></div>
            <div><small>Staff member</small><strong>{membership ? titleCase(membership.role) : '—'}</strong></div>
          </div>
          <nav className="se-staff-tabs">{([['overview','Overview'],['knowledge','Knowledge base'],['queue','Counsellor queue']] as const).map(([key,label]) => <button className={tab === key ? 'active' : ''} key={key} onClick={() => setTab(key)}>{label}</button>)}</nav>

          {tab === 'overview' ? <div className="se-staff-grid">
            <section className="se-staff-panel">
              <div className="se-staff-panel-head"><div><h2>Knowledge readiness</h2><p>Sources active in grounded student responses</p></div><span className="se-staff-tag">INDEXED</span></div>
              {sources.slice(0,5).map((source) => <div className="se-staff-row" key={source.id}><span className="se-staff-row-icon">▤</span><div><strong>{source.title}</strong><small>{titleCase(source.sourceType)} · {source._count.chunks} chunks · v{source.version}</small></div><span className="se-staff-status">{titleCase(source.status)}</span></div>)}
              {!sources.length ? <div className="se-staff-empty">No sources have been indexed.</div> : null}
            </section>
            <section className="se-staff-panel">
              <div className="se-staff-panel-head"><div><h2>Counsellor queue</h2><p>Students requesting human follow-up</p></div><span className="se-staff-count">{queue.length}</span></div>
              {queue.slice(0,5).map((item) => <div className="se-staff-row" key={item.id}><span className="se-staff-row-icon amber">!</span><div><strong>{item.inquiry.fullName}</strong><small>{item.inquiry.email} · {titleCase(item.status)}</small></div><button onClick={() => setTab('queue')}>Open</button></div>)}
              {!queue.length ? <div className="se-staff-empty">No pending counsellor escalations.</div> : null}
            </section>
          </div> : null}

          {tab === 'knowledge' ? <div className="se-staff-grid">
            <section className="se-staff-panel">
              <div className="se-staff-panel-head"><div><h2>Ingest university information</h2><p>Paste approved policy, programme or FAQ text</p></div></div>
              <form className="se-staff-form" onSubmit={ingest}>
                <label>Source title<input required minLength={2} value={title} onChange={(event) => setTitle(event.target.value)}/></label>
                <label>Category<select value={sourceType} onChange={(event) => setSourceType(event.target.value)}>{['ADMISSIONS','PROGRAMME','FINANCIAL_AID','CAMPUS_LIFE','INTERNATIONAL','FAQ','POLICY','OTHER'].map((type) => <option key={type}>{type}</option>)}</select></label>
                <label>Source URL (optional, HTTPS only)<input type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://university.edu/admissions"/></label>
                <label>Approved source content<textarea required minLength={40} maxLength={100000} rows={12} value={content} onChange={(event) => setContent(event.target.value)} placeholder="Paste reviewed university information. It will be chunked and indexed."/></label>
                <button className="se-staff-primary" disabled={busy || !canCounsel}>Chunk, embed and index source</button>
                <small>Remote URL crawling is intentionally disabled. Staff must paste content they are authorized to publish.</small>
              </form>
            </section>
            <section className="se-staff-panel">
              <div className="se-staff-panel-head"><div><h2>Indexed sources</h2><p>Versioned by title and content hash</p></div></div>
              {sources.map((source) => <div className="se-staff-source" key={source.id}><div><strong>{source.title}</strong><small>{titleCase(source.sourceType)} · Version {source.version} · {source._count.chunks} chunks</small></div><span className="se-staff-status">{titleCase(source.status)}</span></div>)}
            </section>
          </div> : null}

          {tab === 'queue' ? <section className="se-staff-panel">
            <div className="se-staff-panel-head"><div><h2>Admissions counsellor queue</h2><p>Claim a request before contacting the student. AI does not make admissions decisions.</p></div><span className="se-staff-count">{queue.length} OPEN</span></div>
            {queue.map((item) => <article className="se-escalation" key={item.id}>
              <div className="se-escalation-top"><div><strong>{item.inquiry.fullName}</strong><small>{item.inquiry.email}{item.inquiry.phone ? ' · ' + item.inquiry.phone : ''}</small></div><span className="se-staff-status">{titleCase(item.status)}</span></div>
              <div className="se-escalation-meta"><span>{item.inquiry.programmeCode || 'No programme selected'}</span><span>{item.priority} priority</span><span>{item.assignedTo ? 'Assigned to ' + item.assignedTo.user.displayName : 'Unassigned'}</span></div>
              <p className="se-escalation-question">{item.inquiry.question}</p>
              <details><summary>View recent chat</summary><div className="se-transcript">{item.inquiry.conversation.messages.map((message,index) => <div key={message.role + index}><b>{titleCase(message.role)}</b><p>{message.content}</p></div>)}</div></details>
              <div className="se-escalation-actions">
                {item.status === 'QUEUED' ? <button disabled={busy} onClick={() => void claim(item)}>Claim request</button> : null}
                {item.status === 'CLAIMED' && (item.assignedTo?.user.email === membership?.user.email || membership?.role === 'INSTITUTION_ADMIN')
                  ? <button className="se-staff-primary" disabled={busy} onClick={() => void resolve(item)}>Mark resolved</button> : null}
              </div>
            </article>)}
            {!queue.length ? <div className="se-staff-empty">The queue is clear. New student requests will appear here.</div> : null}
          </section> : null}
          <footer className="se-staff-footer">EDMO University OS · Student engagement · Demo institution only</footer>
        </div>
      </section>
    </main>
  );
}
