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
import type { MarketSearchProvider, MarketSearchResponse } from './market-search.js';
import { createAgentRunGraph } from './graph.js';

dotenv.config({ path: resolve(process.cwd(), '../../.env') });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required. Start PostgreSQL and run the Northstar seed first.');
}

const prisma = new PrismaClient({ adapter: createPrismaAdapter(databaseUrl) });
const checkpointer = PostgresSaver.fromConnString(databaseUrl);

class VerificationAiProvider implements AiProvider {
  readonly name = 'openai-compatible' as const;

  async generateText(_request: TextGenerationRequest): Promise<AiGenerationResult<string>> {
    return {
      output: 'Verification fixture response.',
      provider: this.name,
      model: 'edmo-agent-verification-fixture',
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    };
  }

  async embedTexts(texts: string[]): Promise<AiGenerationResult<number[][]>> {
    return {
      output: texts.map(() => []),
      provider: this.name,
      model: 'edmo-agent-verification-fixture',
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    };
  }

  async generateStructured<TOutput, TSchema = unknown>(
    request: StructuredGenerationRequest<TSchema>,
  ): Promise<AiGenerationResult<TOutput>> {
    let output: unknown;
    if (request.schemaName === 'edmo_marketing_research_plan_v1') {
      const programs = JSON.parse(request.metadata?.programmesJson ?? '[]') as Array<{ code: string }>;
      const segments = JSON.parse(request.metadata?.audienceSegmentsJson ?? '[]') as Array<{ id: string }>;
      output = {
        summary: 'Research the US undergraduate computer science market and align the proposal to the seeded Fall 2027 audience.',
        programCode: programs[0]?.code,
        audienceSegmentId: segments[0]?.id,
        strategyIntent: 'Compare programme positioning and recruitment themes, then prepare a source-backed awareness campaign.',
        searchQueries: [
          'United States undergraduate computer science programme trends international student recruitment',
          'US universities undergraduate computer science programme positioning admissions international students',
        ],
      };
    } else if (request.schemaName === 'edmo_marketing_research_reflection_v1') {
      output = {
        reasoning: 'The first results provide broad programme and recruitment coverage; one focused follow-up will check current international recruitment positioning.',
        needMoreResearch: true,
        followUpQueries: [
          'US university computer science undergraduate international recruitment programme positioning 2026',
        ],
      };
    } else if (request.schemaName === 'edmo_marketing_campaign_proposal_v1') {
      const sources = JSON.parse(request.metadata?.researchSourcesJson ?? '[]') as Array<{
        title: string;
        url: string;
        snippet: string;
      }>;
      const source = sources[0];
      if (!source) throw new Error('Verification proposal requires a fixture market source.');
      output = {
        summary: 'A source-backed programme awareness proposal for the Fall 2027 Computer Science intake.',
        strategy: 'Position the programme using only validated programme facts. Use external research as context for campaign framing, keep the copy informational and direct prospective students to the university admissions journey.',
        campaign: {
          name: 'Verified Fall 2027 Computer Science Awareness',
          objective: 'Introduce prospective students to the Northstar University Computer Science programme and invite them to explore the Fall 2027 application process.',
          campaignType: 'PROGRAM_AWARENESS',
          primaryChannel: 'EMAIL',
          audienceSegmentId: request.metadata?.audienceSegmentId,
        },
        email: {
          subject: 'Explore Computer Science at Northstar University',
          bodyText: 'Hello,\n\nExplore the Computer Science programme at Northstar University and learn more about the Fall 2027 application journey. Review the programme information and application requirements, then contact the admissions team with any questions.\n\nYou are receiving this message because you granted email marketing permission. You can update your communication preferences at any time.\n\nNorthstar University Admissions',
        },
        researchFindings: [{
          claim: 'The retrieved research source contains information relevant to university programme positioning.',
          sourceTitle: source.title,
          sourceUrl: source.url,
          evidence: source.snippet.slice(0, 300),
        }],
        assumptions: ['The existing CRM segment is an appropriate starting audience and must be reviewed before any future delivery.'],
      };
    } else {
      throw new Error('Unexpected AI schema in verification: ' + request.schemaName);
    }

    return {
      output: output as TOutput,
      provider: this.name,
      model: 'edmo-agent-verification-fixture',
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    };
  }
}

