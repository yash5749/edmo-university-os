import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import {
  AGENT_RUN_QUEUE_NAME,
  type AgentQueueJob,
  type AgentWorkflowType,
  type CreateAgentRunInput,
  type ReviewAgentApprovalInput,
} from '@edmo/shared';
import { PrismaService } from '../prisma/prisma.service.js';

function assertDevelopmentContext(institutionId: string, membershipId: string): void {
  if (!institutionId || !membershipId) {
    throw new UnauthorizedException('Authenticated staff institution context is required.');
  }
}

@Injectable()
export class AgentRunsService implements OnModuleDestroy {
  private readonly queue: Queue<AgentQueueJob>;

  constructor(private readonly prisma: PrismaService) {
    this.queue = new Queue<AgentQueueJob>(AGENT_RUN_QUEUE_NAME, {
      connection: {
        host: process.env.REDIS_HOST ?? 'localhost',
        port: Number(process.env.REDIS_PORT ?? 6379),
        ...(process.env.REDIS_PASSWORD ? { password: process.env.REDIS_PASSWORD } : {}),
        maxRetriesPerRequest: null,
      },
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 3000 },
        removeOnComplete: true,
        removeOnFail: false,
      },
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue.close();
  }

  private async getMembership(institutionId: string, membershipId: string) {
    assertDevelopmentContext(institutionId, membershipId);
    const membership = await this.prisma.institutionMembership.findFirst({
      where: { institutionId, id: membershipId, status: 'ACTIVE' },
      include: { user: { select: { id: true, displayName: true } } },
    });
    if (!membership) throw new ForbiddenException('Active institution membership not found.');
    return membership;
  }

  async createRun(
    institutionId: string,
    membershipId: string,
    idempotencyKey: string,
    input: CreateAgentRunInput,
  ) {
    const requester = await this.getMembership(institutionId, membershipId);
    const workflowType: AgentWorkflowType = input.workflowType ?? 'MARKETING_RESEARCH';
    const allowedRequesterRoles = workflowType === 'ADMISSIONS_REVIEW'
      ? ['INSTITUTION_ADMIN', 'ADMISSIONS_OFFICER', 'ADMISSIONS_REVIEWER']
      : ['INSTITUTION_ADMIN', 'MARKETING_MANAGER'];
    if (!allowedRequesterRoles.includes(requester.role)) {
      throw new ForbiddenException(
        workflowType === 'ADMISSIONS_REVIEW'
          ? 'Only institution admins, admissions officers and admissions reviewers may start admissions agent runs.'
          : 'Only institution admins and marketing managers may start marketing agent runs.',
      );
    }
    if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 180) {
      throw new BadRequestException('Idempotency-Key must contain 8 to 180 characters.');
    }
    if (input.autonomyLevel && input.autonomyLevel !== 'SUPERVISED') {
      throw new BadRequestException('Only supervised autonomy is enabled in Milestone 3.');
    }

    const existing = await this.prisma.agentRun.findUnique({
      where: { institutionId_idempotencyKey: { institutionId, idempotencyKey } },
    });
    if (existing) {
      if (
        existing.objective !== input.objective.trim() ||
        existing.requestedByMembershipId !== membershipId ||
        existing.workflowType !== workflowType
      ) {
        throw new ConflictException('Idempotency-Key was already used for a different objective or requester.');
      }
      if (existing.status === 'QUEUED') await this.enqueueStart(existing.id, institutionId);
      return existing;
    }

