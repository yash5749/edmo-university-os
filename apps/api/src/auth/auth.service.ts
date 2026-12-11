import { Injectable, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';

export const STAFF_SESSION_COOKIE = 'edmo_session';
export const STAFF_SESSION_DURATION_MS = 12 * 60 * 60 * 1000;
function digest(token: string): string { return createHash('sha256').update(token).digest('hex'); }

function verifyPassword(password: string, encoded: string | null): boolean {
  if (!encoded) return false;
  const [algorithm, salt, expectedHex] = encoded.split('$');
  if (algorithm !== 'scrypt' || !salt || !expectedHex || !/^[a-f0-9]{128}$/i.test(expectedHex)) return false;
  const actual = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}
  readSessionToken(cookieHeader: string | undefined): string | null {
    if (!cookieHeader) return null;
    for (const item of cookieHeader.split(';')) {
      const separator = item.indexOf('=');
      if (separator < 0 || item.slice(0, separator).trim() !== STAFF_SESSION_COOKIE) continue;
      try {
        const token = decodeURIComponent(item.slice(separator + 1).trim());
        return /^[A-Za-z0-9_-]{40,100}$/.test(token) ? token : null;
      } catch { return null; }
    }
    return null;
  }
  async login(email: string, password: string, userAgent?: string) {
    const user = await this.prisma.user.findUnique({
      where: { emailNormalized: email.trim().toLowerCase() },
      select: { id: true, email: true, displayName: true, passwordHash: true },
    });
    if (!user || !verifyPassword(password, user.passwordHash)) throw new UnauthorizedException('Invalid email or password.');
    const memberships = await this.prisma.institutionMembership.findMany({
      where: { userId: user.id, status: 'ACTIVE', institution: { status: 'ACTIVE' } },
      orderBy: [{ institution: { name: 'asc' } }, { role: 'asc' }],
      select: { id: true, institutionId: true, role: true, institution: { select: { id: true, name: true, slug: true } } },
    });
    if (!memberships.length) throw new ForbiddenException('This account has no active institution membership.');
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + STAFF_SESSION_DURATION_MS);
    const session = await this.prisma.authSession.create({
      data: {
        userId: user.id, membershipId: memberships.length === 1 ? memberships[0].id : null,
        tokenHash: digest(token), expiresAt, userAgent: userAgent?.slice(0, 500) || null,
      },
    });
    return {
      token, sessionId: session.id, expiresAt,
      user: { id: user.id, email: user.email, displayName: user.displayName },
      memberships, selectedMembershipId: memberships.length === 1 ? memberships[0].id : null,
    };
  }
  private async findSession(token: string) {
    if (!token || token.length < 40 || token.length > 100) throw new UnauthorizedException('A valid staff session is required.');
    const session = await this.prisma.authSession.findFirst({
      where: { tokenHash: digest(token), revokedAt: null, expiresAt: { gt: new Date() } },
      include: {
        user: { select: { id: true, email: true, displayName: true } },
        membership: { include: { institution: { select: { id: true, name: true, slug: true, status: true } } } },
      },
    });
    if (!session) throw new UnauthorizedException('Staff session is invalid or expired.');
    return session;
  }
  async authenticate(token: string) {
    const session = await this.findSession(token);
    const member = session.membership;
    if (!member || member.status !== 'ACTIVE' || member.institution.status !== 'ACTIVE') {
      throw new UnauthorizedException('Select an active institution membership before accessing staff resources.');
    }
    await this.prisma.authSession.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
    return { sessionId: session.id, userId: session.userId, institutionId: member.institutionId, membershipId: member.id, role: member.role };
  }
  async sessionInfo(token: string) {
    const session = await this.findSession(token);
    const memberships = await this.prisma.institutionMembership.findMany({
      where: { userId: session.userId, status: 'ACTIVE', institution: { status: 'ACTIVE' } },
      orderBy: [{ institution: { name: 'asc' } }, { role: 'asc' }],
      select: { id: true, institutionId: true, role: true, institution: { select: { id: true, name: true, slug: true } } },
    });
    const member = session.membership;
    return {
      user: session.user, memberships, selectedMembershipId: session.membershipId,
      selectedMembership: member && member.status === 'ACTIVE' && member.institution.status === 'ACTIVE'
        ? { id: member.id, institutionId: member.institutionId, role: member.role, institution: member.institution } : null,
      expiresAt: session.expiresAt,
    };
  }
  async selectMembership(token: string, membershipId: string) {
    const session = await this.findSession(token);
    const member = await this.prisma.institutionMembership.findFirst({
      where: { id: membershipId, userId: session.userId, status: 'ACTIVE', institution: { status: 'ACTIVE' } },
      select: { id: true, institutionId: true, role: true, institution: { select: { id: true, name: true, slug: true } } },
    });
    if (!member) throw new ForbiddenException('The selected membership does not belong to this account or is inactive.');
    await this.prisma.authSession.update({ where: { id: session.id }, data: { membershipId: member.id, lastSeenAt: new Date() } });
    return { selectedMembershipId: member.id, membership: member };
  }
  async logout(token: string | null): Promise<void> {
    if (!token) return;
    await this.prisma.authSession.updateMany({ where: { tokenHash: digest(token), revokedAt: null }, data: { revokedAt: new Date() } });
  }
}
