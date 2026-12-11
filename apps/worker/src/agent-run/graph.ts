import {
  Annotation,
  END,
  START,
  StateGraph,
  interrupt,
} from '@langchain/langgraph';
import type { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import type { PrismaClient } from '@edmo/database';
import type { AiProvider } from '@edmo/ai-provider';
import type { MarketSearchProvider, MarketSearchHit } from './market-search.js';

type ToolName =
  | 'university.list_programs'
  | 'university.list_open_admission_cycles'
  | 'market.search_web'
  | 'marketing.analyze_audience'
  | 'marketing.create_campaign_draft';

type CampaignType =
  | 'PROGRAM_AWARENESS'
  | 'LEAD_NURTURE'
  | 'EVENT_PROMOTION'
  | 'APPLICATION_CONVERSION'
  | 'YIELD'
  | 'OTHER';

interface ResearchPlan {
  summary: string;
  programCode: string;
  audienceSegmentId: string;
  strategyIntent: string;
  searchQueries: string[];
}

interface ResearchReflection {
  reasoning: string;
  needMoreResearch: boolean;
  followUpQueries: string[];
}

interface ResearchFinding {
  claim: string;
  sourceTitle: string;
  sourceUrl: string;
  evidence: string;
}

interface CampaignProposal {
  summary: string;
  strategy: string;
  campaign: {
    name: string;
    objective: string;
    campaignType: CampaignType;
    primaryChannel: 'EMAIL';
    audienceSegmentId: string;
  };
  email: {
    subject: string;
    bodyText: string;
  };
  researchFindings: ResearchFinding[];
  assumptions: string[];
}

interface ToolResult {
  sequence: number;
  title: string;
  toolName: string;
  output: Record<string, unknown>;
}

interface ApprovalResume {
  approved: boolean;
  reason?: string;
  reviewerMembershipId: string;
}

interface GraphDependencies {
  prisma: PrismaClient;
  aiProvider: AiProvider;
  marketSearch: MarketSearchProvider;
  checkpointer: PostgresSaver;
}

const GraphState = Annotation.Root({
  runId: Annotation<string>(),
  institutionId: Annotation<string>(),
  requesterMembershipId: Annotation<string>(),
  objective: Annotation<string>(),
  researchPlan: Annotation<ResearchPlan | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  toolResults: Annotation<ToolResult[]>({
    reducer: (_current, update) => update,
    default: () => [],
  }),
  followUpQueries: Annotation<string[]>({
    reducer: (_current, update) => update,
    default: () => [],
  }),
  proposal: Annotation<CampaignProposal | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  approved: Annotation<boolean>({ reducer: (_current, update) => update, default: () => false }),
  approvalRequired: Annotation<boolean>({ reducer: (_current, update) => update, default: () => false }),
  result: Annotation<Record<string, unknown>>({
    reducer: (_current, update) => update,
    default: () => ({}),
  }),
});

type GraphStateType = typeof GraphState.State;

const TOOL_APPROVAL_POLICY: Record<ToolName, 'READ_ONLY' | 'HUMAN_APPROVAL'> = {
  'university.list_programs': 'READ_ONLY',
  'university.list_open_admission_cycles': 'READ_ONLY',
  'market.search_web': 'READ_ONLY',
  'marketing.analyze_audience': 'READ_ONLY',
  'marketing.create_campaign_draft': 'HUMAN_APPROVAL',
};

const ALLOWED_CAMPAIGN_TYPES: readonly CampaignType[] = [
  'PROGRAM_AWARENESS',
  'LEAD_NURTURE',
  'EVENT_PROMOTION',
  'APPLICATION_CONVERSION',
  'YIELD',
  'OTHER',
];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function objectValue(value: unknown): Record<string, unknown> {
  return isObject(value) ? value : {};
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function requiredText(value: unknown, field: string, maxLength: number, minLength = 1): string {
  if (typeof value !== 'string' || value.trim().length < minLength || value.length > maxLength) {
    throw new Error('Invalid agent output field: ' + field);
  }
  return value.trim();
}

function parseResearchPlan(
  value: unknown,
  programs: Array<{ code: string; name: string }>,
  segments: Array<{ id: string; name: string }>,
): ResearchPlan {
  if (!isObject(value)) throw new Error('Research planner returned an invalid object.');
  const summary = requiredText(value.summary, 'summary', 2000);
  const programCode = requiredText(value.programCode, 'programCode', 40);
  if (!programs.some((program) => program.code === programCode)) {
    throw new Error('Research planner selected a programme that does not belong to this institution.');
  }
  const audienceSegmentId = requiredText(value.audienceSegmentId, 'audienceSegmentId', 36);
  if (!segments.some((segment) => segment.id === audienceSegmentId)) {
    throw new Error('Research planner selected an audience segment outside this institution.');
  }
  const strategyIntent = requiredText(value.strategyIntent, 'strategyIntent', 1200);
  if (!Array.isArray(value.searchQueries) || value.searchQueries.length < 2 || value.searchQueries.length > 4) {
    throw new Error('Research planner must return between two and four market research queries.');
  }
  const searchQueries = value.searchQueries.map((query, index) =>
    requiredText(query, 'searchQueries[' + index + ']', 400),
  );
  return { summary, programCode, audienceSegmentId, strategyIntent, searchQueries };
}

function parseReflection(value: unknown): ResearchReflection {
  if (!isObject(value) || typeof value.needMoreResearch !== 'boolean') {
    throw new Error('Research reflection returned an invalid object.');
  }
  const reasoning = requiredText(value.reasoning, 'reflection.reasoning', 1200);
  if (!Array.isArray(value.followUpQueries) || value.followUpQueries.length > 2) {
    throw new Error('Research reflection may request at most two follow-up searches.');
  }
  const followUpQueries = value.followUpQueries.map((query, index) =>
    requiredText(query, 'followUpQueries[' + index + ']', 400),
  );
  return {
    reasoning,
    needMoreResearch: value.needMoreResearch && followUpQueries.length > 0,
    followUpQueries,
  };
}

function parseCampaignProposal(
  value: unknown,
  plan: ResearchPlan,
  marketHits: MarketSearchHit[],
): CampaignProposal {
  if (!isObject(value) || !isObject(value.campaign) || !isObject(value.email)) {
    throw new Error('Campaign strategy model returned an invalid proposal.');
  }
  const allowedUrls = new Set(marketHits.map((hit) => hit.url));
  if (!Array.isArray(value.researchFindings) || value.researchFindings.length < 1 || value.researchFindings.length > 8) {
    throw new Error('Campaign proposal must include between one and eight source-backed research findings.');
  }
  const researchFindings = value.researchFindings.map((item, index): ResearchFinding => {
    if (!isObject(item)) throw new Error('Research finding ' + index + ' is malformed.');
    const sourceUrl = requiredText(item.sourceUrl, 'researchFindings.sourceUrl', 1000);
    if (!allowedUrls.has(sourceUrl)) {
      throw new Error('Campaign proposal referenced a URL that was not returned by the market research tool.');
    }
    return {
      claim: requiredText(item.claim, 'researchFindings.claim', 500),
      sourceTitle: requiredText(item.sourceTitle, 'researchFindings.sourceTitle', 240),
      sourceUrl,
      evidence: requiredText(item.evidence, 'researchFindings.evidence', 900),
    };
  });
  const campaignType = requiredText(value.campaign.campaignType, 'campaign.campaignType', 40) as CampaignType;
  if (!ALLOWED_CAMPAIGN_TYPES.includes(campaignType)) {
    throw new Error('Campaign proposal contains an unsupported campaign type.');
  }
  const audienceSegmentId = requiredText(value.campaign.audienceSegmentId, 'campaign.audienceSegmentId', 36);
  if (audienceSegmentId !== plan.audienceSegmentId) {
    throw new Error('Campaign proposal changed the audience segment selected during planning.');
  }
  if (requiredText(value.campaign.primaryChannel, 'campaign.primaryChannel', 20) !== 'EMAIL') {
    throw new Error('The current campaign simulator only supports EMAIL campaigns.');
  }
  if (!Array.isArray(value.assumptions) || value.assumptions.length > 8) {
    throw new Error('Campaign assumptions must be an array of at most eight items.');
  }
  return {
    summary: requiredText(value.summary, 'summary', 2000),
    strategy: requiredText(value.strategy, 'strategy', 3000),
    campaign: {
      name: requiredText(value.campaign.name, 'campaign.name', 180),
      objective: requiredText(value.campaign.objective, 'campaign.objective', 2000, 20),
      campaignType,
      primaryChannel: 'EMAIL',
      audienceSegmentId,
    },
    email: {
      subject: requiredText(value.email.subject, 'email.subject', 180, 5),
      bodyText: requiredText(value.email.bodyText, 'email.bodyText', 5000, 80),
    },
    researchFindings,
    assumptions: value.assumptions.map((item, index) => requiredText(item, 'assumptions[' + index + ']', 500)),
  };
}

async function persistTasks(
  prisma: PrismaClient,
  institutionId: string,
  runId: string,
  tasks: Array<{
    sequence: number;
    agentName: string;
    title: string;
    description: string;
    toolName: ToolName;
    input: Record<string, unknown>;
    requiresApproval?: boolean;
  }>,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    for (const task of tasks) {
      await tx.agentTask.upsert({
        where: {
          institutionId_agentRunId_sequence: {
            institutionId,
            agentRunId: runId,
            sequence: task.sequence,
          },
        },
        create: {
          institutionId,
          agentRunId: runId,
          sequence: task.sequence,
          agentName: task.agentName,
          title: task.title,
          description: task.description,
          toolName: task.toolName,
          input: task.input as never,
          requiresApproval: task.requiresApproval ?? false,
          status: task.requiresApproval ? 'WAITING_FOR_APPROVAL' : 'PENDING',
        },
        update: {},
      });
    }
  });
}

