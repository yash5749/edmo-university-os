'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { apiFetch, loadStaffContext } from '@/lib/api';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/+$/, '');

type Membership = {
  id: string;
  role: string;
  user: { displayName: string; email: string };
};
type DemoContext = { institution: { id: string; name: string }; memberships: Membership[] };
type Inquiry = {
  id: string;
  fullName: string;
  email: string;
  question: string;
  status: string;
  prospect: { id: string; firstName: string; lastName: string; email: string; interestedProgramCodes: string[] };
};
type Offering = {
  id: string;
  status: string;
  applicationDeadlineAt?: string | null;
  program: { code: string; name: string; degreeLevel: string };
  cycle: { name: string; year: number; term: string; applicationClosesAt?: string | null };
  _count: { requirements: number; applications: number };
};
type ApplicationRow = {
  id: string;
  applicationNumber: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  prospect: { firstName: string; lastName: string; email: string };
  offering: { program: { code: string; name: string }; cycle: { name: string; year: number } };
  _count: { checklistItems: number; documents: number; reviews: number };
};
type ChecklistItem = {
  id: string;
  requirementCode: string;
  requirementName: string;
  requirementType: string;
  isRequired: boolean;
  status: string;
  notes?: string | null;
  receivedDocumentId?: string | null;
  receivedDocument?: { id: string; originalFileName: string; status: string } | null;
  verifiedByMembershipId?: string | null;
};
type DocumentRecord = {
  id: string;
  documentType: string;
  originalFileName: string;
  contentType: string;
  sizeBytes: string;
  status: string;
  checksumSha256?: string | null;
  extractions: { id: string; status: string; provider: string; model: string; confidence?: number | null; extractedData: unknown }[];
};
type Review = {
  id: string;
  status: string;
  roundNumber: number;
  reviewerSummary?: string | null;
  reviewerNotes?: string | null;
  assignedTo?: { user: { displayName: string; email: string } } | null;
};
type Decision = {
  id: string;
  decision: string;
  rationale?: string | null;
  decisionReference: string;
  decidedAt: string;
  decidedBy: { user: { displayName: string; email: string } };
};
type ApplicationDetail = ApplicationRow & {
  id: string;
  status: string;
  submittedAt?: string | null;
  prospect: { id: string; firstName: string; lastName: string; email: string; phone?: string | null };
  checklistItems: ChecklistItem[];
  documents: DocumentRecord[];
  reviews: Review[];
  decisions: Decision[];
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
  errorMessage?: string | null;
};
type AgentRunResult = {
  summary?: string;
  applicationId?: string;
  applicationNumber?: string;
  reviewId?: string;
  readiness?: string;
  attentionItems?: string[];
  recommendedNextSteps?: string[];
  uncertaintyNotes?: string[];
  savedBriefing?: { applicationNumber?: string; reviewId?: string; status?: string };
  approval?: string;
};
type AgentRun = {
  id: string;
  objective: string;
  workflowType: string;
  requestedByMembershipId: string;
  requestedBy?: { user?: { displayName?: string } };
  createdAt: string;
  status: string;
  errorMessage?: string | null;
  tasks?: AgentRunTask[];
  approvals?: Array<{ id: string; status: string; actionSummary: string }>;
  result?: AgentRunResult | null;
};

type Dashboard = {
  applications: number;
  awaitingDocuments: number;
  readyForReview: number;
  underReview: number;
  decisionPending: number;
  decisionsLast30Days: number;
};

function titleCase(value: string) {
  return value.toLowerCase().replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}
function dateLabel(value?: string | null) {
  if (!value) return 'Not set';
  return new Date(value).toLocaleDateString();
}

