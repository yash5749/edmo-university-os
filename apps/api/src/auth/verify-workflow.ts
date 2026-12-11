import 'reflect-metadata';
import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { createPrismaAdapter, PrismaClient } from '@edmo/database';
import { AuthService } from './auth.service.js';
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
