'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/+$/, '');
type Membership = { id: string; role: string; user: { displayName: string; email: string } };
type Context = { institution: { id: string; name: string }; memberships: Membership[] };
type Dashboard = { total: number; offered: number; offerAccepted: number; depositPending: number; depositPaid: number; enrolled: number; overdueTasks: number; pendingReminders: number };
type Task = { id: string; code: string; title: string; description?: string | null; status: string; isRequired: boolean; dueAt?: string | null; completedAt?: string | null; notes?: string | null; reminders?: { id: string; reminderType: string; status: string }[] };
type Enrolment = {
  id: string; status: string; offerAcceptedAt?: string | null; offerAcceptanceReference?: string | null;
  depositAmount?: string | null; depositCurrency?: string | null; depositDueAt?: string | null;
  depositPaidAt?: string | null; depositReference?: string | null; enrolledAt?: string | null;
  application: {
    id: string; applicationNumber: string;
    prospect: { id: string; firstName: string; lastName: string; email: string; phone?: string | null };
    offering: { program: { code: string; name: string; degreeLevel: string }; cycle: { name: string; year: number; classesBeginAt?: string | null } };
  };
  tasks: Task[];
};
type Reminder = { id: string; reminderType: string; status: string; remindAt: string; task: { id: string; title: string; dueAt?: string | null; enrollment: { id: string; application: { prospect: { firstName: string; lastName: string; email: string }; offering: { program: { code: string; name: string }; cycle: { name: string } } } } } };
type Analytics = {
  generatedAt: string;
  funnel: { prospects: number; inquiries: number; applications: number; applicants: number; admitted: number; offersIssued: number; offersAccepted: number; depositsPaid: number; enrolled: number };
  conversionRates: Record<string, number>;
  prospectStages: Record<string, number>;
  applicationStatuses: Record<string, number>;
  enrollmentStatuses: Record<string, number>;
  prospectSources: Record<string, number>;
  campaignConversions: { campaignId: string; code: string; name: string; conversionEvents: number; convertedProspects: number; latestAt: string }[];
  notes: string[];
};

function titleCase(value: string) { return value.toLowerCase().replaceAll('_', ' ').replace(/\b\w/g, (x) => x.toUpperCase()); }
function dateLabel(value?: string | null) { return value ? new Date(value).toLocaleDateString() : 'Not scheduled'; }
function dateTime(value?: string | null) { return value ? new Date(value).toLocaleString() : 'Not recorded'; }
function statusClass(value: string) { return 'en-status ' + value.toLowerCase(); }

