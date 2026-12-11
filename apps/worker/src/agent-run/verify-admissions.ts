import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Command } from '@langchain/langgraph';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import type {
  AiGenerationResult,
  AiProvider,
  StructuredGenerationRequest,
  TextGenerationRequest,
} from '@edmo/ai-provider';
import { createPrismaAdapter, PrismaClient } from '@edmo/database';
import { createAdmissionsAgentRunGraph } from './admissions-graph.js';

dotenv.config({ path: resolve(process.cwd(), '../../.env') });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required. Start PostgreSQL and run the Northstar seed first.');
}

const prisma = new PrismaClient({ adapter: createPrismaAdapter(databaseUrl) });
const checkpointer = PostgresSaver.fromConnString(databaseUrl);

class VerificationAdmissionsAiProvider implements AiProvider {
  readonly name = 'openai-compatible' as const;

  async generateText(_request: TextGenerationRequest): Promise<AiGenerationResult<string>> {
    return {
      output: 'Admissions verification fixture.',
      provider: this.name,
      model: 'edmo-admissions-verification-fixture',
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    };
  }

  async embedTexts(texts: string[]): Promise<AiGenerationResult<number[][]>> {
    return {
      output: texts.map(() => []),
      provider: this.name,
      model: 'edmo-admissions-verification-fixture',
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    };
  }

  async generateStructured<TOutput, TSchema = unknown>(
    request: StructuredGenerationRequest<TSchema>,
  ): Promise<AiGenerationResult<TOutput>> {
    let output: unknown;
    if (request.schemaName === 'edmo_admissions_review_plan_v1') {
      const candidates = JSON.parse(request.metadata?.candidatesJson ?? '[]') as Array<{
        applicationId: string;
        applicationNumber: string;
        review: { id: string };
      }>;
      const objective = request.metadata?.objective ?? '';
      const selected = candidates.find((candidate) => objective.includes(candidate.applicationNumber)) ?? candidates[0];
      if (!selected) throw new Error('Admission verification requires a queued review candidate.');
      output = {
        summary: 'Inspect the seeded application evidence packet and prepare an advisory completeness briefing.',
        applicationId: selected.applicationId,
        applicationNumber: selected.applicationNumber,
        reviewId: selected.review.id,
        focus: 'Identify outstanding required evidence and document states without assessing admission eligibility.',
      };
    } else if (request.schemaName === 'edmo_admissions_reviewer_briefing_v1') {
      output = {
        summary: 'The application has required checklist evidence that is not yet verified. A human reviewer should inspect the current evidence state and follow up for the outstanding items.',
        attentionItems: [
          'The high school transcript checklist item is marked MISSING.',
          'No uploaded document is available for manual inspection.',
        ],
        recommendedNextSteps: [
          'Request the required high school transcript through the university admissions process.',
          'Review the original document after upload before marking any checklist item verified.',
        ],
        uncertaintyNotes: [
          'No document content was provided to this agent workflow.',
          'This briefing does not assess academic merit, eligibility or the likelihood of admission.',
        ],
      };
    } else {
      throw new Error('Unexpected admissions AI schema: ' + request.schemaName);
    }

    return {
      output: output as TOutput,
      provider: this.name,
      model: 'edmo-admissions-verification-fixture',
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    };
  }
}

