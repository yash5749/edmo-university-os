import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChartNoAxesCombined,
  CheckCircle2,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Megaphone,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Users,
  Workflow,
  Settings,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const metrics = [
  { label: 'Prospective students', value: '4,826', change: '+12.8%', note: 'Sample demo data', icon: Users },
  { label: 'Active applications', value: '1,284', change: '+8.4%', note: 'Fall 2027 cycle', icon: FileText },
  { label: 'Awaiting review', value: '186', change: '24 new', note: 'Reviewer queue', icon: Activity },
  { label: 'Enrollment yield', value: '31.6%', change: '+2.1 pts', note: 'Illustrative metric', icon: GraduationCap },
];

const funnel = [
  { label: 'Prospects', count: '4,826', width: '100%', tone: 'blue' },
  { label: 'Inquiries', count: '2,940', width: '76%', tone: 'cyan' },
  { label: 'Applicants', count: '1,284', width: '53%', tone: 'violet' },
  { label: 'Admitted', count: '642', width: '35%', tone: 'amber' },
  { label: 'Enrolled', count: '203', width: '19%', tone: 'green' },
];

const agents = [
  { name: 'Growth Intelligence', detail: 'Market analysis completed', status: 'Completed', tone: 'success', initials: 'GI' },
  { name: 'Marketing Operations', detail: 'Fall 2027 campaign workflow', status: 'Available', tone: 'warning', initials: 'MO' },
  { name: 'Student Engagement', detail: 'Knowledge assistant online', status: 'Available', tone: 'info', initials: 'SE' },
  { name: 'Admissions Operations', detail: 'Application workflows ready', status: 'Foundation', tone: 'success', initials: 'AO' },
];

const workflows = [
  { title: 'Recruitment campaigns', detail: 'Create and review consent-aware campaigns', href: '/marketing', icon: Megaphone },
  { title: 'Student conversations', detail: 'Answer questions from approved university sources', href: '/student-chat', icon: MessageCircle },
  { title: 'Admissions review', detail: 'Review documents and record staff decisions', href: '/admissions', icon: FileText },
  { title: 'Enrollment and yield', detail: 'Track offers, deposits and outstanding tasks', href: '/enrollment', icon: GraduationCap },
];

const navigation = [
  { label: 'Overview', href: '/', icon: LayoutDashboard },
  { label: 'Marketing', href: '/marketing', icon: Megaphone },
  { label: 'Prospect CRM', href: '/marketing', icon: Users },
  { label: 'Student engagement', href: '/student-engagement', icon: MessageCircle },
  { label: 'Admissions', href: '/admissions', icon: FileText },
  { label: 'Enrollment and yield', href: '/enrollment', icon: GraduationCap },
  { label: 'Analytics', href: '/enrollment#analytics', icon: ChartNoAxesCombined },
];

