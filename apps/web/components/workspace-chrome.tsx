import Link from 'next/link';
import {
  ClipboardCheck,
  GraduationCap,
  LayoutDashboard,
  Megaphone,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react';
import type { ReactNode } from 'react';

type WorkspaceChromeProps = {
  pathname: string;
  children: ReactNode;
};

const navigation = [
  { href: '/', label: 'Overview', icon: LayoutDashboard },
  { href: '/marketing', label: 'Marketing', description: 'Campaigns and prospect CRM', icon: Megaphone },
  { href: '/student-engagement', label: 'Student engagement', description: 'Student conversations', icon: MessageCircle },
  { href: '/admissions', label: 'Admissions', description: 'Applications and review', icon: ClipboardCheck },
  { href: '/enrollment', label: 'Enrollment and yield', description: 'Offers and conversion', icon: GraduationCap },
];

function isActive(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(href + '/');
}

export function WorkspaceChrome({ pathname, children }: WorkspaceChromeProps) {
  const isWorkspaceRoute = navigation.some(({ href }) => isActive(pathname, href));
  if (!isWorkspaceRoute || pathname === '/student-chat') return <>{children}</>;

  return (
    <div className="edmo-workspace-frame">
      <aside className="edmo-workspace-sidebar">
        <Link className="edmo-workspace-brand" href="/" aria-label="EDMO University OS home">
          <span className="edmo-workspace-brand-mark">E</span>
          <span className="edmo-workspace-brand-copy">
            <strong>edmo<span>.</span></strong>
            <small>UNIVERSITY OS</small>
          </span>
        </Link>

        <div className="edmo-workspace-tenant">
          <span className="edmo-workspace-tenant-mark">N</span>
          <span>
            <strong>Northstar University</strong>
            <small>Demo institution</small>
          </span>
        </div>

        <div className="edmo-workspace-nav-label">WORKSPACE</div>
        <nav className="edmo-workspace-nav" aria-label="Primary workspace navigation">
          {navigation.map(({ href, label, description, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                className={'edmo-workspace-nav-link' + (active ? ' active' : '')}
                href={href}
                key={href}
                aria-current={active ? 'page' : undefined}
                title={description}
              >
                <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="edmo-workspace-sidebar-bottom">
          <div className="edmo-workspace-safety">
            <span><ShieldCheck size={17} strokeWidth={1.9}/></span>
            <div>
              <strong>Human-led operations</strong>
              <small>Staff retain final authority</small>
            </div>
          </div>
          <div className="edmo-workspace-environment"><i /> Prototype environment</div>
        </div>
      </aside>

      <div className="edmo-workspace-main">
        <div className="edmo-workspace-route-content">{children}</div>
      </div>
    </div>
  );
}
