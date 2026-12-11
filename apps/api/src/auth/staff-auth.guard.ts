import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { AuthService } from './auth.service.js';
interface StaffContext {
  sessionId?: string; userId?: string; institutionId: string; membershipId: string; role?: string;
  source?: 'session' | 'development-header';
}
interface RequestWithStaffContext {
  path?: string; url?: string; method?: string;
  headers: { cookie?: string; origin?: string; 'x-institution-id'?: string; 'x-membership-id'?: string };
  staffContext?: StaffContext;
}
@Injectable()
export class StaffAuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<RequestWithStaffContext>();
    const path = (request.path ?? request.url ?? '').split('?')[0];
    const inDevelopment = process.env.NODE_ENV !== 'production';
    const demoContext = path.endsWith('/demo-context');
    const protectedPath = path.startsWith('/api/agent-runs') || path.startsWith('/api/marketing') ||
      path.startsWith('/api/admissions/staff/') || path.startsWith('/api/enrollment/staff/') ||
      path.startsWith('/api/student-engagement/staff/');
    if (!protectedPath || (inDevelopment && demoContext)) return true;
    const institutionId = request.headers['x-institution-id'];
    const membershipId = request.headers['x-membership-id'];
    if (inDevelopment && institutionId && membershipId) {
      request.staffContext = { institutionId, membershipId, source: 'development-header' };
      return true;
    }
    const token = this.auth.readSessionToken(request.headers.cookie);
    if (!token) throw new UnauthorizedException('Staff authentication is required.');
    if (!['GET', 'HEAD', 'OPTIONS'].includes((request.method ?? 'GET').toUpperCase())) {
      const origin = request.headers.origin;
      const allowedOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
      if (origin && origin !== allowedOrigin) throw new ForbiddenException('Cross-origin staff request rejected.');
    }
    request.staffContext = { ...await this.auth.authenticate(token), source: 'session' };
    return true;
  }
}
