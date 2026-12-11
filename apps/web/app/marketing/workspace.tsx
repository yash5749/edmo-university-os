'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowUpRight, Check, CircleAlert, CircleCheck, CircleX, Layers3, LayoutDashboard, Sparkles, Users } from 'lucide-react';
import { apiFetch, loadStaffContext } from '@/lib/api';

type Membership = {
  id: string;
  role: string;
  user: { displayName: string; email: string };
};
type DemoContext = {
  institution: { id: string; name: string; slug: string };
  memberships: Membership[];
};
type Prospect = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  source: string;
  stage: string;
  interestedProgramCodes: string[];
  consents: { id: string; status: string; purpose: string; channel: string }[];
};
type Segment = {
  id: string;
  name: string;
  description?: string | null;
  previewCount: number;
};
type Campaign = {
  id: string;
  code: string;
  name: string;
  objective: string;
  status: string;
  primaryChannel: string;
  segment: { id: string; name: string };
  messages: { id: string; subject?: string | null; bodyText?: string | null; status: string }[];
  approvals: { id: string; status: string; decisionReason?: string | null }[];
  _count: { audienceMembers: number; events: number };
};
type Approval = {
  id: string;
  status: string;
  requestedAt: string;
  requestedBy: { user: { displayName: string; email: string } };
  campaign: Campaign;
};
type Dashboard = {
  prospects: number;
  newProspects: number;
  campaigns: number;
  pendingApprovals: number;
  suppressedRecipients: number;
  eventCounts: Record<string, number>;
};
type AudiencePreview = {
  total: number;
  eligible: number;
  suppressed: number;
  truncated?: boolean;
  members: {
    id: string;
    status: string;
    suppressionReason?: string | null;
    prospect: { firstName: string; lastName: string; email: string };
  }[];
};
type AgentRunTask = {
  id: string;
  sequence: number;
  agentName: string;
  title: string;
  description: string;
  toolName: string;
  status: string;
  requiresApproval: boolean;
  output?: unknown;
  errorMessage?: string | null;
};
type AgentResearchSource = {
  title: string;
  url: string;
  snippet: string;
  publishedDate?: string | null;
  retrievedAt?: string;
};
type AgentRunResult = {
  summary?: string;
  strategy?: string;
  marketSources?: AgentResearchSource[];
  researchFindings?: Array<{ claim: string; sourceTitle: string; sourceUrl: string; evidence: string }>;
  emailDraft?: { subject: string; bodyText: string };
  campaignProposal?: { name: string; objective: string; campaignType: string; primaryChannel: string };
  campaignDraft?: { campaign?: { id: string; name: string; status: string }; message?: { subject: string; status: string } };
  approval?: string;
};
type AgentRun = {
  id: string;
  objective: string;
  requestedByMembershipId: string;
  requestedBy?: { user?: { displayName?: string } };
  status: string;
  createdAt?: string;
  errorMessage?: string | null;
  tasks?: AgentRunTask[];
  approvals?: Array<{ id: string; status: string; actionSummary: string }>;
  result?: AgentRunResult | null;
};

type Metrics = {
  campaign: Campaign;
  audience: {
    total: number;
    selected: number;
    contacted: number;
    suppressed: number;
    failed: number;
    suppressionReasons: Record<string, number>;
  };
  events: Record<string, number>;
  rates: {
    openRate: number;
    clickRate: number;
    bounceRate: number;
    unsubscribeRate: number;
  };
  note: string;
};

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/+$/, '');

function initials(value: string): string {
  return value.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}