    const run = await this.prisma.agentRun.create({
      data: {
        institutionId,
        requestedByMembershipId: membershipId,
        idempotencyKey,
        objective: input.objective.trim(),
        workflowType,
        autonomyLevel: 'SUPERVISED',
        status: 'QUEUED',
      },
    });
    await this.enqueueStart(run.id, institutionId);
    return run;
  }

  private async enqueueStart(runId: string, institutionId: string, retryKey?: string): Promise<void> {
    await this.queue.add(
      'start-agent-run',
      { action: 'start', runId, institutionId },
      { jobId: 'start-' + runId + (retryKey ? '-' + retryKey : '') },
    );
  }

  async listRuns(institutionId: string, membershipId: string) {
    await this.getMembership(institutionId, membershipId);
    return this.prisma.agentRun.findMany({
      where: { institutionId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        requestedBy: { include: { user: { select: { displayName: true } } } },
        approvals: true,
        _count: { select: { tasks: true, toolCalls: true } },
      },
    });
  }

  async getRun(institutionId: string, membershipId: string, runId: string) {
    await this.getMembership(institutionId, membershipId);
    const run = await this.prisma.agentRun.findFirst({
      where: { id: runId, institutionId },
      include: {
        requestedBy: { include: { user: { select: { displayName: true } } } },
        tasks: { orderBy: { sequence: 'asc' } },
        toolCalls: { orderBy: { createdAt: 'asc' } },
        approvals: {
          include: { reviewedBy: { include: { user: { select: { displayName: true } } } } },
        },
      },
    });
    if (!run) throw new NotFoundException('Agent run not found.');
    return run;
  }

  async reviewApproval(
    institutionId: string,
    membershipId: string,
    runId: string,
    input: ReviewAgentApprovalInput,
  ) {
    const reviewer = await this.getMembership(institutionId, membershipId);
    const [run, approval] = await Promise.all([
      this.prisma.agentRun.findFirst({ where: { id: runId, institutionId } }),
      this.prisma.agentApprovalRequest.findFirst({ where: { agentRunId: runId, institutionId } }),
    ]);
    if (!run || !approval) throw new NotFoundException('Agent approval request not found.');
    const allowedReviewerRoles = run.workflowType === 'ADMISSIONS_REVIEW'
      ? ['INSTITUTION_ADMIN', 'ADMISSIONS_OFFICER', 'ADMISSIONS_REVIEWER']
      : ['INSTITUTION_ADMIN', 'MARKETING_MANAGER'];
    if (!allowedReviewerRoles.includes(reviewer.role)) {
      throw new ForbiddenException(
        run.workflowType === 'ADMISSIONS_REVIEW'
          ? 'Only an institution administrator, admissions officer or admissions reviewer may review this proposal.'
          : 'Only an institution administrator or marketing manager may review this proposal.',
      );
    }
    if (run.status !== 'WAITING_FOR_APPROVAL' || approval.status !== 'PENDING') {
      throw new ConflictException('This agent run is no longer awaiting approval.');
    }
    const requester = await this.prisma.institutionMembership.findFirst({
      where: { id: run.requestedByMembershipId, institutionId },
      select: { userId: true },
    });
    if (!requester || requester.userId === reviewer.userId) {
      throw new ForbiddenException('The requester cannot approve their own agent proposal.');
    }

    const status = input.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    const updated = await this.prisma.agentApprovalRequest.updateMany({
      where: { id: approval.id, institutionId, status: 'PENDING' },
      data: {
        status,
        reviewedByMembershipId: membershipId,
        decisionReason: input.reason?.trim() || null,
        reviewedAt: new Date(),
      },
    });
    if (updated.count !== 1) throw new ConflictException('This approval was already reviewed.');

    try {
      await this.queue.add(
        'resume-agent-run',
        {
          action: 'resume',
          runId,
          institutionId,
          decision: {
            approved: input.decision === 'APPROVE',
            reason: input.reason?.trim(),
            reviewerMembershipId: membershipId,
          },
        },
        { jobId: 'resume-' + runId + '-' + approval.id },
      );
    } catch (error) {
      await this.prisma.agentApprovalRequest.updateMany({
        where: { id: approval.id, institutionId, status },
        data: { status: 'PENDING', reviewedByMembershipId: null, decisionReason: null, reviewedAt: null },
      });
      throw error;
    }
    return { runId, approvalId: approval.id, status };
  }
}