class VerificationMarketSearchProvider implements MarketSearchProvider {
  private sequence = 0;

  async search(query: string): Promise<MarketSearchResponse> {
    this.sequence += 1;
    return {
      query,
      results: [{
        title: 'University programme research fixture ' + this.sequence,
        url: 'https://research.example.edu/university-programmes/' + this.sequence,
        content: 'Fixture evidence for automated verification only. This result represents retrieved university programme and international recruitment context; it is not a real market finding.',
        score: 0.94,
        publishedDate: '2026-11-20',
        retrievedAt: new Date().toISOString(),
      }],
    };
  }
}

async function main(): Promise<void> {
  await prisma.$connect();
  await checkpointer.setup();

  const institution = await prisma.institution.findUnique({
    where: { slug: 'northstar-university' },
  });
  if (!institution) throw new Error('Run npm run db:seed before verifying the agent engine.');

  const [requester, reviewer, segment, program] = await Promise.all([
    prisma.institutionMembership.findFirst({
      where: { institutionId: institution.id, role: 'MARKETING_MANAGER', status: 'ACTIVE' },
    }),
    prisma.institutionMembership.findFirst({
      where: { institutionId: institution.id, role: 'INSTITUTION_ADMIN', status: 'ACTIVE' },
    }),
    prisma.audienceSegment.findFirst({ where: { institutionId: institution.id } }),
    prisma.academicProgram.findFirst({ where: { institutionId: institution.id, status: 'ACTIVE' } }),
  ]);
  if (!requester || !reviewer || !segment || !program) {
    throw new Error('Northstar seed must include a marketing manager, institution admin, audience segment and programme.');
  }
  if (requester.userId === reviewer.userId) throw new Error('Requester and reviewer must be different users.');

  const graph = createAgentRunGraph({
    prisma,
    aiProvider: new VerificationAiProvider(),
    marketSearch: new VerificationMarketSearchProvider(),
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
    const objective =
      'Research the US undergraduate computer science market for Fall 2027, compare programme positioning and prepare a source-backed awareness campaign for prospective students.';
    const approvedRun = await createRun(objective);
    const approvedConfig = { configurable: { thread_id: approvedRun.id } };
    await graph.invoke({
      runId: approvedRun.id,
      institutionId: institution.id,
      requesterMembershipId: requester.id,
      objective: approvedRun.objective,
    }, approvedConfig);

    const paused = await prisma.agentRun.findUniqueOrThrow({ where: { id: approvedRun.id } });
    if (paused.status !== 'WAITING_FOR_APPROVAL') {
      throw new Error('Agent did not pause at the approval gate. Status: ' + paused.status);
    }

    const pending = await prisma.agentRun.findUniqueOrThrow({
      where: { id: approvedRun.id },
      include: { tasks: true, toolCalls: true, approvals: true },
    });
    const marketSearchCalls = pending.toolCalls.filter((call) => call.toolName === 'market.search_web');
    const audienceAnalysisCalls = pending.toolCalls.filter((call) => call.toolName === 'marketing.analyze_audience');
    if (marketSearchCalls.length !== 3) {
      throw new Error('Expected two initial market searches and one model-requested follow-up search.');
    }
    if (audienceAnalysisCalls.length !== 1) throw new Error('Expected an institution-scoped audience analysis tool call.');
    if (pending.toolCalls.length !== 6 || pending.toolCalls.some((call) => call.status !== 'SUCCEEDED')) {
      throw new Error('Expected six successful read-only research and analysis tool calls before approval.');
    }
    const pendingResult = pending.result as unknown as Record<string, unknown>;
    if (!Array.isArray(pendingResult.researchFindings) || !Array.isArray(pendingResult.marketSources)) {
      throw new Error('Research findings and source references were not persisted before approval.');
    }
    if (!pending.tasks.some((task) => task.toolName === 'marketing.create_campaign_draft' && task.requiresApproval)) {
      throw new Error('Campaign proposal was not persisted as an approval-gated task.');
    }

    const approval = pending.approvals[0];
    if (!approval) throw new Error('Agent approval request was not persisted.');
    await prisma.agentApprovalRequest.update({
      where: { id: approval.id },
      data: {
        status: 'APPROVED',
        reviewedByMembershipId: reviewer.id,
        decisionReason: 'CI verification approval.',
        reviewedAt: new Date(),
      },
    });
    await graph.invoke(new Command({
      resume: {
        approved: true,
        reason: 'CI verification approval.',
        reviewerMembershipId: reviewer.id,
      },
    }), approvedConfig);

    const completed = await prisma.agentRun.findUniqueOrThrow({
      where: { id: approvedRun.id },
      include: { tasks: true, toolCalls: true, approvals: true },
    });
    if (completed.status !== 'COMPLETED') throw new Error('Approved research run did not complete.');
    if (!completed.approvals.some((item) => item.status === 'APPROVED')) {
      throw new Error('Independent human approval was not persisted.');
    }
    if (completed.toolCalls.length !== 7 || completed.toolCalls.some((call) => call.status !== 'SUCCEEDED')) {
      throw new Error('Expected six research reads and one approved campaign write.');
    }

    const campaign = await prisma.campaign.findFirst({
      where: { institutionId: institution.id, code: campaignCodes[0] },
      include: { messages: true },
    });
    if (!campaign || campaign.status !== 'DRAFT') {
      throw new Error('Approved campaign draft was not created.');
    }
    if (campaign.messages.length !== 1 || campaign.messages[0].status !== 'DRAFT' || !campaign.messages[0].bodyText) {
      throw new Error('Approved agent proposal did not create its email content draft.');
    }

    const rejectedRun = await createRun(
      'Research the US undergraduate computer science market and prepare a campaign proposal for reviewer rejection verification.',
    );
    const rejectedConfig = { configurable: { thread_id: rejectedRun.id } };
    await graph.invoke({
      runId: rejectedRun.id,
      institutionId: institution.id,
      requesterMembershipId: requester.id,
      objective: rejectedRun.objective,
    }, rejectedConfig);

    const rejectedPending = await prisma.agentRun.findUniqueOrThrow({
      where: { id: rejectedRun.id },
      include: { approvals: true, toolCalls: true },
    });
    if (rejectedPending.status !== 'WAITING_FOR_APPROVAL' || !rejectedPending.approvals[0]) {
      throw new Error('Rejected test run did not reach the approval gate.');
    }
    await prisma.agentApprovalRequest.update({
      where: { id: rejectedPending.approvals[0].id },
      data: {
        status: 'REJECTED',
        reviewedByMembershipId: reviewer.id,
        decisionReason: 'CI rejection-path verification.',
        reviewedAt: new Date(),
      },
    });
    await graph.invoke(new Command({
      resume: {
        approved: false,
        reason: 'CI rejection-path verification.',
        reviewerMembershipId: reviewer.id,
      },
    }), rejectedConfig);

    const rejected = await prisma.agentRun.findUniqueOrThrow({
      where: { id: rejectedRun.id },
      include: { tasks: true, toolCalls: true, approvals: true },
    });
    if (rejected.status !== 'COMPLETED' || rejected.approvals[0]?.status !== 'REJECTED') {
      throw new Error('Rejected approval path did not complete correctly.');
    }
    if (rejected.toolCalls.length !== 6) throw new Error('Rejected workflow unexpectedly executed a campaign write.');
    if (rejected.toolCalls.some((call) => call.toolName === 'marketing.create_campaign_draft')) {
      throw new Error('Rejected campaign proposal must not invoke the campaign write tool.');
    }
    if (rejected.tasks.some((task) => task.requiresApproval && task.status !== 'SKIPPED')) {
      throw new Error('Rejected campaign proposal task was not skipped.');
    }
    const rejectedCampaign = await prisma.campaign.findFirst({
      where: { institutionId: institution.id, code: campaignCodes[1] },
    });
    if (rejectedCampaign) throw new Error('A rejected proposal must not create a campaign.');

    console.info('EDMO agentic marketing research verification passed.', {
      approvedRun: approvedRun.id,
      rejectedRun: rejectedRun.id,
      initialMarketQueries: 2,
      modelRequestedFollowUpQueries: 1,
      auditedReadToolCalls: 12,
      approvedCampaignDrafts: 1,
      approvedEmailDrafts: 1,
      rejectionBlockedCampaignWrite: true,
      outboundMessages: 0,
      selectedProgram: program.code,
      selectedAudienceSegment: segment.id,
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
    console.error('EDMO agentic marketing research verification failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await checkpointer.end();
    await prisma.$disconnect();
  });
