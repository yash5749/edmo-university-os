import {
  Annotation,
  Command,
  END,
  START,
  StateGraph,
  interrupt,
} from '@langchain/langgraph';
import type { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import type { PrismaClient } from '@edmo/database';
import type { AiProvider } from '@edmo/ai-provider';

type ToolName =
  | 'university.list_programs'
  | 'university.list_open_admission_cycles'
  | 'marketing.create_campaign_draft';

interface PlannedTask {
  agentName: string;
  title: string;
  description: string;
  toolName: ToolName;
  arguments: Record<string, unknown>;
}

interface AgentPlan {
  summary: string;
  tasks: PlannedTask[];
}

interface ApprovalResume {
  approved: boolean;
  reason?: string;
  reviewerMembershipId: string;
}

interface GraphDependencies {
  prisma: PrismaClient;
  aiProvider: AiProvider;
  checkpointer: PostgresSaver;
}

const GraphState = Annotation.Root({
  runId: Annotation<string>(),
  institutionId: Annotation<string>(),
  requesterMembershipId: Annotation<string>(),
  objective: Annotation<string>(),
  plan: Annotation<AgentPlan | null>({ reducer: (_current, update) => update, default: () => null }),
  approved: Annotation<boolean>({ reducer: (_current, update) => update, default: () => false }),
  approvalRequired: Annotation<boolean>({ reducer: (_current, update) => update, default: () => false }),
  result: Annotation<Record<string, unknown>>({ reducer: (_current, update) => update, default: () => ({}) }),
});

type GraphStateType = typeof GraphState.State;

const TOOL_APPROVAL_POLICY: Record<ToolName, 'READ_ONLY' | 'HUMAN_APPROVAL'> = {
  'university.list_programs': 'READ_ONLY',
  'university.list_open_admission_cycles': 'READ_ONLY',
  'marketing.create_campaign_draft': 'HUMAN_APPROVAL',
};
const ALLOWED_CAMPAIGN_TYPES = [
  'PROGRAM_AWARENESS', 'LEAD_NURTURE', 'EVENT_PROMOTION',
  'APPLICATION_CONVERSION', 'YIELD', 'OTHER',
] as const;
const ALLOWED_CHANNELS = [
  'EMAIL', 'SMS', 'SOCIAL', 'SEARCH', 'DIRECT_MAIL', 'EVENT', 'MULTI_CHANNEL',
] as const;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredText(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength) {
    throw new Error('Invalid agent plan field: ' + field);
  }
  return value.trim();
}

function parseAgentPlan(value: unknown, availableSegmentIds: Set<string>): AgentPlan {
  if (!isObject(value)) throw new Error('Planner returned an invalid plan object.');
  const summary = requiredText(value.summary, 'summary', 2000);
  if (!Array.isArray(value.tasks) || value.tasks.length < 1 || value.tasks.length > 8) {
    throw new Error('Planner must return between 1 and 8 tasks.');
  }

  const tasks = value.tasks.map((item, index): PlannedTask => {
    if (!isObject(item) || !isObject(item.arguments)) throw new Error('Planner task ' + index + ' is malformed.');
    if (typeof item.toolName !== 'string' || !Object.prototype.hasOwnProperty.call(TOOL_APPROVAL_POLICY, item.toolName)) {
      throw new Error('Planner selected a tool outside the registered allow-list.');
    }

    const toolName = item.toolName as ToolName;
    const args = item.arguments;
    if (toolName !== 'marketing.create_campaign_draft' && Object.keys(args).length !== 0) {
      throw new Error('Read tool does not accept arguments.');
    }
    if (toolName === 'marketing.create_campaign_draft') {
      const segmentId = requiredText(args.audienceSegmentId, 'audienceSegmentId', 36);
      if (!availableSegmentIds.has(segmentId)) throw new Error('Audience segment is not part of this institution.');
      requiredText(args.name, 'campaign name', 180);
      requiredText(args.objective, 'campaign objective', 2000);
      if (!ALLOWED_CAMPAIGN_TYPES.includes(args.campaignType as (typeof ALLOWED_CAMPAIGN_TYPES)[number])) {
        throw new Error('Planner selected an unsupported campaign type.');
      }
      if (!ALLOWED_CHANNELS.includes(args.primaryChannel as (typeof ALLOWED_CHANNELS)[number])) {
        throw new Error('Planner selected an unsupported campaign channel.');
      }
    }
    return {
      agentName: requiredText(item.agentName, 'agentName', 100),
      title: requiredText(item.title, 'title', 180),
      description: requiredText(item.description, 'description', 2000),
      toolName,
      arguments: args,
    };
  });

  if (tasks.filter((task) => TOOL_APPROVAL_POLICY[task.toolName] === 'HUMAN_APPROVAL').length > 1) {
    throw new Error('This milestone supports at most one approval-gated write per run.');
  }
  return { summary, tasks };
}

