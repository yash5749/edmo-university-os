import 'reflect-metadata';
import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { createPrismaAdapter, PrismaClient } from '@edmo/database';
import { AuthService } from './auth.service.js';
import { StaffAuthGuard } from './staff-auth.guard.js';
import type { ExecutionContext } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service.js';

dotenv.config({ path: resolve(process.cwd(), '../../.env') });
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required for authentication verification.');
const prisma = new PrismaClient({ adapter: createPrismaAdapter(url) });

async function expectReject(action: () => Promise<unknown>, label: string): Promise<void> {
  let rejected = false;
  try { await action(); } catch { rejected = true; }
  if (!rejected) throw new Error(label + ' should have been rejected.');
}


function executionContext(request: Record<string, unknown>): ExecutionContext {
  return {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

async function main(): Promise<void> {
  const auth = new AuthService(prisma as unknown as PrismaService);
  const email = 'admin@northstar.example';
  const password = process.env.DEMO_STAFF_PASSWORD ?? 'NorthstarDemo!2027';
  const result = await auth.login(email, password, 'edmo-auth-verifier');
  try {
    if (!result.token || result.token.length < 40) throw new Error('Login did not issue a high-entropy opaque token.');
    const stored = await prisma.authSession.findUnique({ where: { id: result.sessionId } });
    if (!stored || stored.tokenHash === result.token || stored.tokenHash.length !== 64) {
      throw new Error('Session persistence must contain only the token digest.');
    }
    const principal = await auth.authenticate(result.token);
    if (principal.userId !== result.user.id || !principal.membershipId) {
      throw new Error('Session did not resolve the expected user and active membership.');
    }
    const session = await auth.sessionInfo(result.token);
    if (!session.memberships.length || session.selectedMembershipId !== principal.membershipId) {
      throw new Error('Session membership information is inconsistent.');
    }
    await expectReject(() => auth.login(email, 'incorrect-password'), 'Invalid credentials');
    await expectReject(() => auth.selectMembership(result.token, '00000000-0000-4000-8000-000000000000'), 'Foreign membership selection');

    const originalNodeEnv = process.env.NODE_ENV;
    const originalWebOrigin = process.env.WEB_ORIGIN;
    process.env.NODE_ENV = 'production';
    process.env.WEB_ORIGIN = 'https://university.example';
    const guard = new StaffAuthGuard(auth);
    try {
      const forgedHeaders = {
        path: '/api/enrollment/staff/dashboard',
        method: 'GET',
        headers: {
          'x-institution-id': '00000000-0000-4000-8000-000000000000',
          'x-membership-id': '00000000-0000-4000-8000-000000000000',
        },
      };
      await expectReject(() => guard.canActivate(executionContext(forgedHeaders)), 'Production request with only forged tenant headers');

      const authenticatedRequest: Record<string, unknown> = {
        path: '/api/enrollment/staff/dashboard',
        method: 'GET',
        headers: {
          cookie: 'edmo_session=' + encodeURIComponent(result.token),
          'x-institution-id': '00000000-0000-4000-8000-000000000000',
          'x-membership-id': '00000000-0000-4000-8000-000000000000',
        },
      };
      const allowed = await guard.canActivate(executionContext(authenticatedRequest));
      const resolved = authenticatedRequest.staffContext as { institutionId: string; membershipId: string } | undefined;
      if (!allowed || resolved?.institutionId !== principal.institutionId || resolved.membershipId !== principal.membershipId) {
        throw new Error('The production guard did not resolve tenant scope from the session.');
      }

      const crossOriginRequest = {
        path: '/api/enrollment/staff/deposit',
        method: 'POST',
        headers: {
          cookie: 'edmo_session=' + encodeURIComponent(result.token),
          origin: 'https://attacker.example',
        },
      };
      await expectReject(() => guard.canActivate(executionContext(crossOriginRequest)), 'Cross-origin state-changing request');
    } finally {
      if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = originalNodeEnv;
      if (originalWebOrigin === undefined) delete process.env.WEB_ORIGIN;
      else process.env.WEB_ORIGIN = originalWebOrigin;
    }

    await auth.logout(result.token);
    await expectReject(() => auth.authenticate(result.token), 'Revoked session');
    console.info('Authentication verification passed: credential validation, hashed token storage, membership context, membership isolation and revocation.');
  } finally {
    await prisma.authSession.deleteMany({ where: { id: result.sessionId } });
  }
}

main().catch((error: unknown) => {
  console.error('Authentication verification failed:', error);
  process.exitCode = 1;
}).finally(async () => {
  await prisma.$disconnect();
});
