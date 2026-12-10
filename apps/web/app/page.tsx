const metrics = [
  { label: 'Prospective students', value: '4,826', change: '+12.8%', note: 'Sample demo data' },
  { label: 'Active applications', value: '1,284', change: '+8.4%', note: 'Fall 2027 cycle' },
  { label: 'Awaiting review', value: '186', change: '24 new', note: 'Reviewer queue' },
  { label: 'Enrollment yield', value: '31.6%', change: '+2.1 pts', note: 'Illustrative metric' },
];

const funnel = [
  { label: 'Prospects', count: '4,826', width: '100%', color: 'var(--blue)' },
  { label: 'Inquiries', count: '2,940', width: '76%', color: 'var(--cyan)' },
  { label: 'Applicants', count: '1,284', width: '53%', color: 'var(--violet)' },
  { label: 'Admitted', count: '642', width: '35%', color: 'var(--amber)' },
  { label: 'Enrolled', count: '203', width: '19%', color: 'var(--green)' },
];

const agents = [
  { name: 'Growth Intelligence', detail: 'Market analysis completed', status: 'Completed', tone: 'green', initials: 'GI' },
  { name: 'Marketing Operations', detail: 'Fall 2027 campaign draft', status: 'Needs approval', tone: 'amber', initials: 'MO' },
  { name: 'Student Engagement', detail: '12 inquiries categorized', status: 'Running', tone: 'blue', initials: 'SE' },
  { name: 'Admissions Operations', detail: '18 documents extracted', status: 'Completed', tone: 'green', initials: 'AO' },
];

const approvals = [
  { title: 'Fall 2027 CS recruitment campaign', owner: 'Marketing Operations', type: 'External communication', time: '8 min ago' },
  { title: 'Transcript extraction · APP-2027-0184', owner: 'Admissions Operations', type: 'Document verification', time: '21 min ago' },
  { title: 'Admitted student follow-up sequence', owner: 'Enrollment Success', type: 'External communication', time: '36 min ago' },
];

function MetricCard({ metric }: { metric: (typeof metrics)[number] }) {
  return (
    <article className="metric-card">
      <span className="metric-label">{metric.label}</span>
      <div className="metric-value-row">
        <strong>{metric.value}</strong>
        <span className="metric-change">{metric.change}</span>
      </div>
      <span className="metric-note">{metric.note}</span>
    </article>
  );
}