async function executeRegisteredTool(
  prisma: PrismaClient,
  toolName: ToolName,
  args: Record<string, unknown>,
  institutionId: string,
  requesterMembershipId: string,
  runId: string,
): Promise<Record<string, unknown>> {
  if (toolName === 'university.list_programs') {
    const programs = await prisma.academicProgram.findMany({
      where: { institutionId, status: 'ACTIVE' },
      orderBy: [{ department: 'asc' }, { name: 'asc' }],
      take: 30,
      select: { id: true, code: true, name: true, degreeLevel: true, department: true },
    });
    return { programs, count: programs.length };
  }

  if (toolName === 'university.list_open_admission_cycles') {
    const admissionCycles = await prisma.admissionCycle.findMany({
      where: { institutionId, status: 'OPEN' },
      orderBy: [{ year: 'asc' }, { term: 'asc' }],
      take: 20,
      select: { id: true, name: true, year: true, term: true, applicationClosesAt: true },
    });
    return { admissionCycles, count: admissionCycles.length };
  }

  if (toolName === 'marketing.create_campaign_draft') {
    const name = requiredText(args.name, 'name', 180);
    const objective = requiredText(args.objective, 'objective', 2000);
    const segmentId = requiredText(args.audienceSegmentId, 'audienceSegmentId', 36);
    const campaignType = args.campaignType as (typeof ALLOWED_CAMPAIGN_TYPES)[number];
    const primaryChannel = args.primaryChannel as (typeof ALLOWED_CHANNELS)[number];

    const [segment, requester] = await Promise.all([
      prisma.audienceSegment.findFirst({ where: { id: segmentId, institutionId }, select: { id: true, name: true } }),
      prisma.institutionMembership.findFirst({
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
    const existing = await prisma.campaign.findFirst({
      where: { institutionId, code },
      select: { id: true, code: true, name: true, status: true },
    });
    if (existing) return { campaign: existing, idempotentReplay: true };

    const campaign = await prisma.campaign.create({
      data: {
        institutionId,
        code,
        name,
        objective,
        campaignType,
        primaryChannel,
        status: 'DRAFT',
        audienceSegmentId: segment.id,
        createdByMembershipId: requester.id,
      },
      select: { id: true, code: true, name: true, status: true },
    });
    return {
      campaign,
      audienceSegment: segment,
      idempotentReplay: false,
      note: 'Draft created. It has not been scheduled and no messages were sent.',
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
      deps.prisma,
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

export function createAgentRunGraph(deps: GraphDependencies) {
  const plan = async (state: GraphStateType) => {
    const [run, programs, cycles, segments, requester] = await Promise.all([
      deps.prisma.agentRun.findFirst({ where: { id: state.runId, institutionId: state.institutionId } }),
      deps.prisma.academicProgram.findMany({
        where: { institutionId: state.institutionId, status: 'ACTIVE' },
        select: { code: true, name: true, degreeLevel: true, department: true },
        take: 30,
      }),
      deps.prisma.admissionCycle.findMany({
        where: { institutionId: state.institutionId, status: 'OPEN' },
        select: { id: true, name: true, year: true, term: true, applicationClosesAt: true },
        take: 20,
      }),
      deps.prisma.audienceSegment.findMany({
        where: { institutionId: state.institutionId },
        select: { id: true, code: true, name: true },
        take: 20,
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

    await deps.prisma.agentRun.update({
      where: { id: run.id },
      data: { status: 'PLANNING', startedAt: run.startedAt ?? new Date(), errorMessage: null },
    });

    const schema = {
      type: 'object',
      additionalProperties: false,
      required: ['summary', 'tasks'],
      properties: {
        summary: { type: 'string', maxLength: 2000 },
        tasks: {
          type: 'array',
          minItems: 1,
          maxItems: 8,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['agentName', 'title', 'description', 'toolName', 'arguments'],
            properties: {
              agentName: { type: 'string' },
              title: { type: 'string' },
              description: { type: 'string' },
              toolName: { type: 'string', enum: Object.keys(TOOL_APPROVAL_POLICY) },
              arguments: { type: 'object' },
            },
          },
        },
      },
    };
    const generated = await deps.aiProvider.generateStructured<AgentPlan, typeof schema>({
      systemInstruction:
        'You are EDMO University OS planning agent. Create a factual plan with only the listed tools. Never invent institution, programme or audience identifiers. Never send or schedule marketing messages. Campaign draft creation requires human approval.',
      prompt:
        'Institution context:\n' +
        JSON.stringify({ programs, openAdmissionCycles: cycles, audienceSegments: segments }) +
        '\n\nObjective:\n' + state.objective +
        '\n\nRegistered tools:\n' +
        'university.list_programs: read active programmes; empty arguments.\n' +
        'university.list_open_admission_cycles: read open cycles; empty arguments.\n' +
        'marketing.create_campaign_draft: create one campaign in DRAFT state; requires name, objective, allowed campaignType, allowed primaryChannel and an institution audienceSegmentId. Cannot schedule or send.',
      schemaName: 'edmo_marketing_agent_plan_v1',
      schema,
      temperature: 0.1,
      maxOutputTokens: 1800,
      metadata: {
        objective: state.objective,
        primaryAudienceSegmentId: segments[0]?.id ?? '',
      },
    });
    const parsedPlan = parseAgentPlan(generated.output, new Set(segments.map((item) => item.id)));
    await deps.prisma.$transaction(async (tx) => {
      await tx.agentRun.update({ where: { id: state.runId }, data: { status: 'RUNNING', plan: parsedPlan as never } });
      for (let index = 0; index < parsedPlan.tasks.length; index += 1) {
        const task = parsedPlan.tasks[index];
        const requiresApproval = TOOL_APPROVAL_POLICY[task.toolName] === 'HUMAN_APPROVAL';
        await tx.agentTask.upsert({
          where: {
            institutionId_agentRunId_sequence: {
              institutionId: state.institutionId,
              agentRunId: state.runId,
              sequence: index + 1,
            },
          },
          create: {
            institutionId: state.institutionId,
            agentRunId: state.runId,
            sequence: index + 1,
            agentName: task.agentName,
            title: task.title,
            description: task.description,
            toolName: task.toolName,
            input: task.arguments as never,
            requiresApproval,
            status: requiresApproval ? 'WAITING_FOR_APPROVAL' : 'PENDING',
          },
          update: {},
        });
      }
    });
    return { plan: parsedPlan };
  };

  const executeReads = async (state: GraphStateType) => {
    const tasks = await deps.prisma.agentTask.findMany({
      where: {
        institutionId: state.institutionId,
        agentRunId: state.runId,
        requiresApproval: false,
        status: { in: ['PENDING', 'RUNNING'] },
      },
      orderBy: { sequence: 'asc' },
    });
    const readToolResults: Array<Record<string, unknown>> = [];
    for (const task of tasks) {
      await deps.prisma.agentTask.update({
        where: { id: task.id },
        data: { status: 'RUNNING', startedAt: task.startedAt ?? new Date() },
      });
      try {
        const output = await executeAuditedTool(deps, state, task);
        await deps.prisma.agentTask.update({
          where: { id: task.id },
          data: { status: 'COMPLETED', output: output as never, completedAt: new Date() },
        });
        readToolResults.push({ sequence: task.sequence, toolName: task.toolName, output });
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
    return { result: { readToolResults } };
  };

  const approvalGate = async (state: GraphStateType) => {
    const task = await deps.prisma.agentTask.findFirst({
      where: { institutionId: state.institutionId, agentRunId: state.runId, requiresApproval: true },
      orderBy: { sequence: 'asc' },
    });
    if (!task) return { approved: false, approvalRequired: false };

    const existing = await deps.prisma.agentApprovalRequest.findUnique({
      where: { institutionId_agentRunId: { institutionId: state.institutionId, agentRunId: state.runId } },
    });
    const approval = existing ?? (await deps.prisma.agentApprovalRequest.create({
      data: {
        institutionId: state.institutionId,
        agentRunId: state.runId,
        actionSummary: 'Create a marketing campaign draft. No messages will be scheduled or sent.',
        payload: {
          taskId: task.id,
          taskTitle: task.title,
          toolName: task.toolName,
          arguments: task.input,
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
      message: 'A different authorized staff member must review this proposed campaign draft.',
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
      await deps.prisma.agentRun.update({ where: { id: state.runId }, data: { status: 'RUNNING' } });
      return { approved: false, approvalRequired: true, result: { approval: 'REJECTED', reason: resume.reason ?? null } };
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
    if (!task || !approval?.reviewedByMembershipId) throw new Error('Campaign write is blocked without a persisted approval.');
    const output = await executeAuditedTool(deps, state, task);
    await deps.prisma.agentTask.update({
      where: { id: task.id },
      data: { status: 'COMPLETED', output: output as never, completedAt: new Date() },
    });
    return { result: { ...state.result, campaignDraft: output } };
  };

  const finish = async (state: GraphStateType) => {
    const tasks = await deps.prisma.agentTask.findMany({
      where: { institutionId: state.institutionId, agentRunId: state.runId },
      orderBy: { sequence: 'asc' },
      select: { sequence: true, agentName: true, title: true, toolName: true, status: true, output: true },
    });
    const result = {
      summary: state.plan?.summary ?? 'Agent workflow completed.',
      approval: state.approvalRequired ? (state.approved ? 'APPROVED' : 'REJECTED') : 'NOT_REQUIRED',
      tasks,
      ...state.result,
    };
    await deps.prisma.agentRun.update({
      where: { id: state.runId },
      data: { status: 'COMPLETED', result: result as never, completedAt: new Date(), errorMessage: null },
    });
    return { result };
  };

  return new StateGraph(GraphState)
    .addNode('build_plan', plan)
    .addNode('execute_reads', executeReads)
    .addNode('approval_gate', approvalGate)
    .addNode('create_draft', createDraft)
    .addNode('finish', finish)
    .addEdge(START, 'build_plan')
    .addEdge('build_plan', 'execute_reads')
    .addEdge('execute_reads', 'approval_gate')
    .addConditionalEdges('approval_gate', (state) => state.approved ? 'create_draft' : 'finish', {
      create_draft: 'create_draft',
      finish: 'finish',
    })
    .addEdge('create_draft', 'finish')
    .addEdge('finish', END)
    .compile({ checkpointer: deps.checkpointer });
}

export type { GraphStateType };
