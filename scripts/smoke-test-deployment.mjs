const base = process.env.EDMO_WEB_URL?.replace(/\/+$/, '');
const email = process.env.SMOKE_STAFF_EMAIL;
const password = process.env.SMOKE_STAFF_PASSWORD;

if (!base || !email || !password) {
  console.error('Set EDMO_WEB_URL, SMOKE_STAFF_EMAIL and SMOKE_STAFF_PASSWORD.');
  process.exit(2);
}

const origin = new URL(base);
if (origin.protocol !== 'https:') {
  throw new Error('EDMO_WEB_URL must use HTTPS.');
}

async function expectStatus(label, response, expected) {
  if (response.status !== expected) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(label + ': expected HTTP ' + expected + ', received ' + response.status + '. ' + detail);
  }
  console.info('PASS ' + label + ' (' + response.status + ')');
}

for (const route of ['/', '/login', '/marketing', '/admissions']) {
  const response = await fetch(new URL(route, base), { redirect: 'manual' });
  if (![200, 307, 308].includes(response.status)) {
    await expectStatus('web route ' + route, response, 200);
  }
  console.info('PASS web route ' + route + ' (' + response.status + ')');
}

const readinessResponse = await fetch(new URL('/api/health/ready', base), { cache: 'no-store' });
await expectStatus('API readiness through same-origin proxy', readinessResponse, 200);
const readiness = await readinessResponse.json();
if (readiness.status !== 'ready' || readiness.checks?.database !== 'ok' || readiness.checks?.redis !== 'ok') {
  throw new Error('API readiness payload did not confirm both PostgreSQL and Redis.');
}
console.info('PASS PostgreSQL and Redis readiness');

const unauthenticated = await fetch(new URL('/api/agent-runs', base), { cache: 'no-store' });
await expectStatus('agent-run API rejects unauthenticated requests', unauthenticated, 401);

const loginResponse = await fetch(new URL('/api/auth/login', base), {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email, password }),
  cache: 'no-store',
});
await expectStatus('staff login', loginResponse, 201);
const loginPayload = await loginResponse.json();
const cookies = typeof loginResponse.headers.getSetCookie === 'function'
  ? loginResponse.headers.getSetCookie()
  : [loginResponse.headers.get('set-cookie') ?? ''];
const cookieHeader = cookies.map((value) => value.split(';', 1)[0]).filter(Boolean).join('; ');
if (!cookieHeader.includes('edmo_session=')) {
  throw new Error('Login response did not forward the HttpOnly staff session cookie.');
}
if (!loginPayload.selectedMembershipId) {
  throw new Error('Smoke-test user must have exactly one active membership for this simple login check.');
}
console.info('PASS HttpOnly session cookie returned through Next.js proxy');

const sessionResponse = await fetch(new URL('/api/auth/session', base), {
  headers: { cookie: cookieHeader },
  cache: 'no-store',
});
await expectStatus('authenticated session lookup', sessionResponse, 200);
const sessionPayload = await sessionResponse.json();
if (!sessionPayload.selectedMembership || sessionPayload.user?.email?.toLowerCase() !== email.toLowerCase()) {
  throw new Error('Authenticated session did not return the expected user and active membership.');
}
console.info('PASS authenticated membership context');

const runsResponse = await fetch(new URL('/api/agent-runs', base), {
  headers: { cookie: cookieHeader },
  cache: 'no-store',
});
await expectStatus('authenticated agent-run list', runsResponse, 200);
if (!Array.isArray(await runsResponse.json())) {
  throw new Error('Agent-run endpoint did not return a list.');
}
console.info('PASS authenticated agent-run API');

const logoutResponse = await fetch(new URL('/api/auth/logout', base), {
  method: 'POST',
  headers: { cookie: cookieHeader },
  cache: 'no-store',
});
await expectStatus('staff logout', logoutResponse, 201);

const revokedSession = await fetch(new URL('/api/auth/session', base), {
  headers: { cookie: cookieHeader },
  cache: 'no-store',
});
await expectStatus('revoked session is rejected', revokedSession, 401);

console.info('All Render deployment smoke checks passed.');