function segmentWhere(institutionId: string, definitionInput: unknown): Record<string, unknown> {
  const definition = objectValue(definitionInput);
  const where: Record<string, unknown> = { institutionId };
  const programCodes = stringArray(definition.programCodes).map((item) => item.trim().toUpperCase()).filter(Boolean);
  const stages = stringArray(definition.stages);
  const sources = stringArray(definition.sources);
  const countryCodes = stringArray(definition.countryCodes).map((item) => item.trim().toUpperCase()).filter(Boolean);
  if (programCodes.length) where.interestedProgramCodes = { hasSome: programCodes };
  if (stages.length) where.stage = { in: stages };
  if (sources.length) where.source = { in: sources };
  if (countryCodes.length) where.countryCode = { in: countryCodes };
  return where;
}

async function analyzeAudience(
  prisma: PrismaClient,
  institutionId: string,
  segmentId: string,
): Promise<Record<string, unknown>> {
  const segment = await prisma.audienceSegment.findFirst({
    where: { id: segmentId, institutionId },
    select: { id: true, name: true, description: true, definition: true },
  });
  if (!segment) throw new Error('Audience segment not found in this institution.');
  const where = segmentWhere(institutionId, segment.definition);
  const [totalMatches, prospects] = await Promise.all([
    prisma.prospect.count({ where: where as never }),
    prisma.prospect.findMany({
      where: where as never,
      orderBy: { createdAt: 'desc' },
      take: 500,
      select: {
        id: true,
        stage: true,
        source: true,
        countryCode: true,
        interestedProgramCodes: true,
      },
    }),
  ]);
  const ids = prospects.map((item) => item.id);
  const consentEvents = ids.length
    ? await prisma.consentRecord.findMany({
        where: {
          institutionId,
          prospectId: { in: ids },
          channel: 'EMAIL',
          purpose: 'MARKETING',
        },
        orderBy: [{ capturedAt: 'desc' }, { createdAt: 'desc' }],
        select: { prospectId: true, status: true },
      })
    : [];
  const latestConsent = new Map<string, string>();
  for (const event of consentEvents) {
    if (!latestConsent.has(event.prospectId)) latestConsent.set(event.prospectId, event.status);
  }

  const stageBreakdown: Record<string, number> = {};
  const sourceBreakdown: Record<string, number> = {};
  const countryBreakdown: Record<string, number> = {};
  const programInterestBreakdown: Record<string, number> = {};
  let eligibleEmailMarketing = 0;
  let consentRevokedOrDenied = 0;
  let consentMissing = 0;
  for (const prospect of prospects) {
    stageBreakdown[prospect.stage] = (stageBreakdown[prospect.stage] ?? 0) + 1;
    sourceBreakdown[prospect.source] = (sourceBreakdown[prospect.source] ?? 0) + 1;
    if (prospect.countryCode) countryBreakdown[prospect.countryCode] = (countryBreakdown[prospect.countryCode] ?? 0) + 1;
    for (const code of prospect.interestedProgramCodes) {
      programInterestBreakdown[code] = (programInterestBreakdown[code] ?? 0) + 1;
    }
    const consent = latestConsent.get(prospect.id);
    if (consent === 'GRANTED') eligibleEmailMarketing += 1;
    else if (consent === 'DENIED' || consent === 'REVOKED') consentRevokedOrDenied += 1;
    else consentMissing += 1;
  }

  return {
    segment: { id: segment.id, name: segment.name, description: segment.description },
    totalMatches,
    sampledProspects: prospects.length,
    truncated: totalMatches > prospects.length,
    emailMarketingConsent: {
      eligible: eligibleEmailMarketing,
      deniedOrRevoked: consentRevokedOrDenied,
      missing: consentMissing,
      note: 'Counts are based on the latest EMAIL/MARKETING consent event in the sampled prospects. Missing consent is not eligible.',
    },
    breakdowns: {
      stages: stageBreakdown,
      sources: sourceBreakdown,
      countries: countryBreakdown,
      programmeInterests: programInterestBreakdown,
    },
    privacy: 'Aggregated data only. Prospect names, email addresses and phone numbers are not exposed to the model.',
  };
}

