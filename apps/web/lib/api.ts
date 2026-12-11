export const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/+$/, '');

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  return fetch(input, { ...init, credentials: 'include' });
}

type SessionMembership = {
  id: string;
  institutionId: string;
  role: string;
  institution: { id: string; name: string; slug: string };
};
type StaffSession = {
  user: { id: string; email: string; displayName: string };
  memberships: SessionMembership[];
  selectedMembershipId: string | null;
  selectedMembership: SessionMembership | null;
};

export async function loadStaffContext<T extends {
  institution: { id: string; name: string };
  memberships: Array<{ id: string; role: string; user: { displayName: string; email: string } }>;
}>(demoContextPath: string): Promise<T> {
  if (process.env.NODE_ENV !== 'production') {
    const response = await apiFetch(API_BASE + demoContextPath, { cache: 'no-store' });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.message || 'Could not load local demo context.');
    return payload as T;
  }

  const response = await apiFetch(API_BASE + '/auth/session', { cache: 'no-store' });
  if (response.status === 401) {
    window.location.replace('/login');
    throw new Error('Sign in is required to open this workspace.');
  }
  const session = await response.json().catch(() => ({})) as StaffSession;
  if (!response.ok) throw new Error('Could not verify the staff session.');
  if (!session.selectedMembership) {
    window.location.replace('/login?select=membership');
    throw new Error('Select an active institution membership to continue.');
  }
  return {
    institution: session.selectedMembership.institution,
    memberships: [{
      id: session.selectedMembership.id,
      role: session.selectedMembership.role,
      user: { displayName: session.user.displayName, email: session.user.email },
    }],
  } as unknown as T;
}
