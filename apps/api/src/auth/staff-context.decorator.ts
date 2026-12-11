import { createParamDecorator, UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
interface StaffRequestContext { institutionId: string; membershipId: string; }
interface RequestWithStaffContext { staffContext?: StaffRequestContext; }
function context(ctx: ExecutionContext): StaffRequestContext {
  const request = ctx.switchToHttp().getRequest<RequestWithStaffContext>();
  if (!request.staffContext) throw new UnauthorizedException('Authenticated staff request context is missing.');
  return request.staffContext;
}
export const StaffInstitutionId = createParamDecorator((_data: unknown, ctx: ExecutionContext) => context(ctx).institutionId);
export const StaffMembershipId = createParamDecorator((_data: unknown, ctx: ExecutionContext) => context(ctx).membershipId);