async function executeRegisteredTool(
  deps: GraphDependencies,
  toolName: ToolName,
  args: Record<string, unknown>,
  institutionId: string,
  requesterMembershipId: string,
  runId: string,
): Promise<Record<string, unknown>> {
  if (toolName === 'university.list_programs') {
    const programs = await deps.prisma.academicProgram.findMany({
      where: { institutionId, status: 'ACTIVE' },
      orderBy: [{ department: 'asc' }, { name: 'asc' }],
      take: 30,
      select: { id: true, code: true, name: true, degreeLevel: true, department: true, description: true },
    });
    return { programs, count: programs.length };
  }

  if (toolName === 'university.list_open_admission_cycles') {
    const admissionCycles = await deps.prisma.admissionCycle.findMany({
      where: { institutionId, status: 'OPEN' },
      orderBy: [{ year: 'asc' }, { term: 'asc' }],
      take: 20,
      select: { id: true, name: true, year: true, term: true, applicationOpensAt: true, applicationClosesAt: true, classesBeginAt: true },
    });
    return { admissionCycles, count: admissionCycles.length };
  }

  if (toolName === 'market.search_web') {
    const query = requiredText(args.query, 'market search query', 400);
    const search = await deps.marketSearch.search(query);
    if (!search.results.length) {
      throw new Error('Market research returned no usable sources for query: ' + query);
    }
    return search as unknown as Record<string, unknown>;
  }

  if (toolName === 'marketing.analyze_audience') {
    const segmentId = requiredText(args.audienceSegmentId, 'audienceSegmentId', 36);
    return analyzeAudience(deps.prisma, institutionId, segmentId);
  }

  if (toolName === 'marketing.create_campaign_draft') {
    const campaignInput = objectValue(args.campaign);
    const emailInput = objectValue(args.email);
    const name = requiredText(campaignInput.name, 'campaign.name', 180);
    const objective = requiredText(campaignInput.objective, 'campaign.objective', 2000, 20);
    const segmentId = requiredText(campaignInput.audienceSegmentId, 'campaign.audienceSegmentId', 36);
    const campaignType = requiredText(campaignInput.campaignType, 'campaign.campaignType', 40) as CampaignType;
    const subject = requiredText(emailInput.subject, 'email.subject', 180, 5);
    const bodyText = requiredText(emailInput.bodyText, 'email.bodyText', 5000, 80);

    if (!ALLOWED_CAMPAIGN_TYPES.includes(campaignType)) throw new Error('Unsupported campaign type.');
    if (campaignInput.primaryChannel !== 'EMAIL') throw new Error('Only EMAIL campaign drafts are enabled.');
    const [segment, requester] = await Promise.all([
      deps.prisma.audienceSegment.findFirst({
        where: { id: segmentId, institutionId },
        select: { id: true, name: true },
      }),
      deps.prisma.institutionMembership.findFirst({
        where: {
          id: requesterMembershipId,
          institutionId,
          status: 'ACTIVE',
          role: { in: ['INSTITUTION_ADMIN', 'MARKETING_MANAGER'] },
        },
        select: { id: true },
      }),
    ]);
    if (!segment) throw new Error('Audience segment not found in this institution.');
    if (!requester) throw new Error('Requester no longer has an authorized marketing role.');

    const code = 'AGENT-' + runId.replace(/-/g, '').slice(0, 24).toUpperCase();
    const existing = await deps.prisma.campaign.findUnique({
      where: { institutionId_code: { institutionId, code } },
      select: { id: true, code: true, name: true, status: true },
    });
    if (existing) {
      const message = await deps.prisma.campaignMessage.findUnique({
        where: {
          institutionId_campaignId_variantCode: {
            institutionId,
            campaignId: existing.id,
            variantCode: 'PRIMARY',
          },
        },
        select: { id: true, subject: true, bodyText: true, status: true },
      });
      return { campaign: existing, message, idempotentReplay: true };
    }

    const created = await deps.prisma.$transaction(async (tx) => {
      const campaign = await tx.campaign.create({
        data: {
          institutionId,
          code,
          name,
          objective,
          campaignType,
          primaryChannel: 'EMAIL',
          status: 'DRAFT',
          audienceSegmentId: segment.id,
          createdByMembershipId: requester.id,
        },
        select: { id: true, code: true, name: true, objective: true, status: true, audienceSegmentId: true },
      });
      const message = await tx.campaignMessage.create({
        data: {
          institutionId,
          campaignId: campaign.id,
          variantCode: 'PRIMARY',
          channel: 'EMAIL',
          status: 'DRAFT',
          subject,
          bodyText,
        },
        select: { id: true, subject: true, bodyText: true, status: true },
      });
      return { campaign, message };
    });
    return {
      ...created,
      audienceSegment: segment,
      idempotentReplay: false,
      note: 'Campaign and email content were saved as drafts. Nothing was scheduled or sent.',
    };
  }

  throw new Error('Tool not registered: ' + toolName);
}

