import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Command } from '@langchain/langgraph';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { createAiProviderFromEnv } from '@edmo/ai-provider';
import { createPrismaAdapter, PrismaClient } from '@edmo/database';
import { createAgentRunGraph } from './graph.js';

dotenv.config({ path: resolve(process.cwd(), '../../.env') });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required. Start PostgreSQL and run the Northstar seed first.');
}

const prisma = new PrismaClient({ adapter: createPrismaAdapter(databaseUrl) });
const checkpointer = PostgresSaver.fromConnString(databaseUrl);

async function main(): Promise<void> {
  await prisma.$connect();
  await checkpointer.setup();

  const institution = await prisma.institution.findUnique({
    where: { slug: 'northstar-university' },
  });
  if (!institution) throw new Error('Run npm run db:seed before verifying the agent engine.');

  const [requester, reviewer, segment] = await Promise.all([
    prisma.institutionMembership.findFirst({
      where: { institutionId: institution.id, role: 'MARKETING_MANAGER', status: 'ACTIVE' },
    }),
    prisma.institutionMembership.findFirst({
      where: { institutionId: institution.id, role: 'INSTITUTION_ADMIN', status: 'ACTIVE' },
    }),
    prisma.audienceSegment.findFirst({ where: { institutionId: institution.id } }),
  ]);
  if (!requester || !reviewer || !segment) {
    throw new Error('Northstar seed must include a marketing manager, institution admin and audience segment.');
  }
  if (requester.userId === reviewer.userId) throw new Error('Requester and reviewer must be different users.');

  const graph = createAgentRunGraph({
    prisma,
    aiProvider: createAiProviderFromEnv(),
    checkpointer,
  });

  const runIds: string[] = [];
  const campaignCodes: string[] = [];

  const createRun = async (objective: string) => {
    const idempotencyKey = 'agent-verification-' + randomUUID();
    const run = await prisma.agentRun.create({
      data: {
        institutionId: institution.id,
        requestedByMembershipId: requester.id,
        idempotencyKey,
        objective,
        autonomyLevel: 'SUPERVISED',
        status: 'QUEUED',
      },
    });
    runIds.push(run.id);
    campaignCodes.push('AGENT-' + run.id.replace(/-/g, '').slice(0, 24).toUpperCase());
    return run;
  };

  try {
    const approvedRun = await createRun(
      'Prepare a supervised Fall 2027 programme-awareness campaign draft for prospective students.',
    );
    const approvedConfig = { configurable: { thread_id: approvedRun.id } };
    await graph.invoke(
      {
        runId: approvedRun.id,
        institutionId: institution.id,
        requesterMembershipId: requester.id,
        objective: approvedRun.objective,
      },
      approvedConfig,
    );

    const paused = await prisma.agentRun.findUniqueOrThrow({ where: { id: approvedRun.id } });
    if (paused.status !== 'WAITING_FOR_APPROVAL') {
      throw new Error('Agent did not pause at the approval gate. Status: ' + paused.status);
    }
    const approval = await prisma.agentApprovalRequest.findUniqueOrThrow({
      where: {
        institutionId_agentRunId: {
          institutionId: institution.id,
          agentRunId: approvedRun.id,
        },
      },
    });
    const readCalls = await prisma.agentToolCall.findMany({
      where: { institutionId: institution.id, agentRunId: approvedRun.id },
    });
    if (readCalls.length !== 2 || readCalls.some((call) => call.status !== 'SUCCEEDED')) {
      throw new Error('Expected two successful audited read-tool calls before approval.');
    }

    await prisma.agentApprovalRequest.update({
      where: { id: approval.id },
      data: {
        status: 'APPROVED',
        reviewedByMembershipId: reviewer.id,
        decisionReason: 'CI verification approval.',
        reviewedAt: new Date(),
      },
    });
    await graph.invoke(
      new Command({
        resume: {
          approved: true,
          reason: 'CI verification approval.',
          reviewerMembershipId: reviewer.id,
        },
      }),
      approvedConfig,
    );

    const completed = await prisma.agentRun.findUniqueOrThrow({
      where: { id: approvedRun.id },
      include: { tasks: true, toolCalls: true, approvals: true },
    });
    if (completed.status !== 'COMPLETED') throw new Error('Approved run did not complete.');
    if (!completed.approvals.some((item) => item.status === 'APPROVED')) {
      throw new Error('Human approval was not persisted.');
    }
    if (completed.toolCalls.length !== 3 || completed.toolCalls.some((call) => call.status !== 'SUCCEEDED')) {
      throw new Error('Expected two read tools and one approved draft tool to succeed.');
    }
    const campaign = await prisma.campaign.findFirst({
      where: { institutionId: institution.id, code: campaignCodes[0] },
    });
    if (!campaign || campaign.status !== 'DRAFT') {
      throw new Error('Approved campaign draft was not created.');
    }
    const messages = await prisma.campaignMessage.count({
      where: { institutionId: institution.id, campaignId: campaign.id },
    });
    if (messages !== 0) throw new Error('Agent run must not create messages or send communications.');

    const rejectedRun = await createRun(
      'Prepare another supervised programme-awareness draft for reviewer rejection verification.',
    );
    const rejectedConfig = { configurable: { thread_id: rejectedRun.id } };
    await graph.invoke(
      {
        runId: rejectedRun.id,
        institutionId: institution.id,
        requesterMembershipId: requester.id,
        objective: rejectedRun.objective,
      },
      rejectedConfig,
    );
    const rejectedApproval = await prisma.agentApprovalRequest.findUniqueOrThrow({
      where: {
        institutionId_agentRunId: {
          institutionId: institution.id,
          agentRunId: rejectedRun.id,
        },
      },
    });
    await prisma.agentApprovalRequest.update({
      where: { id: rejectedApproval.id },
      data: {
        status: 'REJECTED',
        reviewedByMembershipId: reviewer.id,
        decisionReason: 'CI rejection-path verification.',
        reviewedAt: new Date(),
      },
    });
    await graph.invoke(
      new Command({
        resume: {
          approved: false,
          reason: 'CI rejection-path verification.',
          reviewerMembershipId: reviewer.id,
        },
      }),
      rejectedConfig,
    );
    const rejected = await prisma.agentRun.findUniqueOrThrow({
      where: { id: rejectedRun.id },
      include: { tasks: true, toolCalls: true, approvals: true },
    });
    if (rejected.status !== 'COMPLETED' || rejected.approvals[0]?.status !== 'REJECTED') {
      throw new Error('Rejected approval path did not complete correctly.');
    }
    if (rejected.tasks.some((task) => task.requiresApproval && task.status !== 'SKIPPED')) {
      throw new Error('A rejected write task was not skipped.');
    }
    if (rejected.toolCalls.length !== 2) throw new Error('Rejected run executed a write tool unexpectedly.');
    const rejectedCampaign = await prisma.campaign.findFirst({
      where: { institutionId: institution.id, code: campaignCodes[1] },
    });
    if (rejectedCampaign) throw new Error('A rejected proposal must not create a campaign.');

    console.info('EDMO agent workflow verification passed.', {
      approvedRun: approvedRun.id,
      rejectedRun: rejectedRun.id,
      approvalPauseResume: 'passed',
      rejectionPath: 'passed',
      auditedToolCalls: completed.toolCalls.length + rejected.toolCalls.length,
      draftOnly: true,
      outboundMessages: 0,
    });
  } finally {
    await prisma.campaign.deleteMany({
      where: { institutionId: institution.id, code: { in: campaignCodes } },
    });
    for (const runId of runIds) {
      await checkpointer.deleteThread(runId);
      await prisma.agentRun.deleteMany({ where: { id: runId, institutionId: institution.id } });
    }
  }
}

main()
  .catch((error: unknown) => {
    console.error('EDMO agent workflow verification failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await checkpointer.end();
    await prisma.$disconnect();
  });