async function main(): Promise<void> {
  await prisma.$connect();
  await checkpointer.setup();

  const institution = await prisma.institution.findUnique({
    where: { slug: 'northstar-university' },
  });
  if (!institution) throw new Error('Run npm run db:seed before verifying the admissions agent.');

  const [requester, reviewer, sourceApplication] = await Promise.all([
    prisma.institutionMembership.findFirst({
      where: { institutionId: institution.id, role: 'ADMISSIONS_OFFICER', status: 'ACTIVE' },
    }),
    prisma.institutionMembership.findFirst({
      where: { institutionId: institution.id, role: 'INSTITUTION_ADMIN', status: 'ACTIVE' },
    }),
    prisma.application.findFirst({
      where: { institutionId: institution.id },
      select: { prospectId: true, programOfferingId: true },
    }),
  ]);
  if (!requester || !reviewer || !sourceApplication) {
    throw new Error('Northstar seed must include an admissions officer, institution admin and application.');
  }
  if (requester.userId === reviewer.userId) throw new Error('Requester and reviewer must be different users.');

  const graph = createAdmissionsAgentRunGraph({
    prisma,
    aiProvider: new VerificationAdmissionsAiProvider(),
    checkpointer,
  });

  const runIds: string[] = [];
  const applicationIds: string[] = [];
  const createCase = async (suffix: string) => {
    const applicationNumber = 'NSU-AGENT-' + suffix + '-' + randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase();
    const application = await prisma.application.create({
      data: {
        institutionId: institution.id,
        applicationNumber,
        prospectId: sourceApplication.prospectId,
        programOfferingId: sourceApplication.programOfferingId,
        source: 'MANUAL',
        attemptNumber: suffix === 'APPROVE' ? 999998 : 999999,
        status: 'AWAITING_DOCUMENTS',
        submittedAt: new Date(),
      },
    });
    applicationIds.push(application.id);
    await prisma.applicationChecklistItem.createMany({
      data: [
        {
          institutionId: institution.id,
          applicationId: application.id,
          requirementCode: 'AGENT_TEST_TRANSCRIPT',
          requirementName: 'High school transcript',
          requirementType: 'HIGH_SCHOOL_TRANSCRIPT',
          isRequired: true,
          status: 'MISSING',
        },
        {
          institutionId: institution.id,
          applicationId: application.id,
          requirementCode: 'AGENT_TEST_ESSAY',
          requirementName: 'Personal statement',
          requirementType: 'PERSONAL_STATEMENT',
          isRequired: true,
          status: 'MISSING',
        },
      ],
    });
    await prisma.applicationReview.create({
      data: {
        institutionId: institution.id,
        applicationId: application.id,
        roundNumber: 1,
        status: 'QUEUED',
        assignedToMembershipId: requester.id,
      },
    });
    const run = await prisma.agentRun.create({
      data: {
        institutionId: institution.id,
        requestedByMembershipId: requester.id,
        idempotencyKey: 'admissions-agent-verification-' + randomUUID(),
        objective: 'Prepare an evidence-completeness reviewer briefing for application ' + applicationNumber + '. Identify missing required evidence and safe procedural next steps. Do not make an admission decision.',
        workflowType: 'ADMISSIONS_REVIEW',
        autonomyLevel: 'SUPERVISED',
        status: 'QUEUED',
      },
    });
    runIds.push(run.id);
    return { application, run };
  };

  try {
    const approvedCase = await createCase('APPROVE');
    const approvedConfig = { configurable: { thread_id: approvedCase.run.id } };
    await graph.invoke({
      runId: approvedCase.run.id,
      institutionId: institution.id,
      requesterMembershipId: requester.id,
      objective: approvedCase.run.objective,
    }, approvedConfig);

    const paused = await prisma.agentRun.findUniqueOrThrow({
      where: { id: approvedCase.run.id },
      include: { tasks: true, toolCalls: true, approvals: true },
    });
    if (paused.status !== 'WAITING_FOR_APPROVAL') {
      throw new Error('Admissions agent did not pause at independent approval.');
    }
    if (paused.toolCalls.length !== 2 || paused.toolCalls.some((call) => call.status !== 'SUCCEEDED')) {
      throw new Error('Admissions agent must execute the two audited read tools before approval.');
    }
    if (!paused.tasks.some((task) => task.toolName === 'admissions.save_reviewer_briefing' && task.requiresApproval)) {
      throw new Error('Admissions reviewer briefing was not represented as an approval-gated task.');
    }
    const proposal = paused.result as unknown as Record<string, unknown>;
    if (proposal.readiness !== 'MISSING_EVIDENCE' || !Array.isArray(proposal.attentionItems)) {
      throw new Error('Admissions readiness and attention items were not persisted.');
    }

    const approval = paused.approvals[0];
    if (!approval) throw new Error('Admissions approval request was not persisted.');
    await prisma.agentApprovalRequest.update({
      where: { id: approval.id },
      data: {
        status: 'APPROVED',
        reviewedByMembershipId: reviewer.id,
        decisionReason: 'CI admissions briefing approval.',
        reviewedAt: new Date(),
      },
    });
    await graph.invoke(new Command({
      resume: {
        approved: true,
        reason: 'CI admissions briefing approval.',
        reviewerMembershipId: reviewer.id,
      },
    }), approvedConfig);

    const completed = await prisma.agentRun.findUniqueOrThrow({
      where: { id: approvedCase.run.id },
      include: { tasks: true, toolCalls: true, approvals: true },
    });
    const savedApplication = await prisma.application.findUniqueOrThrow({
      where: { id: approvedCase.application.id },
      include: { checklistItems: true, reviews: true, decisions: true },
    });
    if (completed.status !== 'COMPLETED' || completed.approvals[0]?.status !== 'APPROVED') {
      throw new Error('Approved admissions agent run did not complete.');
    }
    if (completed.toolCalls.length !== 3 || completed.toolCalls.some((call) => call.status !== 'SUCCEEDED')) {
      throw new Error('Expected two admissions reads and one approved briefing write.');
    }
    if (!savedApplication.reviews[0]?.reviewerSummary?.includes('AI-ASSISTED REVIEW BRIEFING')) {
      throw new Error('Approved reviewer briefing was not saved to the active review record.');
    }
    if (savedApplication.status !== 'AWAITING_DOCUMENTS') {
      throw new Error('Admissions agent must not change application status.');
    }
    if (savedApplication.checklistItems.some((item) => item.status !== 'MISSING')) {
      throw new Error('Admissions agent must not verify, reject or waive checklist items.');
    }
    if (savedApplication.decisions.length) {
      throw new Error('Admissions agent must not create an admission decision.');
    }

    const rejectedCase = await createCase('REJECT');
    const rejectedConfig = { configurable: { thread_id: rejectedCase.run.id } };
    await graph.invoke({
      runId: rejectedCase.run.id,
      institutionId: institution.id,
      requesterMembershipId: requester.id,
      objective: rejectedCase.run.objective,
    }, rejectedConfig);
    const rejectedPaused = await prisma.agentRun.findUniqueOrThrow({
      where: { id: rejectedCase.run.id },
      include: { approvals: true, toolCalls: true },
    });
    if (rejectedPaused.status !== 'WAITING_FOR_APPROVAL' || !rejectedPaused.approvals[0]) {
      throw new Error('Rejected admissions test run did not reach approval.');
    }
    await prisma.agentApprovalRequest.update({
      where: { id: rejectedPaused.approvals[0].id },
      data: {
        status: 'REJECTED',
        reviewedByMembershipId: reviewer.id,
        decisionReason: 'CI admissions briefing rejection.',
        reviewedAt: new Date(),
      },
    });
    await graph.invoke(new Command({
      resume: {
        approved: false,
        reason: 'CI admissions briefing rejection.',
        reviewerMembershipId: reviewer.id,
      },
    }), rejectedConfig);

    const rejected = await prisma.agentRun.findUniqueOrThrow({
      where: { id: rejectedCase.run.id },
      include: { tasks: true, toolCalls: true, approvals: true },
    });
    const rejectedApplication = await prisma.application.findUniqueOrThrow({
      where: { id: rejectedCase.application.id },
      include: { reviews: true },
    });
    if (rejected.status !== 'COMPLETED' || rejected.approvals[0]?.status !== 'REJECTED') {
      throw new Error('Rejected admissions agent run did not complete cleanly.');
    }
    if (rejected.toolCalls.some((call) => call.toolName === 'admissions.save_reviewer_briefing')) {
      throw new Error('Rejected admissions briefing must not execute the write tool.');
    }
    if (rejectedApplication.reviews[0]?.reviewerSummary) {
      throw new Error('Rejected admissions briefing must not modify the reviewer summary.');
    }

    console.info('EDMO supervised admissions copilot verification passed.', {
      approvedRun: approvedCase.run.id,
      rejectedRun: rejectedCase.run.id,
      auditedAdmissionsReads: completed.toolCalls.length - 1 + rejected.toolCalls.length,
      approvedBriefingSaved: true,
      rejectionBlockedWrite: true,
      applicationStatusUnchanged: true,
      checklistUnchanged: true,
      admissionDecisionCreated: false,
    });
  } finally {
    await prisma.agentRun.deleteMany({ where: { institutionId: institution.id, id: { in: runIds } } });
    await prisma.application.deleteMany({ where: { institutionId: institution.id, id: { in: applicationIds } } });
    for (const runId of runIds) await checkpointer.deleteThread(runId);
  }
}

main()
  .catch((error: unknown) => {
    console.error('EDMO supervised admissions copilot verification failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await checkpointer.end();
    await prisma.$disconnect();
  });