async function executeAuditedTool(
  deps: GraphDependencies,
  state: GraphStateType,
  task: { id: string; sequence: number; toolName: string; input: unknown },
): Promise<Record<string, unknown>> {
  const toolName = task.toolName as ToolName;
  if (!Object.prototype.hasOwnProperty.call(TOOL_APPROVAL_POLICY, toolName)) {
    throw new Error('Persisted task references an unregistered tool.');
  }
  const idempotencyKey = state.runId + ':' + task.sequence + ':' + toolName;
  const existing = await deps.prisma.agentToolCall.findUnique({
    where: { institutionId_idempotencyKey: { institutionId: state.institutionId, idempotencyKey } },
  });
  if (existing?.status === 'SUCCEEDED' && isObject(existing.output)) return existing.output;

  const call = await deps.prisma.agentToolCall.upsert({
    where: { institutionId_idempotencyKey: { institutionId: state.institutionId, idempotencyKey } },
    create: {
      institutionId: state.institutionId,
      agentRunId: state.runId,
      agentTaskId: task.id,
      idempotencyKey,
      toolName,
      status: 'RUNNING',
      input: task.input as never,
    },
    update: { status: 'RUNNING', errorMessage: null, completedAt: null },
  });

  try {
    const output = await executeRegisteredTool(
      deps,
      toolName,
      isObject(task.input) ? task.input : {},
      state.institutionId,
      state.requesterMembershipId,
      state.runId,
    );
    await deps.prisma.agentToolCall.update({
      where: { id: call.id },
      data: { status: 'SUCCEEDED', output: output as never, completedAt: new Date() },
    });
    return output;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown tool failure.';
    await deps.prisma.agentToolCall.update({
      where: { id: call.id },
      data: { status: 'FAILED', errorMessage: message.slice(0, 2000), completedAt: new Date() },
    });
    throw error;
  }
}

async function executePendingReadTasks(
  deps: GraphDependencies,
  state: GraphStateType,
  minSequence = 0,
): Promise<ToolResult[]> {
  const tasks = await deps.prisma.agentTask.findMany({
    where: {
      institutionId: state.institutionId,
      agentRunId: state.runId,
      requiresApproval: false,
      sequence: { gt: minSequence },
      status: { in: ['PENDING', 'RUNNING', 'FAILED'] },
    },
    orderBy: { sequence: 'asc' },
  });
  const outputs: ToolResult[] = [];
  for (const task of tasks) {
    await deps.prisma.agentTask.update({
      where: { id: task.id },
      data: { status: 'RUNNING', startedAt: task.startedAt ?? new Date(), errorMessage: null },
    });
    try {
      const output = await executeAuditedTool(deps, state, task);
      await deps.prisma.agentTask.update({
        where: { id: task.id },
        data: { status: 'COMPLETED', output: output as never, completedAt: new Date(), errorMessage: null },
      });
      outputs.push({ sequence: task.sequence, title: task.title, toolName: task.toolName, output });
    } catch (error) {
      await deps.prisma.agentTask.update({
        where: { id: task.id },
        data: {
          status: 'FAILED',
          errorMessage: error instanceof Error ? error.message.slice(0, 2000) : 'Tool execution failed.',
        },
      });
      throw error;
    }
  }
  return outputs;
}

function marketHitsFromResults(results: ToolResult[]): MarketSearchHit[] {
  return results
    .filter((item) => item.toolName === 'market.search_web')
    .flatMap((item) => {
      const list = objectValue(item.output).results;
      if (!Array.isArray(list)) return [];
      return list.filter((hit): hit is MarketSearchHit =>
        isObject(hit) &&
        typeof hit.title === 'string' &&
        typeof hit.url === 'string' &&
        typeof hit.content === 'string' &&
        typeof hit.retrievedAt === 'string',
      );
    });
}