function prettyStatus(value: string): string {
  return value.toLowerCase().replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function MarketingWorkspace() {
  const [context, setContext] = useState<DemoContext | null>(null);
  const [membershipId, setMembershipId] = useState('');
  const [tab, setTab] = useState<'overview' | 'prospects' | 'segments' | 'campaigns' | 'approvals'>('overview');
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [prospects, setProspects] = useState<Prospect[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [agentRuns, setAgentRuns] = useState<AgentRun[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState('');
  const [audience, setAudience] = useState<AudiencePreview | null>(null);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [prospectQuery, setProspectQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyKey, setBusyKey] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [prospectForm, setProspectForm] = useState({
    firstName: '', lastName: '', email: '', source: 'WEBSITE',
  });
  const [segmentName, setSegmentName] = useState('Fall 2027 Computer Science interested');
  const [campaignForm, setCampaignForm] = useState({
    name: 'Fall 2027 Computer Science awareness',
    objective: 'Introduce prospective students to the Computer Science programme, highlight the learning areas, and explain how to explore the application process.',
    campaignType: 'PROGRAM_AWARENESS',
    audienceSegmentId: '',
  });
  const [agentPrompt, setAgentPrompt] = useState('Research the US undergraduate Computer Science market for Fall 2027, compare university programme positioning, analyse our existing audience and prepare a source-backed email campaign proposal.');
  const [activeAgentRun, setActiveAgentRun] = useState<AgentRun | null>(null);

  const selectedMember = useMemo(
    () => context?.memberships.find((item) => item.id === membershipId) ?? null,
    [context, membershipId],
  );
  const canManage = selectedMember?.role === 'INSTITUTION_ADMIN' || selectedMember?.role === 'MARKETING_MANAGER';

  const api = useCallback(async <T,>(
    path: string,
    method = 'GET',
    body?: unknown,
    useContext = true,
    extraHeaders: Record<string, string> = {},
  ): Promise<T> => {
    const headers: Record<string, string> = { 'content-type': 'application/json', ...extraHeaders };
    if (useContext && context && membershipId) {
      headers['x-institution-id'] = context.institution.id;
      headers['x-membership-id'] = membershipId;
    }
    const response = await apiFetch(API_BASE + path, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: 'no-store',
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(
        typeof payload.message === 'string'
          ? payload.message
          : Array.isArray(payload.message)
            ? payload.message.join(', ')
            : 'Request failed with HTTP ' + response.status,
      );
    }
    return payload as T;
  }, [context, membershipId]);

  const refresh = useCallback(async (institutionId: string, memberId: string) => {
    const h = {
      'x-institution-id': institutionId,
      'x-membership-id': memberId,
    };
    const call = async <T,>(path: string): Promise<T> => {
      const response = await apiFetch(API_BASE + path, { headers: h, cache: 'no-store' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Failed to load ' + path);
      return payload as T;
    };
    const [dash, people, segmentRows, campaignRows, approvalRows, agentRows] = await Promise.all([
      call<Dashboard>('/marketing/dashboard'),
      call<Prospect[]>('/marketing/prospects'),
      call<Segment[]>('/marketing/segments'),
      call<Campaign[]>('/marketing/campaigns'),
      call<Approval[]>('/marketing/approvals'),
      call<AgentRun[]>('/agent-runs'),
    ]);
    setDashboard(dash);
    setProspects(people);
    setSegments(segmentRows);
    setCampaigns(campaignRows);
    setApprovals(approvalRows);
    setAgentRuns(agentRows);
    setCampaignForm((current) => ({
      ...current,
      audienceSegmentId: current.audienceSegmentId || segmentRows[0]?.id || '',
    }));
    setSelectedCampaignId((current) => (
      campaignRows.some((row) => row.id === current) ? current : campaignRows[0]?.id || ''
    ));
  }, []);

  const refreshSelected = useCallback(async () => {
    if (!context || !membershipId) return;
    await refresh(context.institution.id, membershipId);
  }, [context, membershipId, refresh]);

  useEffect(() => {
    let cancelled = false;
    async function initialize() {
      try {
        const demo = await loadStaffContext<DemoContext>('/marketing/demo-context');
        if (cancelled) return;
        setContext(demo);
        const preferred = demo.memberships.find((item) => item.role === 'MARKETING_MANAGER')
          ?? demo.memberships[0];
        if (preferred) {
          setMembershipId(preferred.id);
          await refresh(demo.institution.id, preferred.id);
        }
      } catch (reason) {
        if (!cancelled) setError(reason instanceof Error ? reason.message : 'API is unavailable.');
      }
    }
    void initialize();
    return () => { cancelled = true; };
  }, [refresh]);

  useEffect(() => {
    if (!context || !membershipId) return;
    setBusy(true);
    refresh(context.institution.id, membershipId)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Refresh failed.'))
      .finally(() => setBusy(false));
  }, [context, membershipId, refresh]);

  useEffect(() => {
    if (!activeAgentRun?.id || ['COMPLETED', 'FAILED', 'CANCELLED'].includes(activeAgentRun.status)) return;
    const runId = activeAgentRun.id;
    const timer = window.setInterval(() => {
      void api<AgentRun>('/agent-runs/' + runId)
        .then((run) => {
          setActiveAgentRun(run);
          setAgentRuns((current) => [run, ...current.filter((item) => item.id !== run.id)]);
        })
        .catch((reason: unknown) => {
          setError(reason instanceof Error ? reason.message : 'Could not refresh agent execution.');
        });
    }, 1800);
    return () => window.clearInterval(timer);
  }, [activeAgentRun?.id, activeAgentRun?.status, api]);

  async function runAction(key: string, action: () => Promise<unknown>, success: string) {
    setBusyKey(key);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(success);
      if (context && membershipId) await refresh(context.institution.id, membershipId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Operation failed.');
    } finally {
      setBusyKey('');
    }
  }

  async function createProspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAction('create-prospect', () => api('/marketing/prospects', 'POST', prospectForm), 'Prospect created.');
    setProspectForm({ firstName: '', lastName: '', email: '', source: 'WEBSITE' });
  }

  async function createSegment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAction('create-segment', async () => {
      const created = await api<Segment>('/marketing/segments', 'POST', {
        name: segmentName,
        description: 'Prospects interested in the Fall 2027 Computer Science programme.',
        programCodes: ['BS-CS'],
        stages: ['NEW', 'INQUIRY', 'ENGAGED'],
      });
      setCampaignForm((current) => ({ ...current, audienceSegmentId: created.id }));
      return created;
    }, 'Audience segment created.');
  }

  async function createCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAction('create-campaign', async () => {
      const created = await api<Campaign>('/marketing/campaigns', 'POST', campaignForm);
      setSelectedCampaignId(created.id);
      return created;
    }, 'Campaign draft created.');
  }

  async function consent(prospect: Prospect, status: 'GRANTED' | 'REVOKED') {
    await runAction('consent-' + prospect.id, () => api('/marketing/consent', 'POST', {
      prospectId: prospect.id,
      status,
      eventKey: 'ui-' + crypto.randomUUID(),
      source: 'STAFF_MARKETING_WORKSPACE',
      noticeVersion: 'marketing-preferences-v1',
    }), status === 'GRANTED' ? 'Marketing consent recorded.' : 'Marketing consent revoked.');
  }

  async function previewAudience(campaignId: string) {
    setBusyKey('audience');
    setError('');
    try {
      const result = await api<AudiencePreview>('/marketing/campaigns/' + campaignId + '/audience');
      setAudience(result);
      setNotice('Audience preview refreshed with latest consent state.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Audience preview failed.');
    } finally {
      setBusyKey('');
    }
  }

  async function viewMetrics(campaignId: string) {
    setBusyKey('metrics');
    setError('');
    try {
      setMetrics(await api<Metrics>('/marketing/campaigns/' + campaignId + '/metrics'));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Metrics unavailable.');
    } finally {
      setBusyKey('');
    }
  }

  async function review(approval: Approval, decision: 'APPROVE' | 'REJECT') {
    await runAction('approval-' + approval.id, () => api(
      '/marketing/approvals/' + approval.id + '/review',
      'POST',
      { decision, reason: decision === 'APPROVE' ? 'Approved from the marketing operations workspace.' : 'Returned for revisions.' },
    ), decision === 'APPROVE' ? 'Campaign approved.' : 'Campaign returned to draft.');
  }

  async function startMarketingAgent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!agentPrompt.trim() || !context || !membershipId) return;
    setBusyKey('agent-run');
    setError('');
    setNotice('');
    setActiveAgentRun(null);
    try {
      const created = await api<AgentRun>(
        '/agent-runs',
        'POST',
        { objective: agentPrompt.trim(), autonomyLevel: 'SUPERVISED' },
        true,
        { 'Idempotency-Key': 'marketing-ui-' + crypto.randomUUID() },
      );
      setActiveAgentRun(created);
      setAgentRuns((current) => [created, ...current.filter((item) => item.id !== created.id)]);
      setNotice('Agent run queued. It will research the market, analyse the university audience and prepare a proposal.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not start the marketing agent.');
    } finally {
      setBusyKey('');
    }
  }

  async function openAgentRun(runId: string) {
    setBusyKey('open-agent-' + runId);
    setError('');
    try {
      const run = await api<AgentRun>('/agent-runs/' + runId);
      setActiveAgentRun(run);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not open the saved agent run.');
    } finally {
      setBusyKey('');
    }
  }

  async function reviewAgentProposal(decision: 'APPROVE' | 'REJECT') {
    if (!activeAgentRun) return;
    await runAction(
      'agent-approval',
      async () => {
        const response = await api(
          '/agent-runs/' + activeAgentRun.id + '/approval',
          'POST',
          {
            decision,
            reason: decision === 'APPROVE'
              ? 'Approved the researched campaign and email draft.'
              : 'Rejected the researched campaign proposal.',
          },
        );
        return response;
      },
      decision === 'APPROVE'
        ? 'Agent proposal approved. The worker is saving the campaign and email as drafts.'
        : 'Agent proposal rejected. No campaign will be created.',
    );
    try {
      const latest = await api<AgentRun>('/agent-runs/' + activeAgentRun.id);
      setActiveAgentRun(latest);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not refresh the reviewed agent run.');
    }
  }

  const selectedCampaign = campaigns.find((campaign) => campaign.id === selectedCampaignId) ?? null;
  const sectionMeta = {
    overview: {
      eyebrow: 'WORKSPACE OVERVIEW',
      title: 'Marketing overview',
      description: 'A clear view of prospect growth, campaign activity and the controls protecting your audience.',
    },
    prospects: {
      eyebrow: 'AUDIENCE MANAGEMENT',
      title: 'Prospect CRM',
      description: 'Review institution-scoped contacts, programme interests and marketing permissions.',
    },
    segments: {
      eyebrow: 'AUDIENCE MANAGEMENT',
      title: 'Audience segments',
      description: 'Create reusable audience rules and inspect how many prospects match each segment.',
    },
    campaigns: {
      eyebrow: 'CAMPAIGN OPERATIONS',
      title: 'Campaign studio',
      description: 'Research the market, prepare campaign drafts and move them through human review.',
    },
    approvals: {
      eyebrow: 'GOVERNANCE',
      title: 'Approval inbox',
      description: 'Review campaign requests independently before any simulated delivery takes place.',
    },
  } as const;
  const activeSection = sectionMeta[tab];

  return (
    <main className={'mk-shell mk-view-' + tab}>
      <aside className="mk-sidebar">
        <a className="mk-brand" href="/"><span className="mk-brand-mark">E</span><span>edmo<span className="mk-dot">.</span><small>UNIVERSITY OS</small></span></a>
        <div className="mk-tenant"><span className="mk-tenant-avatar">N</span><span><strong>{context?.institution.name ?? 'Northstar University'}</strong><small>Demo institution</small></span></div>
        <div className="mk-nav-label">WORKSPACE</div>
        <a className="mk-nav-item" href="/"><LayoutDashboard className="mk-nav-icon" size={17} strokeWidth={1.8} />Overview</a>
        <div className="mk-nav-label">MARKETING</div>
        {([
          { id: 'overview', label: 'Overview', icon: LayoutDashboard },
          { id: 'prospects', label: 'Prospect CRM', icon: Users },
          { id: 'segments', label: 'Audience segments', icon: Layers3 },
          { id: 'campaigns', label: 'Campaign studio', icon: Sparkles },
          { id: 'approvals', label: 'Approval inbox', icon: Check },
        ] as const).map(({ id, label, icon: Icon }) => (
          <button key={id} className={'mk-nav-item mk-nav-button ' + (tab === id ? 'active' : '')} onClick={() => setTab(id)}>
            <Icon className="mk-nav-icon" size={17} strokeWidth={1.8} />{label}
            {id === 'approvals' && approvals.length > 0 ? <b>{approvals.length}</b> : null}
          </button>
        ))}
        <div className="mk-sidebar-bottom">
          <span className="mk-env"><i />SIMULATED DELIVERY</span>
          <small>Fictional data only · Prototype</small>
        </div>
      </aside>

      <section className="mk-main">
        <header className="mk-topbar">
          <div className="mk-breadcrumb">Workspace <span>/</span> Marketing operations</div>
          <div className="mk-top-actions">
            <span className="mk-cycle"><i />Fall 2027 cycle</span>
            <label className="mk-role-select"><span>Acting as</span>
              <select value={membershipId} onChange={(event) => setMembershipId(event.target.value)}>
                {context?.memberships.map((member) => (
                  <option value={member.id} key={member.id}>{member.user.displayName} · {prettyStatus(member.role)}</option>
                ))}
              </select>
            </label>
          </div>
        </header>

        <div className="mk-content">
          <div className="mk-title-row">
            <div>
              <div className="mk-eyebrow">NORTHSTAR UNIVERSITY / {activeSection.eyebrow}</div>
              <h1>{activeSection.title}</h1>
              <p>{activeSection.description}</p>
            </div>
            <div className="mk-title-actions">
              <button className="mk-primary-button mk-header-cta" type="button" onClick={() => setTab('campaigns')}>
                <Sparkles size={15}/> Open AI Copilot
              </button>
              <span className="mk-staff-chip">{selectedMember ? initials(selectedMember.user.displayName) : '—'}</span>
              <div><strong>{selectedMember?.user.displayName ?? 'Loading staff'}</strong><small>{prettyStatus(selectedMember?.role ?? 'DEMO')}</small></div>
            </div>
          </div>

          {error ? <div className="mk-alert error" role="alert">{error}</div> : null}
          {notice ? <div className="mk-alert success" role="status">{notice}</div> : null}
          {busy && !dashboard ? <div className="mk-loading">Connecting to the marketing operations API…</div> : null}

          {tab === 'overview' ? (
            <section className="mk-stat-grid">
              <article className="mk-stat"><span>Prospects in CRM</span><strong>{dashboard?.prospects ?? '—'}</strong><small>{dashboard?.newProspects ?? '—'} new prospects</small></article>
              <article className="mk-stat"><span>Campaigns</span><strong>{dashboard?.campaigns ?? '—'}</strong><small>Drafts and active records</small></article>
              <article className="mk-stat"><span>Pending approvals</span><strong>{dashboard?.pendingApprovals ?? '—'}</strong><small>Require independent review</small></article>
              <article className="mk-stat"><span>Suppressed recipients</span><strong>{dashboard?.suppressedRecipients ?? '—'}</strong><small>Not eligible for marketing email</small></article>
            </section>
          ) : null}

          {tab === 'overview' ? (
            <div className="mk-grid">
              <section className="mk-panel">
                <div className="mk-panel-head"><div><h2>Campaign activity</h2><p>Recorded events, not provider analytics</p></div><span className="mk-pill">EVENT DATA</span></div>
                <div className="mk-event-grid">
                  {['SENT', 'DELIVERED', 'OPENED', 'CLICKED', 'BOUNCED', 'UNSUBSCRIBED'].map((kind) => (
                    <div key={kind}><small>{prettyStatus(kind)}</small><strong>{dashboard?.eventCounts?.[kind] ?? 0}</strong></div>
                  ))}
                </div>
                <p className="mk-footnote">All events shown are stored in the campaign event table. Simulated sends never contact external recipients.</p>
              </section>
              <section className="mk-panel">
                <div className="mk-panel-head"><div><h2>Recent campaigns</h2><p>Drafts, approvals and delivery status</p></div><button className="mk-text-button" onClick={() => setTab('campaigns')}>Open studio <ArrowUpRight size={14}/></button></div>
                <div className="mk-list">
                  {campaigns.slice(0, 4).map((campaign) => (
                    <button className="mk-list-row clickable" key={campaign.id} onClick={() => { setSelectedCampaignId(campaign.id); setTab('campaigns'); }}>
                      <span className="mk-row-icon campaign"><Sparkles size={16}/></span><span className="mk-row-main"><strong>{campaign.name}</strong><small>{campaign.segment.name} · {campaign.primaryChannel}</small></span><span className={'mk-status ' + campaign.status.toLowerCase()}>{prettyStatus(campaign.status)}</span>
                    </button>
                  ))}
                  {campaigns.length === 0 ? <div className="mk-empty">No campaigns yet. Create a draft in Campaign Studio.</div> : null}
                </div>
              </section>
              <section className="mk-panel">
                <div className="mk-panel-head"><div><h2>Consent is an eligibility rule</h2><p>Latest channel and purpose-specific decision wins</p></div><span className="mk-pill green">ENFORCED</span></div>
                <div className="mk-policy-list">
                  <div><span className="mk-check"><CircleCheck size={15}/></span><span><strong>Granted</strong><small>Eligible for marketing email when latest record is GRANTED.</small></span></div>
                  <div><span className="mk-cross"><CircleX size={15}/></span><span><strong>Denied or revoked</strong><small>Excluded from the audience and suppressed at delivery time.</small></span></div>
                  <div><span className="mk-warn"><CircleAlert size={15}/></span><span><strong>No consent record</strong><small>Suppressed by default. No implicit consent is inferred.</small></span></div>
                </div>
              </section>
              <section className="mk-panel">
                <div className="mk-panel-head"><div><h2>Approval workflow</h2><p>Requester and reviewer must be different people</p></div><span className="mk-pill amber">{approvals.length} PENDING</span></div>
                <div className="mk-list">
                  {approvals.slice(0, 3).map((approval) => (
                    <div className="mk-list-row" key={approval.id}>
                      <span className="mk-row-icon approval"><CircleAlert size={16}/></span><span className="mk-row-main"><strong>{approval.campaign.name}</strong><small>Requested by {approval.requestedBy.user.displayName}</small></span>
                      <button className="mk-small-button" onClick={() => setTab('approvals')}>Review</button>
                    </div>
                  ))}
                  {approvals.length === 0 ? <div className="mk-empty">No campaign approvals waiting for review.</div> : null}
                </div>
              </section>
            </div>
          ) : null}

          {tab === 'prospects' ? (
            <div className="mk-grid">
              <section className="mk-panel mk-prospect-list-panel">
                <div className="mk-panel-head"><div><h2>Prospect CRM</h2><p>Institution-scoped contacts and programme interests</p></div><span className="mk-pill">{prospects.length} RECORDS</span></div>
                <div className="mk-filter-row"><input value={prospectQuery} onChange={(event) => setProspectQuery(event.target.value)} placeholder="Search name or email" /><button onClick={() => {
                  if (!context || !membershipId) return;
                  setBusyKey('search');
                  apiFetch(API_BASE + '/marketing/prospects?q=' + encodeURIComponent(prospectQuery), {
                    headers: { 'x-institution-id': context.institution.id, 'x-membership-id': membershipId },
                  }).then((response) => response.json()).then((rows: Prospect[]) => setProspects(rows)).catch((reason: Error) => setError(reason.message)).finally(() => setBusyKey(''));
                }}>Search</button></div>
                <div className="mk-table-wrap"><table className="mk-table"><thead><tr><th>Prospect</th><th>Stage</th><th>Source</th><th>Programme interest</th><th>Marketing email</th><th>Preference</th></tr></thead><tbody>
                  {prospects.map((prospect) => {
                    const marketing = prospect.consents.find((item) => item.channel === 'EMAIL' && item.purpose === 'MARKETING');
                    return <tr key={prospect.id}><td><strong>{prospect.firstName} {prospect.lastName}</strong><small>{prospect.email}</small></td><td>{prettyStatus(prospect.stage)}</td><td>{prettyStatus(prospect.source)}</td><td>{prospect.interestedProgramCodes.join(', ') || '—'}</td><td><span className={'mk-status ' + (marketing?.status.toLowerCase() ?? 'missing')}>{prettyStatus(marketing?.status ?? 'MISSING')}</span></td><td>
                      {canManage ? <button className="mk-small-button" onClick={() => void consent(prospect, marketing?.status === 'GRANTED' ? 'REVOKED' : 'GRANTED')}>{marketing?.status === 'GRANTED' ? 'Revoke' : 'Grant'}</button> : <span className="mk-muted">View only</span>}
                    </td></tr>;
                  })}
                </tbody></table></div>
              </section>
              <section className="mk-panel">
                <div className="mk-panel-head"><div><h2>Add prospect</h2><p>Create a synthetic CRM record</p></div></div>
                <form className="mk-form" onSubmit={createProspect}>
                  <div className="mk-two-inputs"><input required placeholder="First name" value={prospectForm.firstName} onChange={(event) => setProspectForm({ ...prospectForm, firstName: event.target.value })}/><input required placeholder="Last name" value={prospectForm.lastName} onChange={(event) => setProspectForm({ ...prospectForm, lastName: event.target.value })}/></div>
                  <input required type="email" placeholder="Email address" value={prospectForm.email} onChange={(event) => setProspectForm({ ...prospectForm, email: event.target.value })}/>
                  <select value={prospectForm.source} onChange={(event) => setProspectForm({ ...prospectForm, source: event.target.value })}>
                    {['WEBSITE', 'EVENT', 'SOCIAL_MEDIA', 'REFERRAL', 'ORGANIC_SEARCH', 'OTHER'].map((value) => <option key={value} value={value}>{prettyStatus(value)}</option>)}
                  </select>
                  <button className="mk-primary-button" disabled={!canManage || busyKey === 'create-prospect'}>Add to CRM</button>
                  <small className="mk-muted">Adding a prospect does not grant marketing consent.</small>
                </form>
              </section>
            </div>
          ) : null}

          {tab === 'segments' ? (
            <div className="mk-grid">
              <section className="mk-panel">
                <div className="mk-panel-head"><div><h2>Audience segments</h2><p>Validated rules for institution-owned prospects</p></div></div>
                <form className="mk-form" onSubmit={createSegment}>
                  <label>Segment name<input required value={segmentName} onChange={(event) => setSegmentName(event.target.value)}/></label>
                  <div className="mk-rule-box"><strong>Current rule</strong><span>Programme interest includes BS-CS</span><span>Stage is NEW, INQUIRY or ENGAGED</span></div>
                  <button className="mk-primary-button" disabled={!canManage || busyKey === 'create-segment'}>Create segment</button>
                </form>
              </section>
              <section className="mk-panel mk-segments-list-panel">
                <div className="mk-panel-head"><div><h2>Saved segments</h2><p>Counts update against the current CRM records</p></div></div>
                <div className="mk-list">
                  {segments.map((segment) => (
                    <div className="mk-list-row" key={segment.id}>
                      <span className="mk-row-icon segment"><Layers3 size={16}/></span><span className="mk-row-main"><strong>{segment.name}</strong><small>{segment.description || 'Dynamic audience definition'}</small></span><span className="mk-count">{segment.previewCount} matches</span>
                      <button className="mk-small-button" onClick={() => void runAction('segment-preview', async () => {
                        const result = await api('/marketing/segments/' + segment.id + '/preview');
                        setNotice(JSON.stringify(result));
                      }, 'Segment preview loaded.')}>Preview</button>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          ) : null}

          {tab === 'campaigns' ? (
            <div className="mk-grid mk-campaign-workspace">
              <section className="mk-panel mk-span-2 mk-copilot-panel">
                <div className="mk-panel-head">
                  <div>
                    <h2>AI Marketing Copilot</h2>
                    <p>Research the external market, analyse university data and prepare a campaign proposal.</p>
                  </div>
                  <span className="mk-pill">SUPERVISED AGENT</span>
                </div>
                <form className="mk-form" onSubmit={startMarketingAgent}>
                  <label>
                    Marketing objective
                    <textarea
                      required
                      minLength={20}
                      rows={4}
                      value={agentPrompt}
                      onChange={(event) => setAgentPrompt(event.target.value)}
                      placeholder="Example: Research US undergraduate CS programmes, compare competitor positioning, analyse our Fall 2027 prospect audience and prepare an email campaign."
                    />
                  </label>
                  <div className="mk-panel-head">
                    <small className="mk-muted">The agent can search external sources and read institution-scoped data. Campaign creation requires a different authorised reviewer.</small>
                    <button className="mk-primary-button" disabled={!canManage || busyKey === 'agent-run' || !agentPrompt.trim()}>
                      {busyKey === 'agent-run' ? 'Starting agent…' : 'Run marketing agent'}
                    </button>
                  </div>
                  <small className="mk-muted">Live research requires AI_PROVIDER=openai-compatible, AI_API_KEY, AI_MODEL and TAVILY_API_KEY in the worker environment. Mock mode is deliberately rejected for live agent runs.</small>
                </form>
              </section>

              <div className="mk-agent-layout">
              <section className="mk-panel mk-agent-runs-panel">
                <div className="mk-panel-head">
                  <div>
                    <h2>Recent agent runs</h2>
                    <p>Saved research sessions and pending campaign proposals</p>
                  </div>
                  <span className="mk-pill">{agentRuns.length} RUNS</span>
                </div>
                <div className="mk-list">
                  {agentRuns.slice(0, 8).map((run) => (
                    <button
                      key={run.id}
                      type="button"
                      className={'mk-list-row clickable ' + (activeAgentRun?.id === run.id ? 'selected' : '')}
                      onClick={() => void openAgentRun(run.id)}
                      disabled={busyKey === 'open-agent-' + run.id}
                    >
                      <span className="mk-row-icon approval"><Sparkles size={16}/></span>
                      <span className="mk-row-main">
                        <strong>{run.objective}</strong>
                        <small>{run.requestedBy?.user?.displayName ?? 'Marketing staff'} · {new Date(run.createdAt ?? Date.now()).toLocaleString()}</small>
                      </span>
                      <span className={'mk-status ' + run.status.toLowerCase()}>{prettyStatus(run.status)}</span>
                    </button>
                  ))}
                  {agentRuns.length === 0 ? <div className="mk-empty">No agent runs yet. Submit an objective above to start research.</div> : null}
                </div>
              </section>

              {activeAgentRun ? (
                <section className="mk-panel mk-agent-execution-panel">
                  <div className="mk-panel-head">
                    <div>
                      <h2>Agent execution</h2>
                      <p>{activeAgentRun.objective}</p>
                    </div>
                    <span className={'mk-status ' + activeAgentRun.status.toLowerCase()}>{prettyStatus(activeAgentRun.status)}</span>
                  </div>
                  {activeAgentRun.errorMessage ? <div className="mk-alert error">{activeAgentRun.errorMessage}</div> : null}
                  {activeAgentRun.result?.summary ? <p>{activeAgentRun.result.summary}</p> : null}
                  {activeAgentRun.tasks?.length ? (
                    <div className="mk-list">
                      {activeAgentRun.tasks.map((task) => (
                        <div className="mk-list-row" key={task.id}>
                          <span className="mk-row-icon approval"><Sparkles size={16}/></span>
                          <span className="mk-row-main">
                            <strong>{task.title}</strong>
                            <small>{task.agentName} · {task.toolName}</small>
                            <small>{task.description}</small>
                          </span>
                          <span className={'mk-status ' + task.status.toLowerCase()}>{prettyStatus(task.status)}</span>
                        </div>
                      ))}
                    </div>
                  ) : <div className="mk-loading">Waiting for the worker to plan the research tasks…</div>}

                  {activeAgentRun.result?.strategy ? (
                    <div className="mk-message-preview">
                      <small>PROPOSED CAMPAIGN STRATEGY</small>
                      <p>{activeAgentRun.result.strategy}</p>
                    </div>
                  ) : null}

                  {activeAgentRun.result?.researchFindings?.length ? (
                    <div className="mk-list">
                      <div className="mk-panel-head"><h3>Market research findings</h3><span className="mk-pill">{activeAgentRun.result.researchFindings.length} CITED</span></div>
                      {activeAgentRun.result.researchFindings.map((finding, index) => (
                        <article className="mk-list-row" key={finding.sourceUrl + index}>
                          <span className="mk-row-main">
                            <strong>{finding.claim}</strong>
                            <small>{finding.evidence}</small>
                            <a href={finding.sourceUrl} target="_blank" rel="noreferrer" className="mk-text-button">{finding.sourceTitle} <ArrowUpRight size={13}/></a>
                          </span>
                        </article>
                      ))}
                    </div>
                  ) : null}

                  {activeAgentRun.result?.emailDraft ? (
                    <div className="mk-message-preview">
                      <small>PROPOSED EMAIL · NOT SENT</small>
                      <strong>{activeAgentRun.result.emailDraft.subject}</strong>
                      <p>{activeAgentRun.result.emailDraft.bodyText}</p>
                    </div>
                  ) : null}

                  {activeAgentRun.status === 'WAITING_FOR_APPROVAL' ? (
                    <div className="mk-panel">
                      <div className="mk-panel-head">
                        <div><h3>Human approval required</h3><p>{activeAgentRun.approvals?.[0]?.actionSummary ?? 'Review the researched campaign proposal before creating drafts.'}</p></div>
                        <span className="mk-pill amber">PENDING</span>
                      </div>
                      {selectedMember?.id === activeAgentRun.requestedByMembershipId ? (
                        <div className="mk-alert">The requester cannot approve their own proposal. Switch to the Northstar Admin account in the Acting as selector, or sign in as a different authorised reviewer.</div>
                      ) : (
                        <div className="mk-review-actions">
                          <button disabled={!canManage || !!busyKey} onClick={() => void reviewAgentProposal('REJECT')}>Reject proposal</button>
                          <button className="mk-primary-button" disabled={!canManage || !!busyKey} onClick={() => void reviewAgentProposal('APPROVE')}>Approve and create drafts</button>
                        </div>
                      )}
                    </div>
                  ) : null}

                  {activeAgentRun.status === 'COMPLETED' ? (
                    <div className="mk-alert success">
                      Agent workflow completed. Approval: {activeAgentRun.result?.approval ?? '—'}.
                      {activeAgentRun.result?.campaignDraft?.campaign ? (
                        <span> Campaign created: {activeAgentRun.result.campaignDraft.campaign.name} ({activeAgentRun.result.campaignDraft.campaign.status}). The email remains a draft; no recipient was contacted.</span>
                      ) : <span> No campaign was created.</span>}
                    </div>
                  ) : null}
                </section>
              ) : (
                <section className="mk-panel mk-agent-placeholder">
                  <Sparkles size={22}/>
                  <strong>Select a research session</strong>
                  <p>Choose a saved run to inspect its tasks, findings, proposed strategy and approval state.</p>
                </section>
              )}
              </div>

              <div className="mk-campaign-management-grid">
              <section className="mk-panel mk-create-campaign-panel">
                <div className="mk-panel-head"><div><h2>New campaign draft</h2><p>Email only · no external delivery</p></div><span className="mk-pill">DRAFT</span></div>
                <form className="mk-form" onSubmit={createCampaign}>
                  <label>Campaign name<input required value={campaignForm.name} onChange={(event) => setCampaignForm({ ...campaignForm, name: event.target.value })}/></label>
                  <label>Objective<textarea required minLength={20} rows={3} value={campaignForm.objective} onChange={(event) => setCampaignForm({ ...campaignForm, objective: event.target.value })}/></label>
                  <label>Campaign type<select value={campaignForm.campaignType} onChange={(event) => setCampaignForm({ ...campaignForm, campaignType: event.target.value })}>{['PROGRAM_AWARENESS', 'LEAD_NURTURE', 'EVENT_PROMOTION', 'APPLICATION_CONVERSION', 'YIELD', 'OTHER'].map((value) => <option key={value}>{value}</option>)}</select></label>
                  <label>Audience segment<select required value={campaignForm.audienceSegmentId} onChange={(event) => setCampaignForm({ ...campaignForm, audienceSegmentId: event.target.value })}>{segments.map((segment) => <option key={segment.id} value={segment.id}>{segment.name}</option>)}</select></label>
                  <button className="mk-primary-button" disabled={!canManage || !segments.length || busyKey === 'create-campaign'}>Create campaign draft</button>
                </form>
              </section>
              <section className="mk-panel mk-studio-panel">
                <div className="mk-panel-head"><div><h2>Campaign studio</h2><p>Generate, preview, request approval, simulate and measure</p></div><span className="mk-pill amber">SIMULATED</span></div>
                <div className="mk-campaign-list">
                  {campaigns.map((campaign) => (
                    <button key={campaign.id} className={'mk-campaign-card ' + (selectedCampaignId === campaign.id ? 'selected' : '')} onClick={() => setSelectedCampaignId(campaign.id)}>
                      <span className="mk-row-icon campaign"><Sparkles size={16}/></span><span className="mk-row-main"><strong>{campaign.name}</strong><small>{campaign.segment.name} · {campaign.primaryChannel}</small></span><span className={'mk-status ' + campaign.status.toLowerCase()}>{prettyStatus(campaign.status)}</span>
                    </button>
                  ))}
                </div>
                {selectedCampaign ? (
                  <div className="mk-selected-campaign">
                    <div className="mk-selected-head"><div><strong>{selectedCampaign.name}</strong><small>{selectedCampaign.code} · {prettyStatus(selectedCampaign.status)}</small></div><span className="mk-pill">EMAIL</span></div>
                    <p>{selectedCampaign.objective}</p>
                    <div className="mk-action-grid">
                      <button disabled={!canManage || !['DRAFT', 'PLANNED'].includes(selectedCampaign.status) || !!busyKey} onClick={() => void runAction('generate', () => api('/marketing/campaigns/' + selectedCampaign.id + '/generate-content', 'POST'), 'AI email draft saved.')}>Generate email content</button>
                      <button disabled={!!busyKey} onClick={() => void previewAudience(selectedCampaign.id)}>Preview consented audience</button>
                      <button disabled={!canManage || !['DRAFT', 'PLANNED'].includes(selectedCampaign.status) || !!busyKey} onClick={() => void runAction('request-approval', () => api('/marketing/campaigns/' + selectedCampaign.id + '/request-approval', 'POST'), 'Campaign submitted for independent approval.')}>Request approval</button>
                      <button disabled={!canManage || selectedCampaign.status !== 'APPROVED' || !!busyKey} onClick={() => void runAction('delivery', () => api('/marketing/campaigns/' + selectedCampaign.id + '/simulate-delivery', 'POST'), 'Simulated delivery completed. No emails sent.')}>Simulate delivery</button>
                      <button disabled={!!busyKey} onClick={() => void viewMetrics(selectedCampaign.id)}>View metrics</button>
                    </div>
                    {audience ? <div className="mk-audience-summary"><strong>Audience</strong><span>{audience.total} matched</span><span>{audience.eligible} consented</span><span>{audience.suppressed} suppressed</span>{audience.truncated ? <span>First 500 only</span> : null}</div> : null}
                    {audience?.members?.length ? <div className="mk-table-wrap"><table className="mk-table"><thead><tr><th>Recipient</th><th>Eligibility</th><th>Reason</th></tr></thead><tbody>{audience.members.map((member) => <tr key={member.id}><td>{member.prospect.firstName} {member.prospect.lastName}<small>{member.prospect.email}</small></td><td>{prettyStatus(member.status)}</td><td>{member.suppressionReason || 'Marketing consent granted'}</td></tr>)}</tbody></table></div> : null}
                    {selectedCampaign.messages.length ? <div className="mk-message-preview"><small>EMAIL DRAFT</small><strong>{selectedCampaign.messages[0].subject}</strong><p>{selectedCampaign.messages[0].bodyText}</p></div> : <div className="mk-empty">No content yet. Generate an email draft to begin approval.</div>}
                    {metrics ? <div className="mk-metrics-grid">
                      <div><small>Delivered</small><strong>{metrics.events.DELIVERED ?? 0}</strong></div>
                      <div><small>Open rate</small><strong>{metrics.rates.openRate}%</strong></div>
                      <div><small>Click rate</small><strong>{metrics.rates.clickRate}%</strong></div>
                      <div><small>Unsubscribes</small><strong>{metrics.events.UNSUBSCRIBED ?? 0}</strong></div>
                      <p>{metrics.note}</p>
                    </div> : null}
                    <div className="mk-engagement"><strong>Record simulated engagement</strong><span>For a contacted recipient, test analytics and unsubscribe handling.</span>
                      <div><select id="engagement-prospect">{prospects.map((person) => <option key={person.id} value={person.id}>{person.firstName} {person.lastName}</option>)}</select>
                      <button disabled={!canManage || !!busyKey} onClick={() => {
                        const select = document.getElementById('engagement-prospect') as HTMLSelectElement | null;
                        if (!select) return;
                        void runAction('engagement-open', () => api('/marketing/campaigns/' + selectedCampaign.id + '/engagement', 'POST', {
                          prospectId: select.value, eventType: 'OPENED', idempotencyKey: 'ui-open-' + selectedCampaign.id + '-' + select.value,
                        }), 'Open event recorded.');
                      }}>Record open</button>
                      <button disabled={!canManage || !!busyKey} onClick={() => {
                        const select = document.getElementById('engagement-prospect') as HTMLSelectElement | null;
                        if (!select) return;
                        void runAction('engagement-unsubscribe', () => api('/marketing/campaigns/' + selectedCampaign.id + '/engagement', 'POST', {
                          prospectId: select.value, eventType: 'UNSUBSCRIBED', idempotencyKey: 'ui-unsubscribe-' + selectedCampaign.id + '-' + select.value,
                        }), 'Unsubscribe event and consent revocation recorded.');
                      }}>Unsubscribe</button></div>
                    </div>
                  </div>
                ) : <div className="mk-empty">Create or select a campaign to open the studio.</div>}
              </section>
              </div>
            </div>
          ) : null}

          {tab === 'approvals' ? (
            <section className="mk-panel">
              <div className="mk-panel-head"><div><h2>Campaign approval inbox</h2><p>Review with an identity other than the original requester</p></div><span className="mk-pill amber">{approvals.length} PENDING</span></div>
              {!canManage ? <div className="mk-alert error">The selected membership cannot review marketing approvals.</div> : null}
              <div className="mk-approval-list">
                {approvals.map((approval) => (
                  <article className="mk-approval-card" key={approval.id}>
                    <div className="mk-selected-head"><div><strong>{approval.campaign.name}</strong><small>Requested by {approval.requestedBy.user.displayName} · {new Date(approval.requestedAt).toLocaleString()}</small></div><span className="mk-status pending_approval">Pending review</span></div>
                    <p>{approval.campaign.objective}</p>
                    <div className="mk-message-preview"><strong>{approval.campaign.messages[0]?.subject || 'No subject'}</strong><p>{approval.campaign.messages[0]?.bodyText || 'No content'}</p></div>
                    {selectedMember?.user.email === approval.requestedBy.user.email ? <div className="mk-alert error">You requested this campaign. Switch to a different administrator or marketing manager to review it.</div> : (
                      <div className="mk-review-actions">
                        <button disabled={!canManage || !!busyKey} onClick={() => void review(approval, 'REJECT')}>Return to draft</button>
                        <button className="mk-primary-button" disabled={!canManage || !!busyKey} onClick={() => void review(approval, 'APPROVE')}>Approve campaign</button>
                      </div>
                    )}
                  </article>
                ))}
                {approvals.length === 0 ? <div className="mk-empty">No pending campaign approvals.</div> : null}
              </div>
            </section>
          ) : null}

          <footer className="mk-footer">
            <span>EDMO University OS · Marketing Operations</span>
            <span>Fictional institution · No external messages sent · Consent enforced</span>
          </footer>
        </div>
      </section>
    </main>
  );
}