export default function AdmissionsWorkspace() {
  const [context, setContext] = useState<DemoContext | null>(null);
  const [membershipId, setMembershipId] = useState('');
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [offerings, setOfferings] = useState<Offering[]>([]);
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState<ApplicationDetail | null>(null);
  const [selectedInquiryId, setSelectedInquiryId] = useState('');
  const [offeringId, setOfferingId] = useState('');
  const [documentType, setDocumentType] = useState('HIGH_SCHOOL_TRANSCRIPT');
  const [file, setFile] = useState<File | null>(null);
  const [checklistNotes, setChecklistNotes] = useState<Record<string, string>>({});
  const [reviewerId, setReviewerId] = useState('');
  const [reviewNotes, setReviewNotes] = useState('');
  const [decision, setDecision] = useState('ACCEPTED');
  const [decisionRationale, setDecisionRationale] = useState('');
  const [tab, setTab] = useState<'overview' | 'applications' | 'inquiries' | 'copilot'>('overview');
  const [agentPrompt, setAgentPrompt] = useState('Prepare an evidence-completeness briefing for application NSU-2027-0001. Identify outstanding checklist evidence, extraction uncertainty and safe next steps. Do not make an admission decision.');
  const [agentRuns, setAgentRuns] = useState<AgentRun[]>([]);
  const [activeAgentRun, setActiveAgentRun] = useState<AgentRun | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const member = useMemo(
    () => context?.memberships.find((item) => item.id === membershipId) ?? null,
    [context, membershipId],
  );
  const canReview = member?.role === 'ADMISSIONS_REVIEWER' || member?.role === 'INSTITUTION_ADMIN';
  const canOperate = Boolean(member);
  const canStartAgent = ['INSTITUTION_ADMIN', 'ADMISSIONS_OFFICER', 'ADMISSIONS_REVIEWER'].includes(member?.role ?? '');
  const canReviewAgent = ['INSTITUTION_ADMIN', 'ADMISSIONS_OFFICER', 'ADMISSIONS_REVIEWER'].includes(member?.role ?? '');

  const headers = useCallback(() => ({
    'x-institution-id': context?.institution.id ?? '',
    'x-membership-id': membershipId,
  }), [context, membershipId]);

  const api = useCallback(async <T,>(
    path: string,
    method = 'GET',
    body?: unknown,
    extraHeaders: Record<string, string> = {},
  ): Promise<T> => {
    const response = await apiFetch(API_BASE + path, {
      method,
      headers: { 'content-type': 'application/json', ...headers(), ...extraHeaders },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: 'no-store',
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = payload.message;
      throw new Error(typeof message === 'string' ? message : Array.isArray(message) ? message.join(', ') : 'Request failed.');
    }
    return payload as T;
  }, [headers]);

  const refresh = useCallback(async (ctx: DemoContext, memberId: string) => {
    const h = { 'x-institution-id': ctx.institution.id, 'x-membership-id': memberId };
    const call = async <T,>(path: string): Promise<T> => {
      const response = await apiFetch(API_BASE + path, { headers: h, cache: 'no-store' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Failed to load admissions data.');
      return payload as T;
    };
    const [summary, inquiryRows, offeringRows, appRows, runRows] = await Promise.all([
      call<Dashboard>('/admissions/staff/dashboard'),
      call<Inquiry[]>('/admissions/staff/inquiries'),
      call<Offering[]>('/admissions/staff/offerings'),
      call<ApplicationRow[]>('/admissions/staff/applications'),
      call<AgentRun[]>('/agent-runs'),
    ]);
    setDashboard(summary);
    setInquiries(inquiryRows);
    setOfferings(offeringRows);
    setApplications(appRows);
    setAgentRuns(runRows.filter((run) => run.workflowType === 'ADMISSIONS_REVIEW'));
    setSelectedInquiryId((current) => inquiryRows.some((item) => item.id === current) ? current : inquiryRows[0]?.id ?? '');
    setOfferingId((current) => offeringRows.some((item) => item.id === current) ? current : offeringRows[0]?.id ?? '');
    setSelectedId((current) => appRows.some((item) => item.id === current) ? current : appRows[0]?.id ?? '');
    setReviewerId((current) => current || ctx.memberships.find((item) => item.role === 'ADMISSIONS_REVIEWER')?.id || '');
  }, []);

  const refreshDetail = useCallback(async (applicationId: string) => {
    const loaded = await api<ApplicationDetail>('/admissions/staff/applications/' + applicationId);
    setDetail(loaded);
  }, [api]);

  useEffect(() => {
    let cancelled = false;
    async function initialize() {
      try {
        const ctx = await loadStaffContext<DemoContext>('/admissions/staff/demo-context');
        if (cancelled) return;
        setContext(ctx);
        const preferred = ctx.memberships.find((item) => item.role === 'ADMISSIONS_REVIEWER')
          ?? ctx.memberships[0];
        if (preferred) {
          setMembershipId(preferred.id);
          await refresh(ctx, preferred.id);
        }
      } catch (reason) {
        if (!cancelled) setError(reason instanceof Error ? reason.message : 'Admissions API is unavailable.');
      }
    }
    void initialize();
    return () => { cancelled = true; };
  }, [refresh]);

  useEffect(() => {
    if (!context || !membershipId) return;
    setLoading(true);
    refresh(context, membershipId)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Refresh failed.'))
      .finally(() => setLoading(false));
  }, [context, membershipId, refresh]);

  useEffect(() => {
    if (!selectedId) { setDetail(null); return; }
    setBusyKey('detail');
    refreshDetail(selectedId)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Could not load application.'))
      .finally(() => setBusyKey(''));
  }, [selectedId, refreshDetail]);

  useEffect(() => {
    if (!activeAgentRun?.id || ['COMPLETED', 'FAILED', 'CANCELLED'].includes(activeAgentRun.status)) return;
    const runId = activeAgentRun.id;
    const timer = window.setInterval(() => {
      void api<AgentRun>('/agent-runs/' + runId)
        .then((run) => {
          setActiveAgentRun(run);
          setAgentRuns((current) => [run, ...current.filter((item) => item.id !== run.id)]);
          if (run.status === 'COMPLETED' && run.result?.applicationId) {
            void refreshDetail(run.result.applicationId).catch(() => undefined);
          }
        })
        .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Could not refresh admissions agent.'));
    }, 1800);
    return () => window.clearInterval(timer);
  }, [activeAgentRun?.id, activeAgentRun?.status, api, refreshDetail]);

  async function action(key: string, work: () => Promise<unknown>, success: string) {
    if (!context || !membershipId) return;
    setBusyKey(key); setError(''); setNotice('');
    try {
      await work();
      setNotice(success);
      await refresh(context, membershipId);
      if (selectedId) await refreshDetail(selectedId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Admissions operation failed.');
    } finally { setBusyKey(''); }
  }

  async function startAdmissionsAgent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!agentPrompt.trim()) return;
    setBusyKey('admissions-agent-start');
    setError('');
    setNotice('');
    setActiveAgentRun(null);
    try {
      const created = await api<AgentRun>(
        '/agent-runs',
        'POST',
        { objective: agentPrompt.trim(), workflowType: 'ADMISSIONS_REVIEW', autonomyLevel: 'SUPERVISED' },
        { 'Idempotency-Key': 'admissions-ui-' + crypto.randomUUID() },
      );
      setActiveAgentRun(created);
      setAgentRuns((current) => [created, ...current.filter((item) => item.id !== created.id)]);
      setNotice('Admissions copilot started. It is inspecting the review queue and preparing an advisory briefing.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not start the admissions copilot.');
    } finally {
      setBusyKey('');
    }
  }

  async function openAdmissionsAgent(runId: string) {
    setBusyKey('open-admissions-agent');
    setError('');
    try {
      setActiveAgentRun(await api<AgentRun>('/agent-runs/' + runId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not reopen the saved admissions run.');
    } finally {
      setBusyKey('');
    }
  }

  async function reviewAdmissionsProposal(decisionValue: 'APPROVE' | 'REJECT') {
    if (!activeAgentRun) return;
    await action(
      'admissions-agent-review',
      () => api('/agent-runs/' + activeAgentRun.id + '/approval', 'POST', {
        decision: decisionValue,
        reason: decisionValue === 'APPROVE'
          ? 'Approved the advisory reviewer briefing for saving.'
          : 'Rejected the advisory reviewer briefing.',
      }),
      decisionValue === 'APPROVE'
        ? 'Briefing approved. The worker is saving it to the application review record.'
        : 'Briefing rejected. No application review record was changed.',
    );
    const latest = await api<AgentRun>('/agent-runs/' + activeAgentRun.id);
    setActiveAgentRun(latest);
  }

  async function createApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedInquiryId || !offeringId) return;
    await action('create-application', async () => {
      const created = await api<{ id: string }>('/admissions/staff/applications/from-inquiry', 'POST', {
        inquiryId: selectedInquiryId,
        programOfferingId: offeringId,
      });
      setSelectedId(created.id);
      setTab('applications');
    }, 'Application created with a programme-specific checklist.');
  }

  async function uploadDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail || !file || !context) return;
    setBusyKey('upload'); setError(''); setNotice('');
    try {
      const data = new FormData();
      data.set('documentType', documentType);
      data.set('file', file);
      const response = await apiFetch(API_BASE + '/admissions/staff/applications/' + detail.id + '/documents', {
        method: 'POST',
        headers: headers(),
        body: data,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Document upload failed.');
      setNotice('Document stored privately and linked to the application.');
      setFile(null);
      const input = document.getElementById('admission-upload-file') as HTMLInputElement | null;
      if (input) input.value = '';
      await refresh(context, membershipId);
      await refreshDetail(detail.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Document upload failed.');
    } finally { setBusyKey(''); }
  }

  async function downloadDocument(documentId: string) {
    if (!context) return;
    setBusyKey('download-' + documentId); setError('');
    try {
      const response = await apiFetch(API_BASE + '/admissions/staff/documents/' + documentId + '/download', {
        headers: headers(),
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('Secure document download failed.');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      const source = detail?.documents.find((item) => item.id === documentId);
      anchor.download = source?.originalFileName ?? 'application-document';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Secure document download failed.');
    } finally { setBusyKey(''); }
  }

  async function reviewChecklist(item: ChecklistItem, status: 'VERIFIED' | 'REJECTED' | 'WAIVED' | 'IN_REVIEW') {
    if (!detail) return;
    await action('checklist-' + item.id, () => api(
      '/admissions/staff/applications/' + detail.id + '/checklist/' + item.id + '/review',
      'POST',
      { status, notes: checklistNotes[item.id] ?? '' },
    ), item.requirementName + ' marked ' + titleCase(status) + '.');
  }

  async function extractDocument(documentId: string) {
    if (!detail) return;
    await action('extract-' + documentId, () => api(
      '/admissions/staff/documents/' + documentId + '/extract', 'POST',
    ), 'Document extraction completed. Human verification is still required.');
  }

  async function submitApplication() {
    if (!detail) return;
    await action('submit', () => api('/admissions/staff/applications/' + detail.id + '/submit', 'POST'), 'Application submission processed.');
  }

  async function queueReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    await action('queue-review', () => api('/admissions/staff/applications/' + detail.id + '/reviews', 'POST', {
      reviewerMembershipId: reviewerId,
    }), 'Application assigned for human review. Reviewer summary generated.');
  }

  async function completeReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const review = detail?.reviews.find((item) => item.status === 'IN_PROGRESS');
    if (!review) return;
    await action('complete-review', () => api('/admissions/staff/reviews/' + review.id + '/complete', 'POST', {
      notes: reviewNotes,
    }), 'Review completed. Application moved to decision pending.');
    setReviewNotes('');
  }

  async function recordDecision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    await action('decision', () => api('/admissions/staff/applications/' + detail.id + '/decision', 'POST', {
      decision,
      rationale: decisionRationale,
    }), 'Human admission decision recorded.');
    setDecisionRationale('');
  }

  const latestReview = detail?.reviews[0];
  const currentReviewer = context?.memberships.find((item) => item.id === reviewerId);
  const requiredUnverified = detail?.checklistItems.filter((item) =>
    item.isRequired && !['VERIFIED', 'WAIVED'].includes(item.status),
  ).length ?? 0;
  const sectionMeta = {
    overview: {
      eyebrow: 'WORKSPACE OVERVIEW',
      title: 'Admissions overview',
      description: 'Track application progress, outstanding evidence and the next steps for your admissions team.',
    },
    applications: {
      eyebrow: 'APPLICATION MANAGEMENT',
      title: 'Application register',
      description: 'Inspect application records, verify requirements and manage secure student documents.',
    },
    inquiries: {
      eyebrow: 'STUDENT ENQUIRIES',
      title: 'Student inquiries',
      description: 'Review prospective student questions and convert suitable inquiries into applications.',
    },
    copilot: {
      eyebrow: 'ADMISSIONS INTELLIGENCE',
      title: 'AI Admissions Copilot',
      description: 'Prepare evidence-completeness briefings for staff review. Final admissions decisions remain human-controlled.',
    },
  } as const;
  const activeSection = sectionMeta[tab];

  return (
    <main className="ad-shell">
      <aside className="ad-sidebar">
        <a className="ad-brand" href="/"><span className="ad-brand-icon">E</span><span>edmo<span>.</span><small>UNIVERSITY OS</small></span></a>
        <div className="ad-tenant"><span>N</span><div><strong>{context?.institution.name ?? 'Northstar University'}</strong><small>Demo institution</small></div></div>
        <div className="ad-nav-label">WORKSPACE</div>
        <a className="ad-nav" href="/">▦ University overview</a>
        <a className="ad-nav" href="/marketing">◈ Marketing operations</a>
        <a className="ad-nav" href="/student-engagement">◇ Student engagement</a>
        <div className="ad-nav-label">ADMISSIONS</div>
        {([['overview','Overview'],['applications','Applications'],['inquiries','Student inquiries'],['copilot','AI Admissions Copilot']] as const).map(([key,label]) => (
          <button key={key} className={'ad-nav ad-nav-button ' + (tab === key ? 'active' : '')} onClick={() => setTab(key)}>
            {key === 'overview' ? '▦' : key === 'applications' ? '▤' : '◉'} {label}
            {key === 'inquiries' && inquiries.length ? <b>{inquiries.length}</b> : null}
          </button>
        ))}
        <div className="ad-sidebar-bottom"><span className="ad-demo-label"><i/>DEMO ENVIRONMENT</span><small>Fictional student records</small></div>
      </aside>

      <section className="ad-main">
        <header className="ad-topbar">
          <span>Workspace / Admissions operations</span>
          <label>Acting as <select value={membershipId} onChange={(event) => setMembershipId(event.target.value)}>
            {context?.memberships.map((item) => <option key={item.id} value={item.id}>{item.user.displayName} · {titleCase(item.role)}</option>)}
          </select></label>
        </header>
        <div className="ad-content">
          <div className="ad-title-row">
            <div><div className="ad-kicker">NORTHSTAR UNIVERSITY / {activeSection.eyebrow}</div><h1>{activeSection.title}</h1><p>{activeSection.description}</p></div>
            <button className="ad-link-button" type="button" onClick={() => setTab('copilot')}>Open AI Admissions Copilot</button>
          </div>
          {error ? <div className="ad-alert error" role="alert">{error}</div> : null}
          {notice ? <div className="ad-alert success" role="status">{notice}</div> : null}

          {tab === 'overview' ? (
            <div className="ad-stat-grid">
              <article><small>Total applications</small><strong>{dashboard?.applications ?? '—'}</strong></article>
              <article><small>Awaiting documents</small><strong>{dashboard?.awaitingDocuments ?? '—'}</strong></article>
              <article><small>Ready for review</small><strong>{dashboard?.readyForReview ?? '—'}</strong></article>
              <article><small>Under review</small><strong>{dashboard?.underReview ?? '—'}</strong></article>
              <article><small>Decision pending</small><strong>{dashboard?.decisionPending ?? '—'}</strong></article>
            </div>
          ) : null}

          {tab === 'overview' ? (
            <div className="ad-grid">
              <section className="ad-panel ad-span-2">
                <div className="ad-panel-head"><div><h2>Start an application from an inquiry</h2><p>Uses the existing CRM prospect and snapshots the selected offering requirements.</p></div><span className="ad-chip">STAFF ACTION</span></div>
                <form className="ad-create-form" onSubmit={createApplication}>
                  <label>Student inquiry<select value={selectedInquiryId} onChange={(event) => setSelectedInquiryId(event.target.value)} required>
                    <option value="">Select an inquiry</option>
                    {inquiries.map((item) => <option key={item.id} value={item.id}>{item.fullName} · {item.email} · {item.status}</option>)}
                  </select></label>
                  <label>Programme offering<select value={offeringId} onChange={(event) => setOfferingId(event.target.value)} required>
                    <option value="">Select an open offering</option>
                    {offerings.map((item) => <option key={item.id} value={item.id}>{item.program.code} · {item.program.name} · {item.cycle.name}</option>)}
                  </select></label>
                  <button disabled={!canOperate || !selectedInquiryId || !offeringId || !!busyKey}>Create application</button>
                </form>
                {offerings.map((item) => <div className="ad-offering-row" key={item.id}><strong>{item.program.code}</strong><span>{item.program.name}</span><small>{item.cycle.name} · deadline {dateLabel(item.applicationDeadlineAt || item.cycle.applicationClosesAt)} · {item._count.requirements} requirements</small></div>)}
              </section>
              <section className="ad-panel">
                <div className="ad-panel-head"><div><h2>Admissions principles</h2><p>Human authorization stays authoritative</p></div></div>
                <div className="ad-principles">
                  <div><i>01</i><span><strong>Extraction is advisory</strong><small>AI extracts fields but does not verify authenticity.</small></span></div>
                  <div><i>02</i><span><strong>Checklist verification is human</strong><small>Only authorized staff can verify or waive a requirement.</small></span></div>
                  <div><i>03</i><span><strong>Decision is human</strong><small>Accept, reject, waitlist and defer are staff-recorded actions.</small></span></div>
                </div>
              </section>
              <section className="ad-panel">
                <div className="ad-panel-head"><div><h2>Recent applications</h2><p>Open an application to inspect its documents and lifecycle.</p></div><button className="ad-link-button" onClick={() => setTab('applications')}>View all →</button></div>
                {applications.slice(0,5).map((item) => <button className="ad-application-row" key={item.id} onClick={() => { setSelectedId(item.id); setTab('applications'); }}>
                  <span className="ad-row-icon">▤</span><span><strong>{item.applicationNumber}</strong><small>{item.prospect.firstName} {item.prospect.lastName} · {item.offering.program.code} · {item.offering.cycle.name}</small></span><em className={'ad-status '+item.status.toLowerCase()}>{titleCase(item.status)}</em>
                </button>)}
                {!applications.length ? <div className="ad-empty">No applications yet. Start one from a student inquiry.</div> : null}
              </section>
            </div>
          ) : null}

          {tab === 'inquiries' ? (
            <section className="ad-panel">
              <div className="ad-panel-head"><div><h2>Student inquiries</h2><p>Convert a counsellor inquiry into an admissions application.</p></div><span className="ad-chip">{inquiries.length} RECORDS</span></div>
              <div className="ad-inquiry-list">
                {inquiries.map((item) => <article key={item.id} className="ad-inquiry-card">
                  <div><strong>{item.fullName}</strong><small>{item.email} · {item.prospect.interestedProgramCodes.join(', ') || 'No programme interest'}</small></div>
                  <p>{item.question}</p>
                  <div><span className="ad-status">{titleCase(item.status)}</span><button onClick={() => { setSelectedInquiryId(item.id); setTab('overview'); }}>Use to create application</button></div>
                </article>)}
                {!inquiries.length ? <div className="ad-empty">No student inquiries are available.</div> : null}
              </div>
            </section>
          ) : null}

          {tab === 'applications' ? (
            <div className="ad-application-layout">
              <section className="ad-panel ad-application-list">
                <div className="ad-panel-head"><div><h2>Application register</h2><p>{applications.length} recent records</p></div></div>
                {applications.map((item) => <button key={item.id} className={'ad-application-row '+(selectedId===item.id?'selected':'')} onClick={() => setSelectedId(item.id)}>
                  <span className="ad-row-icon">▤</span><span><strong>{item.applicationNumber}</strong><small>{item.prospect.firstName} {item.prospect.lastName} · {item.offering.program.code}</small></span><em className={'ad-status '+item.status.toLowerCase()}>{titleCase(item.status)}</em>
                </button>)}
              </section>

              <section className="ad-panel ad-detail-panel">
                {!selectedId ? <div className="ad-empty">Select an application or create one from an inquiry.</div> : null}
                {selectedId && !detail ? <div className="ad-empty">Loading application…</div> : null}
                {detail ? <>
                  <div className="ad-panel-head">
                    <div><div className="ad-kicker">{detail.applicationNumber}</div><h2>{detail.prospect.firstName} {detail.prospect.lastName}</h2><p>{detail.prospect.email} · {detail.offering.program.name} · {detail.offering.cycle.name}</p></div>
                    <span className={'ad-status '+detail.status.toLowerCase()}>{titleCase(detail.status)}</span>
                  </div>
                  <div className="ad-progress-row"><span>{detail.checklistItems.filter((item) => ['VERIFIED','WAIVED'].includes(item.status)).length} / {detail.checklistItems.length} requirements verified or waived</span><span>{requiredUnverified} remaining</span></div>
                  <div className="ad-progress-track"><i style={{width:(detail.checklistItems.length ? 100*(detail.checklistItems.filter((item)=>['VERIFIED','WAIVED'].includes(item.status)).length/detail.checklistItems.length) : 0)+'%'}}/></div>

                  <section className="ad-detail-section">
                    <div className="ad-detail-head"><div><h3>Requirement checklist</h3><p>Every required item must be human-verified or waived with a reason.</p></div><button disabled={!!busyKey || !['DRAFT','AWAITING_DOCUMENTS','READY_FOR_REVIEW'].includes(detail.status)} onClick={() => void submitApplication()}>Submit / refresh status</button></div>
                    {detail.checklistItems.map((item) => <div className="ad-checklist-item" key={item.id}>
                      <div className="ad-check-main"><span className={'ad-check-mark '+item.status.toLowerCase()}>{['VERIFIED','WAIVED'].includes(item.status)?'✓':item.status==='REJECTED'?'!':'·'}</span>
                        <span><strong>{item.requirementName}{item.isRequired?' *':''}</strong><small>{titleCase(item.requirementType)} · {item.receivedDocument?.originalFileName ?? 'No document attached'}</small>
                        {item.notes ? <small className="ad-notes">Reviewer note: {item.notes}</small> : null}</span>
                        <em className={'ad-status '+item.status.toLowerCase()}>{titleCase(item.status)}</em>
                      </div>
                      <div className="ad-check-actions">
                        <input placeholder="Reason / reviewer note" value={checklistNotes[item.id] ?? ''} onChange={(event) => setChecklistNotes((current) => ({...current,[item.id]:event.target.value}))}/>
                        <button disabled={!canReview || !!busyKey || !item.receivedDocumentId} onClick={() => void reviewChecklist(item,'VERIFIED')}>Verify</button>
                        <button disabled={!canReview || !!busyKey} onClick={() => void reviewChecklist(item,'WAIVED')}>Waive</button>
                        <button disabled={!canReview || !!busyKey} onClick={() => void reviewChecklist(item,'REJECTED')}>Reject</button>
                      </div>
                    </div>)}
                  </section>

                  <section className="ad-detail-section">
                    <div className="ad-detail-head"><div><h3>Private documents</h3><p>PDF and UTF-8 text only · maximum 10 MB · not publicly served</p></div></div>
                    <form className="ad-upload-form" onSubmit={uploadDocument}>
                      <select value={documentType} onChange={(event) => setDocumentType(event.target.value)}>
                        {['HIGH_SCHOOL_TRANSCRIPT','COLLEGE_TRANSCRIPT','TEST_SCORE','PERSONAL_STATEMENT','RECOMMENDATION','RESUME','ENGLISH_PROFICIENCY','PORTFOLIO','IDENTITY','OTHER'].map((kind) => <option key={kind} value={kind}>{titleCase(kind)}</option>)}
                      </select>
                      <input id="admission-upload-file" required type="file" accept=".pdf,.txt,application/pdf,text/plain" onChange={(event: ChangeEvent<HTMLInputElement>) => setFile(event.target.files?.[0] ?? null)}/>
                      <button disabled={!canOperate || !file || !!busyKey}>Upload securely</button>
                    </form>
                    <div className="ad-document-list">
                      {detail.documents.map((document) => {
                        const extraction = document.extractions[0];
                        const extractedData = extraction?.extractedData as {summary?:string;flags?:string[];confidence?:number;detectedDocumentType?:string|null};
                        return <article className="ad-document-card" key={document.id}>
                          <div className="ad-document-head"><div><strong>{document.originalFileName}</strong><small>{titleCase(document.documentType)} · {(Number(document.sizeBytes)/1024).toFixed(1)} KB · {document.checksumSha256?.slice(0,12) ?? 'No checksum'}</small></div><em className={'ad-status '+document.status.toLowerCase()}>{titleCase(document.status)}</em></div>
                          <div className="ad-document-actions">
                            <button disabled={!!busyKey} onClick={() => void downloadDocument(document.id)}>Download private file</button>
                            <button disabled={!canOperate || !!busyKey || document.status==='REJECTED'} onClick={() => void extractDocument(document.id)}>Extract metadata</button>
                          </div>
                          {extraction ? <div className="ad-extraction-result"><strong>Extraction · {titleCase(extraction.status)} · {extraction.provider}/{extraction.model}</strong><small>Confidence {extraction.confidence == null ? 'not reported' : (extraction.confidence*100).toFixed(0)+'%'} · advisory only</small><p>{extractedData?.summary ?? 'No summary returned.'}</p>{extractedData?.flags?.map((flag)=><span key={flag} className="ad-flag">{titleCase(flag)}</span>)}</div> : null}
                        </article>;
                      })}
                      {!detail.documents.length ? <div className="ad-empty">No documents have been uploaded.</div> : null}
                    </div>
                  </section>

                  <section className="ad-detail-section">
                    <div className="ad-detail-head"><div><h3>Human application review</h3><p>AI creates a briefing only after every required checklist item is verified or waived.</p></div></div>
                    <form className="ad-review-form" onSubmit={queueReview}>
                      <label>Assign reviewer<select value={reviewerId} onChange={(event)=>setReviewerId(event.target.value)}>
                        {context?.memberships.filter((item)=>['ADMISSIONS_REVIEWER','INSTITUTION_ADMIN'].includes(item.role)).map((item)=><option key={item.id} value={item.id}>{item.user.displayName} · {titleCase(item.role)}</option>)}
                      </select></label>
                      <button disabled={!canReview || !!busyKey || requiredUnverified>0 || detail.status!=='READY_FOR_REVIEW'}>Generate reviewer summary & queue review</button>
                    </form>
                    {detail.reviews.map((review) => <div className="ad-review-card" key={review.id}>
                      <div className="ad-document-head"><strong>Review round {review.roundNumber} · {titleCase(review.status)}</strong><small>{review.assignedTo?.user.displayName ?? 'Unassigned'}</small></div>
                      {review.reviewerSummary ? <p>{review.reviewerSummary}</p> : null}
                      {review.status==='IN_PROGRESS' ? <form onSubmit={completeReview}><textarea required minLength={10} maxLength={5000} rows={3} value={reviewNotes} onChange={(event)=>setReviewNotes(event.target.value)} placeholder="Write human reviewer notes; these are part of the application review record."/><button disabled={!canReview || !!busyKey || (review.assignedTo?.user.email!==member?.user.email && member?.role!=='INSTITUTION_ADMIN')}>Complete human review</button></form> : null}
                    </div>)}
                    {detail.status==='DECISION_PENDING' ? <form className="ad-decision-form" onSubmit={recordDecision}>
                      <div><h3>Record admission decision</h3><p>Final decision is attributed to the currently selected authorized staff member.</p></div>
                      <select value={decision} onChange={(event)=>setDecision(event.target.value)}><option value="ACCEPTED">Accept</option><option value="REJECTED">Reject</option><option value="WAITLISTED">Waitlist</option><option value="DEFERRED">Defer</option></select>
                      <textarea required minLength={10} maxLength={5000} rows={3} value={decisionRationale} onChange={(event)=>setDecisionRationale(event.target.value)} placeholder="Enter the documented human decision rationale."/>
                      <button disabled={!canReview || !!busyKey}>Record human decision</button>
                    </form> : null}
                    {detail.decisions.map((item)=><div className="ad-decision-record" key={item.id}><strong>{titleCase(item.decision)} · {item.decisionReference}</strong><small>Decided by {item.decidedBy.user.displayName} · {new Date(item.decidedAt).toLocaleString()}</small><p>{item.rationale}</p></div>)}
                  </section>
                </> : null}
              </section>
            </div>
          ) : null}
          {tab === 'copilot' ? (
            <div className="ad-grid ad-copilot-layout">
              <section className="ad-panel ad-span-2 ad-copilot-panel">
                <div className="ad-panel-head">
                  <div>
                    <h2>AI Admissions Copilot</h2>
                    <p>Inspect application completeness, document-processing status and reviewer follow-up needs.</p>
                  </div>
                  <span className="ad-chip">SUPERVISED AGENT</span>
                </div>
                <form className="ad-create-form" onSubmit={startAdmissionsAgent}>
                  <label className="ad-agent-objective">
                    <span>Admissions objective</span>
                    <textarea
                      required
                      minLength={20}
                      rows={5}
                      value={agentPrompt}
                      onChange={(event) => setAgentPrompt(event.target.value)}
                      placeholder="Example: Prepare an evidence-completeness briefing for application NSU-2027-0001. Identify missing checklist requirements and any documents needing manual inspection. Do not make an admission decision."
                    />
                  </label>
                  <div className="ad-agent-form-actions">
                    <button disabled={!canStartAgent || !!busyKey || !agentPrompt.trim()}>
                      {busyKey === 'admissions-agent-start' ? 'Starting copilot…' : 'Run admissions copilot'}
                    </button>
                    <small className="ad-muted">Live runs require an OpenAI-compatible provider (AI_PROVIDER, AI_API_KEY and AI_MODEL). Admissions does not require Tavily. The model receives workflow metadata only—not applicant contact details, filenames, document bytes or extracted personal values.</small>
                  </div>
                </form>
              </section>

              <div className="ad-agent-layout">
              <section className="ad-panel ad-agent-runs-panel">
                <div className="ad-panel-head">
                  <div><h2>Recent admissions agent runs</h2><p>Reopen saved briefings and pending approvals.</p></div>
                  <span className="ad-chip">{agentRuns.length} RUNS</span>
                </div>
                {agentRuns.slice(0, 8).map((run) => (
                  <button
                    className="ad-application-row"
                    key={run.id}
                    type="button"
                    onClick={() => void openAdmissionsAgent(run.id)}
                    disabled={busyKey === 'open-admissions-agent'}
                  >
                    <span className="ad-row-icon">✦</span>
                    <span><strong>{run.objective}</strong><small>{run.requestedBy?.user?.displayName ?? 'Admissions staff'} · {new Date(run.createdAt).toLocaleString()}</small></span>
                    <em className={'ad-status ' + run.status.toLowerCase()}>{titleCase(run.status)}</em>
                  </button>
                ))}
                {!agentRuns.length ? <div className="ad-empty">No admissions copilot runs yet.</div> : null}
              </section>

              {activeAgentRun ? (
                <section className="ad-panel ad-agent-execution-panel">
                  <div className="ad-panel-head">
                    <div><h2>Agent execution</h2><p>{activeAgentRun.objective}</p></div>
                    <span className={'ad-status ' + activeAgentRun.status.toLowerCase()}>{titleCase(activeAgentRun.status)}</span>
                  </div>
                  {activeAgentRun.errorMessage ? <div className="ad-alert error">{activeAgentRun.errorMessage}</div> : null}
                  {activeAgentRun.result?.summary ? <p>{activeAgentRun.result.summary}</p> : null}
                  {activeAgentRun.tasks?.length ? activeAgentRun.tasks.map((task) => (
                    <div className="ad-application-row" key={task.id}>
                      <span className="ad-row-icon">✦</span>
                      <span><strong>{task.title}</strong><small>{task.agentName} · {task.toolName} · {task.description}</small></span>
                      <em className={'ad-status ' + task.status.toLowerCase()}>{titleCase(task.status)}</em>
                    </div>
                  )) : <div className="ad-empty">Waiting for the admissions worker to plan and execute its tools…</div>}

                  {activeAgentRun.result?.readiness ? (
                    <div className="ad-principles">
                      <div><i>01</i><span><strong>Evidence readiness: {titleCase(activeAgentRun.result.readiness)}</strong><small>{activeAgentRun.result.applicationNumber} · advisory classification derived from checklist/document states.</small></span></div>
                    </div>
                  ) : null}
                  {activeAgentRun.result?.summary ? (
                    <div className="ad-review-card">
                      <strong>AI reviewer briefing · advisory only</strong>
                      <p>{activeAgentRun.result.summary}</p>
                      {activeAgentRun.result.attentionItems?.length ? <>
                        <strong>Attention items</strong>
                        {activeAgentRun.result.attentionItems.map((item, index) => <p key={'attention-' + index}>• {item}</p>)}
                      </> : null}
                      {activeAgentRun.result.recommendedNextSteps?.length ? <>
                        <strong>Recommended procedural next steps</strong>
                        {activeAgentRun.result.recommendedNextSteps.map((item, index) => <p key={'next-' + index}>• {item}</p>)}
                      </> : null}
                      {activeAgentRun.result.uncertaintyNotes?.length ? <>
                        <strong>Uncertainty notes</strong>
                        {activeAgentRun.result.uncertaintyNotes.map((item, index) => <p key={'uncertainty-' + index}>• {item}</p>)}
                      </> : null}
                    </div>
                  ) : null}

                  {activeAgentRun.status === 'WAITING_FOR_APPROVAL' ? (
                    <div className="ad-review-card">
                      <div className="ad-panel-head">
                        <div><h3>Independent approval required</h3><p>{activeAgentRun.approvals?.[0]?.actionSummary ?? 'Review the briefing before it is saved.'}</p></div>
                        <span className="ad-status pending">PENDING</span>
                      </div>
                      {activeAgentRun.requestedByMembershipId === member?.id ? (
                        <div className="ad-alert">The requester cannot approve their own briefing. Switch to another admissions officer, reviewer or institution admin account.</div>
                      ) : (
                        <div className="ad-review-form">
                          <button type="button" disabled={!canReviewAgent || !!busyKey} onClick={() => void reviewAdmissionsProposal('REJECT')}>Reject briefing</button>
                          <button type="button" disabled={!canReviewAgent || !!busyKey} onClick={() => void reviewAdmissionsProposal('APPROVE')}>Approve and save briefing</button>
                        </div>
                      )}
                    </div>
                  ) : null}
                  {activeAgentRun.status === 'COMPLETED' ? (
                    <div className="ad-alert success">
                      Agent run completed. Approval: {titleCase(activeAgentRun.result?.approval ?? 'NOT SET')}.
                      {activeAgentRun.result?.savedBriefing?.status === 'BRIEFING_SAVED'
                        ? ' The advisory summary was saved to the active reviewer record. No admission decision or checklist change was made.'
                        : ' No reviewer briefing was saved.'}
                    </div>
                  ) : null}
                </section>
              ) : (
                <section className="ad-panel ad-agent-placeholder">
                  <span className="ad-agent-placeholder-icon">✦</span>
                  <strong>Select an admissions run</strong>
                  <p>Choose a saved session to inspect its evidence checks, reviewer briefing and approval state.</p>
                </section>
              )}
              </div>
            </div>
          ) : null}

          <footer className="ad-footer"><span>EDMO University OS · Admissions operations</span><span>Fictional data only · Human decision control · Private documents</span></footer>
        </div>
      </section>
    </main>
  );
}