export function createAgentRunGraph(deps: GraphDependencies) {
  const planResearch = async (state: GraphStateType) => {
    if (deps.aiProvider.name === 'mock') {
      throw new Error(
        'The marketing research agent requires a real LLM. Set AI_PROVIDER=openai-compatible, AI_API_KEY and AI_MODEL in the worker environment.',
      );
    }
    const [run, programs, cycles, segments, requester] = await Promise.all([
      deps.prisma.agentRun.findFirst({ where: { id: state.runId, institutionId: state.institutionId } }),
      deps.prisma.academicProgram.findMany({
        where: { institutionId: state.institutionId, status: 'ACTIVE' },
        orderBy: [{ department: 'asc' }, { name: 'asc' }],
        select: { code: true, name: true, degreeLevel: true, department: true, description: true },
        take: 30,
      }),
      deps.prisma.admissionCycle.findMany({
        where: { institutionId: state.institutionId, status: 'OPEN' },
        select: { id: true, name: true, year: true, term: true, applicationOpensAt: true, applicationClosesAt: true },
        take: 20,
      }),
      deps.prisma.audienceSegment.findMany({
        where: { institutionId: state.institutionId },
        orderBy: { createdAt: 'desc' },
        select: { id: true, code: true, name: true, description: true, definition: true },
        take: 30,
      }),
      deps.prisma.institutionMembership.findFirst({
        where: {
          id: state.requesterMembershipId,
          institutionId: state.institutionId,
          status: 'ACTIVE',
          role: { in: ['INSTITUTION_ADMIN', 'MARKETING_MANAGER'] },
        },
      }),
    ]);
    if (!run) throw new Error('Agent run not found for this institution.');
    if (!requester) throw new Error('Requester membership no longer has access.');
    if (!programs.length) throw new Error('No active academic programmes are configured for market research.');
    if (!segments.length) throw new Error('Create at least one audience segment before starting the marketing agent.');

    await deps.prisma.agentRun.update({
      where: { id: run.id },
      data: { status: 'PLANNING', startedAt: run.startedAt ?? new Date(), errorMessage: null },
    });

    const schema = {
      type: 'object',
      additionalProperties: false,
      required: ['summary', 'programCode', 'audienceSegmentId', 'strategyIntent', 'searchQueries'],
      properties: {
        summary: { type: 'string', minLength: 10, maxLength: 2000 },
        programCode: { type: 'string', enum: programs.map((program) => program.code) },
        audienceSegmentId: { type: 'string', enum: segments.map((segment) => segment.id) },
        strategyIntent: { type: 'string', minLength: 20, maxLength: 1200 },
        searchQueries: {
          type: 'array',
          minItems: 2,
          maxItems: 4,
          items: { type: 'string', minLength: 10, maxLength: 400 },
        },
      },
    };
    const generated = await deps.aiProvider.generateStructured<ResearchPlan, typeof schema>({
      systemInstruction:
        'You are the research planner for a US university marketing operations system. Translate the staff objective into a focused research plan. Select only a programme and audience segment from the supplied institution data. Produce two to four distinct, specific web research queries about the US higher-education market, competing university positioning, programme demand or international-student recruitment as relevant. Search queries are requests for evidence, not facts. Do not invent findings, university policies, statistics or competitor claims. The next workflow stage will execute each query using a web search tool.',
      prompt:
        'Institution: Northstar University (fictional prototype).\n' +
        'Current date: ' + new Date().toISOString().slice(0, 10) + '\n' +
        'Staff objective:\n' + state.objective + '\n\n' +
        'Available academic programmes:\n' + JSON.stringify(programs) + '\n\n' +
        'Open admission cycles:\n' + JSON.stringify(cycles) + '\n\n' +
        'Available audience segments (IDs must be copied exactly):\n' +
        JSON.stringify(segments.map((segment) => ({ id: segment.id, code: segment.code, name: segment.name, description: segment.description }))) +
        '\n\nChoose the programme and most relevant existing audience segment. The market is the United States unless the objective explicitly specifies another geography. Include Fall 2027 in queries when it is relevant to the objective.',
      schemaName: 'edmo_marketing_research_plan_v1',
      schema,
      temperature: 0.1,
      maxOutputTokens: 1800,
      metadata: {
        objective: state.objective,
        programmesJson: JSON.stringify(programs),
        audienceSegmentsJson: JSON.stringify(segments.map((segment) => ({ id: segment.id, name: segment.name }))),
      },
    });

    const parsedPlan = parseResearchPlan(
      generated.output,
      programs.map((program) => ({ code: program.code, name: program.name })),
      segments.map((segment) => ({ id: segment.id, name: segment.name })),
    );
    const initialTasks: Array<{
      sequence: number;
      agentName: string;
      title: string;
      description: string;
      toolName: ToolName;
      input: Record<string, unknown>;
    }> = [
      {
        sequence: 1,
        agentName: 'university-research-agent',
        title: 'Read the university programme catalogue',
        description: 'Retrieve institution-scoped programme information for the selected programme.',
        toolName: 'university.list_programs',
        input: {},
      },
      {
        sequence: 2,
        agentName: 'university-research-agent',
        title: 'Read open admission cycles',
        description: 'Retrieve the institution intake dates and application deadlines.',
        toolName: 'university.list_open_admission_cycles',
        input: {},
      },
      ...parsedPlan.searchQueries.map((query, index) => ({
        sequence: index + 3,
        agentName: 'market-research-agent',
        title: 'Research external higher-education market (' + (index + 1) + ')',
        description: query,
        toolName: 'market.search_web' as const,
        input: { query },
      })),
      {
        sequence: parsedPlan.searchQueries.length + 3,
        agentName: 'audience-intelligence-agent',
        title: 'Analyse the selected CRM audience',
        description: 'Calculate segment size, lifecycle, source and consent eligibility without exposing prospect contact details.',
        toolName: 'marketing.analyze_audience',
        input: { audienceSegmentId: parsedPlan.audienceSegmentId },
      },
    ];
    await persistTasks(deps.prisma, state.institutionId, state.runId, initialTasks);
    await deps.prisma.agentRun.update({
      where: { id: state.runId },
      data: { plan: parsedPlan as never, status: 'RUNNING' },
    });
    return { researchPlan: parsedPlan };
  };

  const executeResearch = async (state: GraphStateType) => {
    const outputs = await executePendingReadTasks(deps, state);
    return { toolResults: [...state.toolResults, ...outputs] };
  };

  const reflectResearch = async (state: GraphStateType) => {
    const hits = marketHitsFromResults(state.toolResults);
    if (!hits.length) throw new Error('No external market research evidence was collected. The campaign proposal has been stopped.');
    const schema = {
      type: 'object',
      additionalProperties: false,
      required: ['reasoning', 'needMoreResearch', 'followUpQueries'],
      properties: {
        reasoning: { type: 'string', minLength: 10, maxLength: 1200 },
        needMoreResearch: { type: 'boolean' },
        followUpQueries: {
          type: 'array',
          maxItems: 2,
          items: { type: 'string', minLength: 10, maxLength: 400 },
        },
      },
    };
    const generated = await deps.aiProvider.generateStructured<ResearchReflection, typeof schema>({
      systemInstruction:
        'You are a research analyst reviewing the first search results for a university marketing campaign. Compare the coverage with the objective. Decide whether a maximum of two focused follow-up searches would materially close an evidence gap. Do not repeat existing queries. Do not make up findings. If the evidence is sufficient, return needMoreResearch=false and an empty followUpQueries array.',
      prompt:
        'Objective:\n' + state.objective +
        '\n\nResearch plan:\n' + JSON.stringify(state.researchPlan) +
        '\n\nExecuted tool observations (including source snippets and URLs):\n' +
        JSON.stringify(state.toolResults) +
        '\n\nAssess evidence coverage and request follow-up queries only where necessary.',
      schemaName: 'edmo_marketing_research_reflection_v1',
      schema,
      temperature: 0.1,
      maxOutputTokens: 1200,
    });
    const reflection = parseReflection(generated.output);
    const followUpQueries = reflection.needMoreResearch ? reflection.followUpQueries : [];
    if (followUpQueries.length) {
      const currentMax = await deps.prisma.agentTask.aggregate({
        where: { institutionId: state.institutionId, agentRunId: state.runId },
        _max: { sequence: true },
      });
      const startSequence = (currentMax._max.sequence ?? 0) + 1;
      await persistTasks(
        deps.prisma,
        state.institutionId,
        state.runId,
        followUpQueries.map((query, index) => ({
          sequence: startSequence + index,
          agentName: 'market-research-agent',
          title: 'Follow-up market research (' + (index + 1) + ')',
          description: query,
          toolName: 'market.search_web' as const,
          input: { query },
        })),
      );
    }
    const run = await deps.prisma.agentRun.findFirst({
      where: { id: state.runId, institutionId: state.institutionId },
      select: { plan: true },
    });
    await deps.prisma.agentRun.update({
      where: { id: state.runId },
      data: {
        plan: { ...objectValue(run?.plan), reflection } as never,
      },
    });
    return { followUpQueries };
  };

  const executeFollowUpResearch = async (state: GraphStateType) => {
    const maxSequence = await deps.prisma.agentTask.aggregate({
      where: {
        institutionId: state.institutionId,
        agentRunId: state.runId,
        toolName: { not: 'market.search_web' },
      },
      _max: { sequence: true },
    });
    const outputs = await executePendingReadTasks(deps, state, maxSequence._max.sequence ?? 0);
    return { toolResults: [...state.toolResults, ...outputs] };
  };

  const synthesizeCampaign = async (state: GraphStateType) => {
    if (!state.researchPlan) throw new Error('Research plan is missing.');
    const hits = marketHitsFromResults(state.toolResults);
    if (!hits.length) throw new Error('Campaign synthesis requires external market research results.');
    const programTool = state.toolResults.find((item) => item.toolName === 'university.list_programs');
    const cycleTool = state.toolResults.find((item) => item.toolName === 'university.list_open_admission_cycles');
    const audienceTool = state.toolResults.find((item) => item.toolName === 'marketing.analyze_audience');
    const sources = hits.slice(0, 12).map((hit) => ({
      title: hit.title,
      url: hit.url,
      snippet: hit.content,
      publishedDate: hit.publishedDate,
      retrievedAt: hit.retrievedAt,
    }));
    const schema = {
      type: 'object',
      additionalProperties: false,
      required: ['summary', 'strategy', 'campaign', 'email', 'researchFindings', 'assumptions'],
      properties: {
        summary: { type: 'string', minLength: 20, maxLength: 2000 },
        strategy: { type: 'string', minLength: 40, maxLength: 3000 },
        campaign: {
          type: 'object',
          additionalProperties: false,
          required: ['name', 'objective', 'campaignType', 'primaryChannel', 'audienceSegmentId'],
          properties: {
            name: { type: 'string', minLength: 5, maxLength: 180 },
            objective: { type: 'string', minLength: 20, maxLength: 2000 },
            campaignType: { type: 'string', enum: ALLOWED_CAMPAIGN_TYPES },
            primaryChannel: { type: 'string', enum: ['EMAIL'] },
            audienceSegmentId: { type: 'string', enum: [state.researchPlan.audienceSegmentId] },
          },
        },
        email: {
          type: 'object',
          additionalProperties: false,
          required: ['subject', 'bodyText'],
          properties: {
            subject: { type: 'string', minLength: 5, maxLength: 180 },
            bodyText: { type: 'string', minLength: 80, maxLength: 5000 },
          },
        },
        researchFindings: {
          type: 'array',
          minItems: 1,
          maxItems: 8,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['claim', 'sourceTitle', 'sourceUrl', 'evidence'],
            properties: {
              claim: { type: 'string', minLength: 10, maxLength: 500 },
              sourceTitle: { type: 'string', minLength: 3, maxLength: 240 },
              sourceUrl: { type: 'string', minLength: 10, maxLength: 1000 },
              evidence: { type: 'string', minLength: 10, maxLength: 900 },
            },
          },
        },
        assumptions: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 500 } },
      },
    };
    const generated = await deps.aiProvider.generateStructured<CampaignProposal, typeof schema>({
      systemInstruction:
        'You are a university growth strategist. Synthesize the observed external market evidence and internal university data into a campaign proposal. Every external market claim in researchFindings must be grounded in one of the supplied search results and must cite its exact URL. Do not invent competitor facts, rankings, market sizes, demand statistics, programme features, deadlines, tuition, scholarships, accreditation or outcomes. Distinguish source-backed facts from recommendations. Select only the supplied audience segment; do not expose or infer personal data about individual prospects. The campaign must be an EMAIL draft. Write a useful subject and email body of at least 80 characters. This is a proposal only: do not schedule or send anything. Mention opt-out preferences in the email.',
      prompt:
        'Staff objective:\n' + state.objective +
        '\n\nResearch plan:\n' + JSON.stringify(state.researchPlan) +
        '\n\nInternal programme catalogue results:\n' + JSON.stringify(programTool?.output ?? {}) +
        '\n\nInternal open admission cycle results:\n' + JSON.stringify(cycleTool?.output ?? {}) +
        '\n\nAggregated audience analysis (no prospect PII):\n' + JSON.stringify(audienceTool?.output ?? {}) +
        '\n\nExternal market research evidence. Cite only these exact URLs:\n' + JSON.stringify(sources) +
        '\n\nPrepare the campaign strategy and a complete email draft. Audience segment ID must be exactly ' +
        state.researchPlan.audienceSegmentId + '.',
      schemaName: 'edmo_marketing_campaign_proposal_v1',
      schema,
      temperature: 0.2,
      maxOutputTokens: 3500,
      metadata: {
        audienceSegmentId: state.researchPlan.audienceSegmentId,
        researchSourcesJson: JSON.stringify(sources),
      },
    });
    const proposal = parseCampaignProposal(generated.output, state.researchPlan, hits);
    const maxSequence = await deps.prisma.agentTask.aggregate({
      where: { institutionId: state.institutionId, agentRunId: state.runId },
      _max: { sequence: true },
    });
    const actionInput = {
      campaign: proposal.campaign,
      email: proposal.email,
      strategy: proposal.strategy,
      researchFindings: proposal.researchFindings,
    };
    await persistTasks(deps.prisma, state.institutionId, state.runId, [{
      sequence: (maxSequence._max.sequence ?? 0) + 1,
      agentName: 'campaign-strategy-agent',
      title: 'Create the researched campaign and email draft',
      description: 'Persist the proposed campaign and email content only after an independent staff approval.',
      toolName: 'marketing.create_campaign_draft',
      input: actionInput,
      requiresApproval: true,
    }]);
    const result = {
      summary: proposal.summary,
      strategy: proposal.strategy,
      researchPlan: state.researchPlan,
      reflection: objectValue((await deps.prisma.agentRun.findFirst({
        where: { id: state.runId, institutionId: state.institutionId },
        select: { plan: true },
      }))?.plan).reflection ?? null,
      researchFindings: proposal.researchFindings,
      emailDraft: proposal.email,
      campaignProposal: proposal.campaign,
      assumptions: proposal.assumptions,
      marketSources: sources,
      approval: 'PENDING',
    };
    await deps.prisma.agentRun.update({
      where: { id: state.runId },
      data: { result: result as never, status: 'RUNNING' },
    });
    return { proposal, result };
  };

  const approvalGate = async (state: GraphStateType) => {
    const task = await deps.prisma.agentTask.findFirst({
      where: {
        institutionId: state.institutionId,
        agentRunId: state.runId,
        requiresApproval: true,
      },
      orderBy: { sequence: 'asc' },
    });
    if (!task) throw new Error('Campaign proposal task was not created.');
    const existing = await deps.prisma.agentApprovalRequest.findUnique({
      where: { institutionId_agentRunId: { institutionId: state.institutionId, agentRunId: state.runId } },
    });
    const approval = existing ?? (await deps.prisma.agentApprovalRequest.create({
      data: {
        institutionId: state.institutionId,
        agentRunId: state.runId,
        actionSummary: 'Create campaign "' + state.proposal?.campaign.name + '" and save its email content as DRAFT. No message will be scheduled or sent.',
        payload: {
          taskId: task.id,
          taskTitle: task.title,
          toolName: task.toolName,
          proposal: task.input,
          status: 'DRAFT_ONLY',
        } as never,
      },
    }));
    await deps.prisma.$transaction([
      deps.prisma.agentRun.update({ where: { id: state.runId }, data: { status: 'WAITING_FOR_APPROVAL' } }),
      deps.prisma.agentTask.update({ where: { id: task.id }, data: { status: 'WAITING_FOR_APPROVAL' } }),
    ]);

    const resume = interrupt({
      type: 'agent_approval',
      approvalId: approval.id,
      actionSummary: approval.actionSummary,
      payload: approval.payload,
      message: 'A different authorized staff member must review the researched campaign and email draft.',
    }) as ApprovalResume;

    if (!isObject(resume) || typeof resume.approved !== 'boolean' || typeof resume.reviewerMembershipId !== 'string') {
      throw new Error('Approval resume payload is invalid.');
    }
    const [persisted, reviewer, requester] = await Promise.all([
      deps.prisma.agentApprovalRequest.findFirst({
        where: { id: approval.id, institutionId: state.institutionId, agentRunId: state.runId },
      }),
      deps.prisma.institutionMembership.findFirst({
        where: {
          id: resume.reviewerMembershipId,
          institutionId: state.institutionId,
          status: 'ACTIVE',
          role: { in: ['INSTITUTION_ADMIN', 'MARKETING_MANAGER'] },
        },
      }),
      deps.prisma.institutionMembership.findFirst({
        where: { id: state.requesterMembershipId, institutionId: state.institutionId },
        select: { userId: true },
      }),
    ]);
    if (!persisted || !reviewer || !requester || reviewer.userId === requester.userId) {
      throw new Error('Approval must come from a different active institution administrator or marketing manager.');
    }
    if (persisted.reviewedByMembershipId !== reviewer.id) throw new Error('Persisted reviewer does not match resume payload.');
    if (resume.approved && persisted.status !== 'APPROVED') throw new Error('Approval must be persisted before resume.');
    if (!resume.approved && persisted.status !== 'REJECTED') throw new Error('Rejection must be persisted before resume.');

    if (!resume.approved) {
      await deps.prisma.agentTask.update({
        where: { id: task.id },
        data: {
          status: 'SKIPPED',
          output: { skipped: true, reason: resume.reason ?? 'Rejected by reviewer.' } as never,
          completedAt: new Date(),
        },
      });
      await deps.prisma.agentRun.update({
        where: { id: state.runId },
        data: { status: 'RUNNING', result: { ...state.result, approval: 'REJECTED', approvalReason: resume.reason ?? null } as never },
      });
      return { approved: false, approvalRequired: true };
    }

    await deps.prisma.agentRun.update({ where: { id: state.runId }, data: { status: 'RUNNING' } });
    await deps.prisma.agentTask.update({
      where: { id: task.id },
      data: { status: 'RUNNING', startedAt: task.startedAt ?? new Date() },
    });
    return { approved: true, approvalRequired: true };
  };

  const createDraft = async (state: GraphStateType) => {
    const [task, approval] = await Promise.all([
      deps.prisma.agentTask.findFirst({
        where: { institutionId: state.institutionId, agentRunId: state.runId, requiresApproval: true },
      }),
      deps.prisma.agentApprovalRequest.findFirst({
        where: { institutionId: state.institutionId, agentRunId: state.runId, status: 'APPROVED' },
      }),
    ]);
    if (!task || !approval?.reviewedByMembershipId) {
      throw new Error('Campaign write is blocked without a persisted independent approval.');
    }
    const output = await executeAuditedTool(deps, state, task);
    await deps.prisma.agentTask.update({
      where: { id: task.id },
      data: { status: 'COMPLETED', output: output as never, completedAt: new Date() },
    });
    return {
      result: {
        ...state.result,
        campaignDraft: output,
        approval: 'APPROVED',
      },
    };
  };

  const finish = async (state: GraphStateType) => {
    const tasks = await deps.prisma.agentTask.findMany({
      where: { institutionId: state.institutionId, agentRunId: state.runId },
      orderBy: { sequence: 'asc' },
      select: {
        sequence: true,
        agentName: true,
        title: true,
        description: true,
        toolName: true,
        status: true,
        output: true,
        errorMessage: true,
      },
    });
    const result = {
      ...state.result,
      approval: state.approvalRequired
        ? state.approved ? 'APPROVED' : 'REJECTED'
        : 'NOT_REQUIRED',
      tasks,
    };
    await deps.prisma.agentRun.update({
      where: { id: state.runId },
      data: { status: 'COMPLETED', result: result as never, completedAt: new Date(), errorMessage: null },
    });
    return { result };
  };

  return new StateGraph(GraphState)
    .addNode('plan_research', planResearch)
    .addNode('execute_research', executeResearch)
    .addNode('reflect_research', reflectResearch)
    .addNode('execute_follow_up_research', executeFollowUpResearch)
    .addNode('synthesize_campaign', synthesizeCampaign)
    .addNode('approval_gate', approvalGate)
    .addNode('create_draft', createDraft)
    .addNode('finish', finish)
    .addEdge(START, 'plan_research')
    .addEdge('plan_research', 'execute_research')
    .addEdge('execute_research', 'reflect_research')
    .addConditionalEdges(
      'reflect_research',
      (state) => state.followUpQueries.length ? 'execute_follow_up_research' : 'synthesize_campaign',
      {
        execute_follow_up_research: 'execute_follow_up_research',
        synthesize_campaign: 'synthesize_campaign',
      },
    )
    .addEdge('execute_follow_up_research', 'synthesize_campaign')
    .addEdge('synthesize_campaign', 'approval_gate')
    .addConditionalEdges('approval_gate', (state) => state.approved ? 'create_draft' : 'finish', {
      create_draft: 'create_draft',
      finish: 'finish',
    })
    .addEdge('create_draft', 'finish')
    .addEdge('finish', END)
    .compile({ checkpointer: deps.checkpointer });
}

export type { GraphStateType };
