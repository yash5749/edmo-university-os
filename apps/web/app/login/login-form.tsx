'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { API_BASE, apiFetch } from '@/lib/api';

type Membership = {
  id: string;
  institutionId: string;
  role: string;
  institution: { id: string; name: string; slug: string };
};
type LoginResult = {
  memberships: Membership[];
  selectedMembershipId: string | null;
};
type SessionResult = {
  memberships: Membership[];
  selectedMembershipId: string | null;
  selectedMembership?: Membership | null;
};

export default function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [selected, setSelected] = useState('');
  const [choosingMembership, setChoosingMembership] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('select') !== 'membership') return;
    let active = true;
    void apiFetch(API_BASE + '/auth/session', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Sign in before selecting an institution.');
        return response.json() as Promise<SessionResult>;
      })
      .then((session) => {
        if (!active) return;
        setMemberships(session.memberships);
        setSelected(session.memberships[0]?.id ?? '');
        setChoosingMembership(true);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Could not load institution memberships.');
      });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch(API_BASE + '/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
        cache: 'no-store',
      });
      const payload = await response.json().catch(() => ({})) as LoginResult & { message?: string | string[] };
      if (!response.ok) throw new Error(Array.isArray(payload.message) ? payload.message.join(', ') : payload.message || 'Sign-in failed.');
      if (payload.selectedMembershipId) router.replace('/');
      else {
        setMemberships(payload.memberships);
        setSelected(payload.memberships[0]?.id ?? '');
        setChoosingMembership(true);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  async function chooseMembership() {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch(API_BASE + '/auth/membership', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ membershipId: selected }),
      });
      const payload = await response.json().catch(() => ({})) as { message?: string | string[] };
      if (!response.ok) throw new Error(Array.isArray(payload.message) ? payload.message.join(', ') : payload.message || 'Membership selection failed.');
      router.replace('/');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Membership selection failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <div className="auth-brand"><div className="auth-brand-mark">E</div><div><strong>edmo.</strong><div className="brand-caption">UNIVERSITY OS</div></div></div>
        {choosingMembership ? (
          <>
            <h1>Select institution</h1>
            <p>Choose the active university membership that should define your workspace access.</p>
            <div className="auth-membership-list">
              {memberships.map((membership) => (
                <button key={membership.id} type="button" className="auth-membership-option"
                  onClick={() => setSelected(membership.id)} aria-pressed={selected === membership.id}>
                  <strong>{membership.institution.name}</strong>
                  <span>{membership.role.replaceAll('_', ' ')}</span>
                </button>
              ))}
            </div>
            <button type="button" className="auth-submit" disabled={!selected || busy} onClick={() => void chooseMembership()}>
              {busy ? 'Selecting…' : 'Continue'}
            </button>
          </>
        ) : (
          <>
            <h1>Staff sign in</h1>
            <p>Use your university staff account. Access is scoped to an active institution membership.</p>
            <form onSubmit={submit}>
              <label className="auth-field">Work email
                <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required />
              </label>
              <label className="auth-field">Password
                <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
              </label>
              <button className="auth-submit" type="submit" disabled={busy || !email || password.length < 12}>
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          </>
        )}
        {error ? <div className="auth-error" role="alert">{error}</div> : null}
        <div className="auth-footer">Session cookies are HttpOnly and cannot be read by browser JavaScript. Contact your institution administrator for account access.</div>
      </section>
    </main>
  );
}