export default function HomePage() {
  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-mark">E</div>
          <div>
            <div className="brand-name">edmo<span>.</span></div>
            <div className="brand-caption">UNIVERSITY OS</div>
          </div>
        </div>
        <div className="workspace-switcher">
          <div className="university-avatar">N</div>
          <div className="workspace-copy"><strong>Northstar University</strong><span>Demo institution</span></div>
          <span className="chevron">⌄</span>
        </div>
        <div className="nav-section-label">WORKSPACE</div>
        <nav className="primary-nav" aria-label="Main navigation">
          <a className="nav-item active" href="#overview"><span>▦</span>Overview</a>
          <a className="nav-item" href="#marketing"><span>◈</span>Marketing</a>
          <a className="nav-item" href="#prospects"><span>◉</span>Prospect CRM</a>
          <a className="nav-item" href="#engagement"><span>◇</span>Student engagement</a>
          <a className="nav-item" href="#admissions"><span>▤</span>Admissions</a>
          <a className="nav-item" href="#enrollment"><span>⌂</span>Enrollment</a>
          <a className="nav-item" href="#analytics"><span>▥</span>Analytics</a>
        </nav>
        <div className="nav-section-label agent-label">AI OPERATIONS</div>
        <nav className="primary-nav" aria-label="AI operations navigation">
          <a className="nav-item" href="#agents"><span>✳</span>Agent workspace <b>5</b></a>
          <a className="nav-item" href="#approvals"><span>✓</span>Approvals <b className="attention">3</b></a>
          <a className="nav-item" href="#activity"><span>↗</span>Execution history</a>
        </nav>
        <div className="sidebar-bottom">
          <div className="environment-pill"><i />Prototype environment</div>
          <div className="profile-row">
            <div className="profile-avatar">YA</div>
            <div className="profile-copy"><strong>University Admin</strong><span>Administrator</span></div>
          </div>
        </div>
      </aside>

      <section className="main-area" id="overview">
        <header className="topbar">
          <div className="breadcrumb">Workspace <span>/</span> Overview</div>
          <div className="topbar-actions"><span className="cycle-chip"><i />Fall 2027 cycle</span><span className="topbar-avatar">YA</span></div>
        </header>

        <div className="page-content">
          <section className="welcome-row">
            <div>
              <div className="eyebrow">THURSDAY, DECEMBER 10, 2026</div>
              <h1>University command center</h1>
              <p>What is happening across your marketing and admissions operations.</p>
            </div>
            <div className="welcome-actions"><button className="secondary-button" disabled>View reports</button><button className="primary-button" disabled>New AI task</button></div>
          </section>

          <section className="metric-grid" aria-label="Key performance indicators">
            {metrics.map((metric) => <MetricCard key={metric.label} metric={metric} />)}
          </section>

          <section className="command-card">
            <div className="command-orb">✳</div>
            <div className="command-copy">
              <div className="command-kicker">EDMO INTELLIGENCE</div>
              <h2>Give your AI workforce an objective</h2>
              <p>The orchestrator will plan the work, coordinate agents and keep staff in control.</p>
              <div className="command-input-wrap">
                <span className="command-spark">✳</span>
                <span className="command-placeholder">Agent command interface is part of the orchestration milestone.</span>
                <button className="command-submit" disabled aria-label="Submit task">↑</button>
              </div>
              <div className="suggestion-row"><span>Future workflows:</span><span className="suggestion-chip">Recruitment campaign</span><span className="suggestion-chip">Incomplete applications</span><span className="suggestion-chip">Enrollment follow-up</span></div>
            </div>
          </section>

          <div className="content-grid">
            <section className="panel">
              <div className="panel-heading"><div><h3>Enrollment funnel</h3><p>Student progression across Fall 2027</p></div><span className="panel-tag">DEMO DATA</span></div>
              <div className="funnel-summary"><strong>4,826</strong><span>total prospects</span></div>
              <div className="funnel-list">
                {funnel.map((stage) => <div className="funnel-row" key={stage.label}><div className="funnel-row-top"><span>{stage.label}</span><strong>{stage.count}</strong></div><div className="funnel-track"><div className="funnel-fill" style={{ width: stage.width, background: stage.color }} /></div></div>)}
              </div>
              <div className="panel-footnote">Illustrative figures only; not connected to a live university.</div>
            </section>

            <section className="panel" id="agents">
              <div className="panel-heading"><div><h3>Agent workforce</h3><p>Specialists across enrollment operations</p></div><span className="live-indicator"><i />SCAFFOLD</span></div>
              <div className="agent-list">
                {agents.map((agent) => <div className="agent-row" key={agent.name}><div className={'agent-avatar ' + agent.tone}>{agent.initials}</div><div className="agent-copy"><strong>{agent.name}</strong><span>{agent.detail}</span></div><div className="agent-meta"><span className={'status-tag ' + agent.tone}>{agent.status}</span></div></div>)}
              </div>
              <div className="panel-footnote">Illustrative status entries; agent execution is not implemented yet.</div>
            </section>

            <section className="panel" id="approvals">
              <div className="panel-heading"><div><h3>Approval inbox preview</h3><p>Examples of actions requiring authorization</p></div><span className="approval-count">03</span></div>
              <div className="approval-list">
                {approvals.map((item) => <div className="approval-row" key={item.title}><div className="approval-mark">!</div><div className="approval-copy"><strong>{item.title}</strong><span>{item.owner} · {item.type}</span></div><small>{item.time}</small></div>)}
              </div>
              <div className="panel-footnote">Example approval records; not live requests.</div>
            </section>

            <section className="panel" id="activity">
              <div className="panel-heading"><div><h3>Operational principles</h3><p>How autonomous work stays accountable</p></div></div>
              <div className="principle-list">
                <div><span className="principle-icon green">✓</span><div><strong>Human control for consequential actions</strong><small>Campaign sends and admissions decisions require authorization.</small></div></div>
                <div><span className="principle-icon blue">↻</span><div><strong>Traceable agent execution</strong><small>Plans, tool calls, outcomes and failures are recorded.</small></div></div>
                <div><span className="principle-icon violet">⌑</span><div><strong>University data stays authoritative</strong><small>Agents operate through validated backend services.</small></div></div>
              </div>
            </section>
          </div>

          <footer className="page-footer"><span>EDMO University OS · Prototype build 0.1.0</span><span>Demo data only · Not for real student records</span></footer>
        </div>
      </section>
    </main>
  );
}
