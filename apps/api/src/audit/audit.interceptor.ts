import { Injectable } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Observable, catchError, from, mergeMap, throwError } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service.js';
interface RequestContext { userId?: string; institutionId: string; membershipId: string; }
interface HttpRequest {
  path?: string; url?: string; method?: string; baseUrl?: string; route?: { path?: string };
  params?: Record<string, string>; headers: { 'x-request-id'?: string }; staffContext?: RequestContext;
}
interface HttpResponse { statusCode?: number; setHeader(name: string, value: string): void; }
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<HttpRequest>();
    const res = context.switchToHttp().getResponse<HttpResponse>();
    const method = (req.method ?? 'GET').toUpperCase();
    const route = (String(req.baseUrl ?? '') + String(req.route?.path ?? req.path ?? req.url ?? 'unknown')).slice(0, 1000);
    const requestId = req.headers['x-request-id'] ?? randomUUID();
    res.setHeader('X-Request-Id', requestId);
    const principal = req.staffContext;
    const started = Date.now();
    const writeAudit = (statusCode: number) => this.record({
      requestId, route, method, statusCode, principal,
      entityId: Object.values(req.params ?? {}).find((v) => /^[0-9a-f-]{36}$/i.test(v)) ?? null,
    });
    return next.handle().pipe(
      mergeMap(async (value) => {
        const statusCode = res.statusCode ?? 200;
        if (principal) await writeAudit(statusCode);
        console.info(JSON.stringify({ event: 'http.request.completed', requestId, method, route, statusCode,
          durationMs: Date.now() - started, institutionId: principal?.institutionId ?? null }));
        return value;
      }),
      catchError((error: unknown) => {
        const statusCode = typeof error === 'object' && error !== null && 'status' in error && typeof error.status === 'number' ? error.status : 500;
        console.error(JSON.stringify({ event: 'http.request.failed', requestId, method, route, statusCode, durationMs: Date.now() - started }));
        if (!principal) return throwError(() => error);
        return from(writeAudit(statusCode)).pipe(mergeMap(() => throwError(() => error)));
      }),
    );
  }
  private async record(input: {
    requestId: string; route: string; method: string; statusCode: number; principal?: RequestContext; entityId: string | null;
  }): Promise<void> {
    try {
      await this.prisma.auditLog.create({ data: {
        requestId: input.requestId, route: input.route, httpMethod: input.method,
        action: input.method.toLowerCase() + ':' + input.route, statusCode: input.statusCode,
        institutionId: input.principal?.institutionId ?? null,
        actorMembershipId: input.principal?.membershipId ?? null,
        actorUserId: input.principal?.userId ?? null,
        entityId: input.entityId,
        entityType: input.entityId ? input.route.split('/').filter(Boolean).slice(-2, -1)[0] ?? null : null,
      } });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown';
      console.error(JSON.stringify({ event: 'audit.write_failed', requestId: input.requestId, message }));
    }
  }
}