export default function HomePage() {
  return (
    <main className="app-shell home-shell">
      <aside className="sidebar home-sidebar">
        <a className="brand-lockup" href="/" aria-label="EDMO home">
          <div className="brand-mark">E</div>
          <div><div className="brand-name">edmo<span>.</span></div><div className="brand-caption">UNIVERSITY OS</div></div>
        </a>

        <div className="workspace-switcher home-workspace-switcher">
          <div className="university-avatar">N</div>
          <div className="workspace-copy"><strong>Northstar University</strong><span>Demo institution</span></div>
        </div>

        <div className="nav-section-label">WORKSPACE</div>
        <nav className="primary-nav home-primary-nav" aria-label="Main navigation">
          {navigation.map(({ label, href, icon: Icon }, index) => (
            <a className={`nav-item ${index === 0 ? 'active' : ''}`} href={href} key={label} aria-current={index === 0 ? 'page' : undefined}>
              <Icon size={17} strokeWidth={1.8} /><span className="home-nav-label">{label}</span>
            </a>
          ))}
        </nav>

        <div className="nav-section-label agent-label">OPERATIONS</div>
        <nav className="primary-nav" aria-label="Operations navigation">
          <a className="nav-item" href="#agents"><Workflow size={17} strokeWidth={1.8}/><span className="home-nav-label">Agent workforce</span></a>
          <a className="nav-item" href="/marketing"><CheckCircle2 size={17} strokeWidth={1.8}/><span className="home-nav-label">Campaign approvals</span></a>
          <a className="nav-item" href="/student-engagement"><ShieldCheck size={17} strokeWidth={1.8}/><span className="home-nav-label">Knowledge sources</span></a>
        </nav>

        <div className="sidebar-bottom">
          <div className="environment-pill"><i/>Prototype environment</div>
          <div className="profile-row"><div className="profile-avatar">YA</div><div className="profile-copy"><strong>University Admin</strong><span>Administrator</span></div><Settings size={16}/></div>
        </div>
      </aside>

      <section className="main-area" id="overview">
        <header className="topbar home-topbar">
          <div className="breadcrumb">Workspace <span>/</span> Overview</div>
          <div className="topbar-actions">
            <span className="cycle-chip"><CalendarDays size={13}/>Fall 2027 cycle</span>
            <a className="topbar-avatar" href="/login" aria-label="Staff account">YA</a>
          </div>
        </header>

        <div className="page-content home-content">
          <section className="welcome-row home-welcome-row">
            <div>
              <div className="eyebrow">UNIVERSITY OPERATIONS <span className="home-eyebrow-dot">/</span> OVERVIEW</div>
              <h1>Good afternoon, University Admin</h1>
              <p>Your university operations, in one place.</p>
            </div>
            <div className="welcome-actions">
              <ButtonLink variant="secondary" href="/login">Switch account</ButtonLink>
              <ButtonLink variant="primary" href="/marketing"><Sparkles size={15}/>Open marketing</ButtonLink>
            </div>
          </section>

          <section className="metric-grid home-metric-grid" aria-label="Key performance indicators">
            {metrics.map((metric) => {
              const Icon = metric.icon;
              return (
                <Card className="metric-card home-metric-card" key={metric.label}>
                  <div className="home-metric-top"><span className="metric-label">{metric.label}</span><span className="home-metric-icon"><Icon size={17} strokeWidth={1.8}/></span></div>
                  <div className="metric-value-row"><strong>{metric.value}</strong><Badge tone="success">{metric.change}</Badge></div>
                  <span className="metric-note">{metric.note}</span>
                </Card>
              );
            })}
          </section>

          <section className="home-section-heading">
            <div><h2>Operational overview</h2><p>Sample metrics and available university workflows.</p></div>
            <Badge tone="info">DEMO ENVIRONMENT</Badge>
          </section>

          <div className="home-content-grid">
            <Card className="home-funnel-card">
              <CardHeader>
                <div><CardTitle>Enrollment funnel</CardTitle><CardDescription>Student progression · Fall 2027</CardDescription></div>
                <a className="home-inline-link" href="/enrollment#analytics">View analytics <ArrowUpRight size={14}/></a>
              </CardHeader>
              <CardContent>
                <div className="home-funnel-total"><strong>4,826</strong><span>total prospects in sample data</span></div>
                <div className="funnel-list">{funnel.map((stage) => (
                  <div className="funnel-row" key={stage.label}>
                    <div className="funnel-row-top"><span>{stage.label}</span><strong>{stage.count}</strong></div>
                    <div className="funnel-track"><div className={`funnel-fill home-funnel-fill ${stage.tone}`} style={{ width: stage.width }}/></div>
                  </div>
                ))}</div>
                <div className="panel-footnote">Illustrative figures only; not connected to a live university.</div>
              </CardContent>
            </Card>

            <Card className="home-agents-card" id="agents">
              <CardHeader>
                <div><CardTitle>Operations workforce</CardTitle><CardDescription>Specialist workflows across the institution</CardDescription></div>
                <Badge tone="success"><span className="home-live-dot"/>Systems ready</Badge>
              </CardHeader>
              <CardContent>
                <div className="home-agent-list">{agents.map((agent) => (
                  <div className="home-agent-row" key={agent.name}>
                    <div className="home-agent-avatar">{agent.initials}</div>
                    <div className="home-agent-copy"><strong>{agent.name}</strong><span>{agent.detail}</span></div>
                    <Badge tone={agent.tone as 'success' | 'warning' | 'info'}>{agent.status}</Badge>
                  </div>
                ))}</div>
                <div className="panel-footnote">Availability labels describe the local prototype workspace, not live autonomous agents.</div>
              </CardContent>
            </Card>
          </div>

          <section className="home-workflows-section">
            <div className="home-section-heading">
              <div><h2>Workspaces</h2><p>Continue with a university operations workflow.</p></div>
            </div>
            <div className="home-workflow-grid">
              {workflows.map(({ title, detail, href, icon: Icon }) => (
                <a className="home-workflow-card" href={href} key={title}>
                  <span className="home-workflow-icon"><Icon size={18}/></span>
                  <span className="home-workflow-copy"><strong>{title}</strong><small>{detail}</small></span>
                  <ArrowRight size={16} className="home-workflow-arrow"/>
                </a>
              ))}
            </div>
          </section>

          <Card className="home-trust-card">
            <span className="home-trust-icon"><ShieldCheck size={19}/></span>
            <div><strong>Human-led, auditable operations</strong><p>AI supports routine work. Admissions decisions, approvals and student follow-up remain attributable to authorized staff.</p></div>
            <a href="/student-engagement">Review safeguards <ArrowUpRight size={14}/></a>
          </Card>
          <footer className="page-footer home-footer"><span>EDMO University OS · Prototype build 0.1.0</span><span>Fictional institution · Do not use real student records</span></footer>
        </div>
      </section>
    </main>
  );
}