export default function EnrollmentWorkspace() {
  const [context, setContext] = useState<Context | null>(null);
  const [membershipId, setMembershipId] = useState('');
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [enrollments, setEnrollments] = useState<Enrolment[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [tab, setTab] = useState<'overview' | 'enrollments' | 'reminders' | 'analytics'>('overview');
  const [acceptanceReference, setAcceptanceReference] = useState('');
  const [depositAmount, setDepositAmount] = useState('');
  const [depositCurrency, setDepositCurrency] = useState('USD');
  const [depositDueAt, setDepositDueAt] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [taskNotes, setTaskNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const member = useMemo(() => context?.memberships.find((item) => item.id === membershipId) ?? null, [context, membershipId]);
  const canManage = member?.role === 'ENROLLMENT_MANAGER' || member?.role === 'INSTITUTION_ADMIN';
  const headers = useCallback(() => ({
    'x-institution-id': context?.institution.id ?? '',
    'x-membership-id': membershipId,
  }), [context, membershipId]);

  const api = useCallback(async <T,>(path: string, method = 'GET', body?: unknown): Promise<T> => {
    const response = await fetch(API_BASE + path, {
      method, headers: { 'content-type': 'application/json', ...headers() },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }), cache: 'no-store',
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = payload.message;
      throw new Error(typeof message === 'string' ? message : Array.isArray(message) ? message.join(', ') : 'Request failed.');
    }
    return payload as T;
  }, [headers]);

  const refresh = useCallback(async (ctx: Context, memberId: string) => {
    const h = { 'x-institution-id': ctx.institution.id, 'x-membership-id': memberId };
    const get = async <T,>(path: string) => {
      const response = await fetch(API_BASE + path, { headers: h, cache: 'no-store' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Enrollment API request failed.');
      return payload as T;
    };
    const [summary, rows, metrics, alerts] = await Promise.all([
      get<Dashboard>('/enrollment/staff/dashboard'),
      get<Enrolment[]>('/enrollment/staff/enrollments'),
      get<Analytics>('/enrollment/staff/analytics'),
      get<Reminder[]>('/enrollment/staff/reminders'),
    ]);
    setDashboard(summary); setEnrollments(rows); setAnalytics(metrics); setReminders(alerts);
    setSelectedId((current) => rows.some((row) => row.id === current) ? current : rows[0]?.id ?? '');
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function initialize() {
      try {
        const response = await fetch(API_BASE + '/enrollment/staff/demo-context', { cache: 'no-store' });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message || 'Could not load enrollment context.');
        if (cancelled) return;
        const ctx = payload as Context;
        setContext(ctx);
        const preferred = ctx.memberships.find((item) => item.role === 'ENROLLMENT_MANAGER') ?? ctx.memberships[0];
        if (preferred) { setMembershipId(preferred.id); await refresh(ctx, preferred.id); }
      } catch (reason) {
        if (!cancelled) setError(reason instanceof Error ? reason.message : 'Enrollment API unavailable.');
      }
    }
    void initialize();
    return () => { cancelled = true; };
  }, [refresh]);

  useEffect(() => {
    if (!context || !membershipId) return;
    setBusy('refresh');
    refresh(context, membershipId).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Refresh failed.')).finally(() => setBusy(''));
  }, [context, membershipId, refresh]);

  const selected = enrollments.find((item) => item.id === selectedId) ?? null;

  async function action(key: string, work: () => Promise<unknown>, success: string) {
    if (!context || !membershipId) return;
    setBusy(key); setError(''); setNotice('');
    try { await work(); setNotice(success); await refresh(context, membershipId); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Enrollment action failed.'); }
    finally { setBusy(''); }
  }

  async function acceptOffer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    await action('accept', () => api('/enrollment/staff/enrollments/' + selected.id + '/accept-offer', 'POST', { acceptanceReference }), 'Offer acceptance recorded. No message was sent.');
    setAcceptanceReference('');
  }
  async function configureDeposit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const dueAt = depositDueAt ? new Date(depositDueAt).toISOString() : '';
    await action('configure-deposit', () => api('/enrollment/staff/enrollments/' + selected.id + '/configure-deposit', 'POST', {
      amount: depositAmount, currency: depositCurrency, dueAt,
    }), 'Deposit tracking configured. No payment request was sent.');
    setDepositAmount(''); setDepositDueAt('');
  }
  async function recordDeposit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    await action('record-deposit', () => api('/enrollment/staff/enrollments/' + selected.id + '/record-deposit', 'POST', {
      amountPaid: paidAmount, paymentReference,
    }), 'Deposit confirmation recorded by staff. EDMO did not process a payment.');
    setPaidAmount(''); setPaymentReference('');
  }
  async function updateTask(task: Task, status: 'COMPLETED' | 'WAIVED' | 'IN_PROGRESS') {
    await action('task-' + task.id, () => api('/enrollment/staff/enrollment-tasks/' + task.id, 'POST', {
      status, notes: taskNotes[task.id] ?? '',
    }), task.title + ' updated.');
  }
  async function confirmEnrollment() {
    if (!selected) return;
    await action('confirm-enrollment', () => api('/enrollment/staff/enrollments/' + selected.id + '/confirm', 'POST'), 'Student enrolment confirmed.');
  }
  async function refreshReminders() {
    await action('refresh-reminders', () => api('/enrollment/staff/reminders/refresh', 'POST'), 'In-app reminders refreshed. No emails or SMS were sent.');
  }
  async function updateReminder(reminder: Reminder, status: 'ACKNOWLEDGED' | 'DISMISSED') {
    await action('reminder-' + reminder.id, () => api('/enrollment/staff/reminders/' + reminder.id, 'POST', { status }), 'Reminder ' + titleCase(status) + '.');
  }

  const requiredRemaining = selected?.tasks.filter((task) => task.isRequired && !['COMPLETED', 'WAIVED'].includes(task.status)).length ?? 0;

  return (
    <main className="en-shell">
      <aside className="en-sidebar">
        <a className="en-brand" href="/"><span className="en-brand-icon">E</span><span>edmo<span>.</span><small>UNIVERSITY OS</small></span></a>
        <div className="en-tenant"><span>N</span><div><strong>{context?.institution.name ?? 'Northstar University'}</strong><small>Demo institution</small></div></div>
        <div className="en-nav-label">UNIVERSITY OPERATIONS</div>
        <a className="en-nav" href="/">▦ Command center</a>
        <a className="en-nav" href="/marketing">◈ Marketing</a>
        <a className="en-nav" href="/student-engagement">◇ Student engagement</a>
        <a className="en-nav" href="/admissions">▤ Admissions</a>
        {([['overview','Overview'],['enrollments','Enrollment register'],['reminders','Yield reminders'],['analytics','Conversion analytics']] as const).map(([key,label]) => (
          <button key={key} className={'en-nav en-nav-button ' + (tab === key ? 'active' : '')} onClick={() => setTab(key)}>
            {key === 'overview' ? '▦' : key === 'enrollments' ? '⌂' : key === 'reminders' ? '◷' : '▥'} {label}
            {key === 'reminders' && reminders.length ? <b>{reminders.length}</b> : null}
          </button>
        ))}
        <div className="en-sidebar-bottom"><span><i/>DEMO ENVIRONMENT</span><small>In-app reminders only · Synthetic records</small></div>
      </aside>
      <section className="en-main">
        <header className="en-topbar"><span>Workspace / Enrollment and yield</span><label>Acting as <select value={membershipId} onChange={(event) => setMembershipId(event.target.value)}>{context?.memberships.map((item) => <option key={item.id} value={item.id}>{item.user.displayName} · {titleCase(item.role)}</option>)}</select></label></header>
        <div className="en-content">
          <div className="en-title-row"><div><div className="en-kicker">NORTHSTAR UNIVERSITY / STUDENT YIELD</div><h1>Enrollment and yield operations</h1><p>Track offer acceptance, deposits, completion tasks and student conversion.</p></div><span className="en-demo-tag">MILESTONE 7 · PROTOTYPE</span></div>
          {error ? <div className="en-alert error" role="alert">{error}</div> : null}
          {notice ? <div className="en-alert success" role="status">{notice}</div> : null}
          <div className="en-stat-grid">
            <article><small>Enrollment records</small><strong>{dashboard?.total ?? '—'}</strong></article>
            <article><small>Offers outstanding</small><strong>{dashboard?.offered ?? '—'}</strong></article>
            <article><small>Deposits pending</small><strong>{dashboard?.depositPending ?? '—'}</strong></article>
            <article><small>Deposits recorded</small><strong>{dashboard?.depositPaid ?? '—'}</strong></article>
            <article><small>Confirmed enrolled</small><strong>{dashboard?.enrolled ?? '—'}</strong></article>
            <article><small>Overdue tasks</small><strong>{dashboard?.overdueTasks ?? '—'}</strong></article>
          </div>
          <nav className="en-tabs">{([['overview','Overview'],['enrollments','Enrollment register'],['reminders','Reminders'],['analytics','Analytics']] as const).map(([key,label])=><button key={key} className={tab===key?'active':''} onClick={()=>setTab(key)}>{label}</button>)}</nav>

          {tab === 'overview' ? <div className="en-grid">
            <section className="en-panel en-panel-wide"><div className="en-panel-head"><div><h2>Enrollment progression</h2><p>Counts are derived from current university records, not projections.</p></div><span className="en-chip">LIVE DATA</span></div>
              <div className="en-funnel">{[
                ['Prospects',analytics?.funnel.prospects],['Applicants',analytics?.funnel.applicants],['Applications',analytics?.funnel.applications],['Admitted',analytics?.funnel.admitted],['Offers accepted',analytics?.funnel.offersAccepted],['Deposits paid',analytics?.funnel.depositsPaid],['Enrolled',analytics?.funnel.enrolled],
              ].map(([label,value])=><div key={String(label)}><span>{label}</span><strong>{value ?? '—'}</strong></div>)}</div>
              <div className="en-conversion-inline">Admitted → enrolled conversion <strong>{analytics?.conversionRates.admittedToEnrolledPercent ?? 0}%</strong></div>
            </section>
            <section className="en-panel"><div className="en-panel-head"><div><h2>Yield reminders</h2><p>Staff-facing alerts; no outbound messages.</p></div><span className="en-alert-count">{reminders.length}</span></div>
              {reminders.slice(0,5).map((reminder)=><article className="en-reminder-row" key={reminder.id}><span className={'en-reminder-dot '+reminder.reminderType.toLowerCase()}/><div><strong>{reminder.task.title}</strong><small>{reminder.task.enrollment.application.prospect.firstName} {reminder.task.enrollment.application.prospect.lastName} · {titleCase(reminder.reminderType)}</small></div></article>)}
              {!reminders.length ? <div className="en-empty">No pending reminders. Refresh the reminder queue to check upcoming and overdue tasks.</div> : null}
              <button className="en-secondary-button" disabled={!canManage || !!busy} onClick={() => void refreshReminders()}>Refresh in-app reminders</button>
            </section>
            <section className="en-panel"><div className="en-panel-head"><div><h2>Recent enrollment activity</h2><p>Latest offer and deposit states.</p></div><button className="en-link-button" onClick={()=>setTab('enrollments')}>View register →</button></div>
              {enrollments.slice(0,5).map((row)=><button className="en-record-row" key={row.id} onClick={()=>{setSelectedId(row.id);setTab('enrollments');}}><span><strong>{row.application.applicationNumber}</strong><small>{row.application.prospect.firstName} {row.application.prospect.lastName} · {row.application.offering.program.code}</small></span><em className={statusClass(row.status)}>{titleCase(row.status)}</em></button>)}
              {!enrollments.length ? <div className="en-empty">Accepted applications will appear here after the admission decision creates an offer.</div> : null}
            </section>
            <section className="en-panel"><div className="en-panel-head"><div><h2>Conversion insights</h2><p>Actual campaign conversion events recorded by marketing.</p></div></div>
              {(analytics?.campaignConversions ?? []).slice(0,5).map((item)=><div className="en-campaign-row" key={item.campaignId}><span><strong>{item.name}</strong><small>{item.code}</small></span><b>{item.convertedProspects} prospects</b></div>)}
              {!analytics?.campaignConversions.length ? <div className="en-empty">No campaign conversion events have been recorded.</div> : null}
              <button className="en-secondary-button" onClick={()=>setTab('analytics')}>Open analytics</button>
            </section>
          </div> : null}

          {tab === 'enrollments' ? <div className="en-register-layout">
            <section className="en-panel en-register-list"><div className="en-panel-head"><div><h2>Enrollment register</h2><p>{enrollments.length} records</p></div></div>
              {enrollments.map((row)=><button key={row.id} className={'en-record-row '+(selectedId===row.id?'selected':'')} onClick={()=>setSelectedId(row.id)}>
                <span><strong>{row.application.applicationNumber}</strong><small>{row.application.prospect.firstName} {row.application.prospect.lastName} · {row.application.offering.program.code}</small></span><em className={statusClass(row.status)}>{titleCase(row.status)}</em>
              </button>)}
              {!enrollments.length ? <div className="en-empty">No enrollment records. A human ACCEPTED decision creates an offer record.</div> : null}
            </section>
            <section className="en-panel en-detail-panel">
              {!selected ? <div className="en-empty">Select an enrollment record to manage its yield workflow.</div> : <>
                <div className="en-panel-head"><div><div className="en-kicker">{selected.application.applicationNumber}</div><h2>{selected.application.prospect.firstName} {selected.application.prospect.lastName}</h2><p>{selected.application.prospect.email} · {selected.application.offering.program.name} · {selected.application.offering.cycle.name}</p></div><em className={statusClass(selected.status)}>{titleCase(selected.status)}</em></div>
                <div className="en-profile-facts"><span>Offer acceptance <b>{dateTime(selected.offerAcceptedAt)}</b></span><span>Deposit due <b>{dateLabel(selected.depositDueAt)}</b></span><span>Deposit amount <b>{selected.depositAmount ? selected.depositCurrency+' '+selected.depositAmount : 'Not configured'}</b></span><span>Payment <b>{selected.depositPaidAt ? dateTime(selected.depositPaidAt) : 'Not recorded'}</b></span></div>
                {selected.status==='OFFERED' ? <form className="en-action-form" onSubmit={acceptOffer}><div><h3>Record offer acceptance</h3><p>Record the applicant’s confirmed response and its source reference.</p></div><input required minLength={3} maxLength={180} value={acceptanceReference} onChange={(event)=>setAcceptanceReference(event.target.value)} placeholder="Acceptance reference / call log ID"/><button disabled={!canManage||!!busy}>Record offer accepted</button></form> : null}
                {selected.status==='OFFER_ACCEPTED' ? <form className="en-action-form" onSubmit={configureDeposit}><div><h3>Configure deposit tracking</h3><p>This stores a deposit obligation; it does not charge a student or send an invoice.</p></div><div className="en-form-grid"><input required pattern="\\d{1,10}(\\.\\d{1,2})?" value={depositAmount} onChange={(event)=>setDepositAmount(event.target.value)} placeholder="Amount (e.g. 250.00)"/><input required maxLength={3} value={depositCurrency} onChange={(event)=>setDepositCurrency(event.target.value)} placeholder="Currency"/><input required type="datetime-local" value={depositDueAt} onChange={(event)=>setDepositDueAt(event.target.value)}/></div><button disabled={!canManage||!!busy}>Set deposit due</button></form> : null}
                {selected.status==='DEPOSIT_PENDING' ? <form className="en-action-form" onSubmit={recordDeposit}><div><h3>Record verified deposit</h3><p>Enter the exact configured amount and external payment reference after staff verification.</p></div><div className="en-form-grid"><input required value={paidAmount} onChange={(event)=>setPaidAmount(event.target.value)} placeholder={'Amount '+(selected.depositCurrency??'')}/><input required minLength={3} maxLength={180} value={paymentReference} onChange={(event)=>setPaymentReference(event.target.value)} placeholder="Bank / receipt reference"/></div><button disabled={!canManage||!!busy}>Confirm deposit received</button></form> : null}
                <section className="en-detail-section"><div className="en-panel-head"><div><h3>Yield tasks</h3><p>{requiredRemaining} required task(s) remaining. Required tasks must be completed or waived with a reason.</p></div><span className="en-chip">{selected.tasks.length} TASKS</span></div>
                  {selected.tasks.map((task)=><article className="en-task" key={task.id}>
                    <div className="en-task-head"><div><strong>{task.title}{task.isRequired?' *':''}</strong><small>{task.code} · due {dateLabel(task.dueAt)}</small></div><em className={statusClass(task.status)}>{titleCase(task.status)}</em></div>
                    {task.description ? <p>{task.description}</p> : null}
                    {task.notes ? <small className="en-task-note">Latest note: {task.notes}</small> : null}
                    {!['OFFER_ACCEPTANCE','DEPOSIT'].includes(task.code) && !['ENROLLED','CANCELLED'].includes(selected.status) && task.status!=='COMPLETED' && task.status!=='WAIVED' ? <div className="en-task-actions"><input value={taskNotes[task.id]??''} onChange={(event)=>setTaskNotes((current)=>({...current,[task.id]:event.target.value}))} placeholder="Optional note; required to waive"/><button disabled={!canManage||!!busy} onClick={()=>void updateTask(task,'COMPLETED')}>Complete</button><button disabled={!canManage||!!busy||!(taskNotes[task.id]??'').trim()} onClick={()=>void updateTask(task,'WAIVED')}>Waive</button></div> : null}
                  </article>)}
                </section>
                {selected.status==='DEPOSIT_PAID' ? <div className="en-confirm-box"><div><strong>Ready to confirm enrolment?</strong><small>{requiredRemaining===0?'All required yield tasks are complete or waived.':'Complete all required yield tasks before confirming.'}</small></div><button disabled={!canManage||!!busy||requiredRemaining>0} onClick={()=>void confirmEnrollment()}>Confirm enrolled</button></div> : null}
                {selected.status==='ENROLLED' ? <div className="en-confirmed">Enrolment confirmed by staff on {dateTime(selected.enrolledAt)}.</div> : null}
              </>}
            </section>
          </div> : null}

          {tab === 'reminders' ? <section className="en-panel"><div className="en-panel-head"><div><h2>In-app yield reminders</h2><p>Upcoming and overdue required tasks. These records do not send email or SMS.</p></div><button className="en-primary-button" disabled={!canManage||!!busy} onClick={()=>void refreshReminders()}>Refresh queue</button></div>
            {reminders.map((item)=><article className="en-reminder-card" key={item.id}><div><strong>{item.task.title}</strong><small>{item.task.enrollment.application.prospect.firstName} {item.task.enrollment.application.prospect.lastName} · {item.task.enrollment.application.offering.program.code} · due {dateLabel(item.task.dueAt)}</small></div><em className={statusClass(item.reminderType)}>{titleCase(item.reminderType)}</em><div className="en-reminder-actions"><button disabled={!canManage||!!busy} onClick={()=>void updateReminder(item,'ACKNOWLEDGED')}>Acknowledge</button><button disabled={!canManage||!!busy} onClick={()=>void updateReminder(item,'DISMISSED')}>Dismiss</button></div></article>)}
            {!reminders.length ? <div className="en-empty">No pending reminders. Refresh the queue to derive alerts from upcoming and overdue tasks.</div> : null}
          </section> : null}

          {tab === 'analytics' ? <div className="en-grid">
            <section className="en-panel en-panel-wide"><div className="en-panel-head"><div><h2>Student journey funnel</h2><p>Counts are based on current persisted records. They are not deduplicated across different applications by the same prospect.</p></div><span className="en-chip">RECORD-DERIVED</span></div>
              <div className="en-funnel en-funnel-large">{[
                ['Prospects',analytics?.funnel.prospects],['Inquiries',analytics?.funnel.inquiries],['Applicants',analytics?.funnel.applicants],['Applications',analytics?.funnel.applications],['Admitted',analytics?.funnel.admitted],['Offers accepted',analytics?.funnel.offersAccepted],['Deposits paid',analytics?.funnel.depositsPaid],['Enrolled',analytics?.funnel.enrolled],
              ].map(([label,value])=><div key={String(label)}><span>{label}</span><strong>{value??'—'}</strong></div>)}</div>
            </section>
            <section className="en-panel"><div className="en-panel-head"><div><h2>Conversion rates</h2><p>Stage-to-stage ratios</p></div></div>
              {Object.entries(analytics?.conversionRates??{}).map(([key,value])=><div className="en-rate-row" key={key}><span>{titleCase(key.replace('Percent',''))}</span><strong>{value}%</strong></div>)}
            </section>
            <section className="en-panel"><div className="en-panel-head"><div><h2>Campaign conversions</h2><p>Attributed to explicit marketing conversion events.</p></div></div>
              {(analytics?.campaignConversions??[]).map((item)=><div className="en-campaign-row" key={item.campaignId}><span><strong>{item.name}</strong><small>{item.conversionEvents} events · {item.code}</small></span><b>{item.convertedProspects} prospects</b></div>)}
              {!analytics?.campaignConversions.length?<div className="en-empty">No campaign conversions recorded.</div>:null}
            </section>
            <section className="en-panel"><div className="en-panel-head"><div><h2>Prospect sources</h2><p>Counts by original CRM source</p></div></div>
              {Object.entries(analytics?.prospectSources??{}).map(([key,value])=><div className="en-rate-row" key={key}><span>{titleCase(key)}</span><strong>{value}</strong></div>)}
            </section>
          </div> : null}

          <footer className="en-footer"><span>EDMO University OS · Enrollment and yield</span><span>Fictional data only · No payment processing · No outbound reminders</span></footer>
        </div>
      </section>
    </main>
  );
}
