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
  | 'admissions.list_review_queue'
  | 'admissions.get_application_packet'
  | 'admissions.save_reviewer_briefing';

interface ReviewPlan {
  summary: string;
  applicationId: string;
  applicationNumber: string;
  reviewId: string;
  focus: string;
}

interface ReviewerBriefing {
  summary: string;
  attentionItems: string[];
  recommendedNextSteps: string[];
  uncertaintyNotes: string[];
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
  checkpointer: PostgresSaver;
}

const GraphState = Annotation.Root({
  runId: Annotation<string>(),
  institutionId: Annotation<string>(),
  requesterMembershipId: Annotation<string>(),
  objective: Annotation<string>(),
  reviewPlan: Annotation<ReviewPlan | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  toolResults: Annotation<ToolResult[]>({
    reducer: (_current, update) => update,
    default: () => [],
  }),
  briefing: Annotation<ReviewerBriefing | null>({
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
  'admissions.list_review_queue': 'READ_ONLY',
  'admissions.get_application_packet': 'READ_ONLY',
  'admissions.save_reviewer_briefing': 'HUMAN_APPROVAL',
};

const REVIEWABLE_APPLICATION_STATUSES = [
  'AWAITING_DOCUMENTS',
  'READY_FOR_REVIEW',
  'UNDER_REVIEW',
  'DECISION_PENDING',
] as const;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function objectValue(value: unknown): Record<string, unknown> {
  return isObject(value) ? value : {};
}

function requiredText(value: unknown, field: string, maxLength: number, minLength = 1): string {
  if (typeof value !== 'string' || value.trim().length < minLength || value.length > maxLength) {
    throw new Error('Invalid admissions agent field: ' + field);
  }
  return value.trim();
}

function stringList(value: unknown, field: string, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value) || value.length > maxItems) {
    throw new Error('Invalid admissions agent list: ' + field);
  }
  return value.map((item, index) => requiredText(item, field + '[' + index + ']', maxLength));
}

async function loadReviewQueue(prisma: PrismaClient, institutionId: string) {
  const rows = await prisma.application.findMany({
    where: {
      institutionId,
      status: { in: [...REVIEWABLE_APPLICATION_STATUSES] },
    },
    orderBy: [{ updatedAt: 'asc' }, { createdAt: 'asc' }],
    take: 50,
    select: {
      id: true,
      applicationNumber: true,
      status: true,
      updatedAt: true,
      offering: {
        select: {
          program: { select: { code: true, name: true, degreeLevel: true } },
          cycle: { select: { name: true, year: true, term: true, applicationClosesAt: true } },
        },
      },
      checklistItems: {
        select: {
          requirementCode: true,
          requirementName: true,
          isRequired: true,
          status: true,
        },
      },
      documents: {
        select: {
          documentType: true,
          status: true,
          extractions: {
            orderBy: { extractionVersion: 'desc' },
            take: 1,
            select: { status: true, provider: true, model: true, confidence: true },
          },
        },
      },
      reviews: {
        where: {
          status: { in: ['QUEUED', 'IN_PROGRESS'] },
          reviewerSummary: null,
        },
        orderBy: { roundNumber: 'desc' },
        take: 1,
        select: { id: true, roundNumber: true, status: true },
      },
    },
  });

  return rows.filter((row) => row.reviews.length > 0);
}

async function loadApplicationPacket(
  prisma: PrismaClient,
  institutionId: string,
  applicationId: string,
  reviewId: string,
) {
  const application = await prisma.application.findFirst({
    where: {
      institutionId,
      id: applicationId,
      status: { in: [...REVIEWABLE_APPLICATION_STATUSES] },
    },
    select: {
      id: true,
      applicationNumber: true,
      status: true,
      submittedAt: true,
      offering: {
        select: {
          program: { select: { code: true, name: true, degreeLevel: true } },
          cycle: { select: { name: true, year: true, term: true, applicationClosesAt: true } },
        },
      },
      checklistItems: {
        orderBy: { requirementCode: 'asc' },
        select: {
          requirementCode: true,
          requirementName: true,
          requirementType: true,
          isRequired: true,
          status: true,
        },
      },
      documents: {
        orderBy: { uploadedAt: 'asc' },
        select: {
          documentType: true,
          status: true,
          extractions: {
            orderBy: { extractionVersion: 'desc' },
            take: 1,
            select: { status: true, provider: true, model: true, confidence: true },
          },
        },
      },
      reviews: {
        where: {
          id: reviewId,
          status: { in: ['QUEUED', 'IN_PROGRESS'] },
          reviewerSummary: null,
        },
        take: 1,
        select: { id: true, roundNumber: true, status: true },
      },
    },
  });

  if (!application || application.reviews.length !== 1) {
    throw new Error('The selected application does not have an active review awaiting an advisory briefing.');
  }

  const requiredOutstanding = application.checklistItems.filter(
    (item) => item.isRequired && !['VERIFIED', 'WAIVED'].includes(item.status),
  );
  const unverifiedDocuments = application.documents.filter((item) => item.status !== 'VERIFIED');
  const readiness = requiredOutstanding.length
    ? 'MISSING_EVIDENCE'
    : unverifiedDocuments.length
      ? 'MANUAL_DOCUMENT_INSPECTION'
      : 'READY_FOR_HUMAN_REVIEW';

  return {
    applicationId: application.id,
    applicationNumber: application.applicationNumber,
    applicationStatus: application.status,
    submittedAt: application.submittedAt?.toISOString() ?? null,
    programme: application.offering.program,
    admissionCycle: application.offering.cycle,
    checklist: application.checklistItems,
    documents: application.documents.map((document) => ({
      documentType: document.documentType,
      status: document.status,
      latestExtraction: document.extractions[0] ?? null,
    })),
    review: application.reviews[0],
    deterministicReadiness: readiness,
    requiredOutstanding: requiredOutstanding.map((item) => ({
      requirementCode: item.requirementCode,
      requirementName: item.requirementName,
      status: item.status,
    })),
    documentsNeedingManualInspection: unverifiedDocuments.map((item) => ({
      documentType: item.documentType,
      status: item.status,
    })),
    privacy: 'The model receives application workflow data only. Applicant name, email, phone, document file names, document bytes and extracted personal values are excluded.',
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

async function executeRegisteredTool(
  deps: GraphDependencies,
  toolName: ToolName,
  args: Record<string, unknown>,
  institutionId: string,
  requesterMembershipId: string,
  runId: string,
): Promise<Record<string, unknown>> {
  if (toolName === 'admissions.list_review_queue') {
    const applications = await loadReviewQueue(deps.prisma, institutionId);
    if (!applications.length) {
      throw new Error('No applications with an active review and an empty reviewer briefing are available.');
    }
    return {
      applications: applications.map((application) => ({
        id: application.id,
        applicationNumber: application.applicationNumber,
        status: application.status,
        programme: application.offering.program,
        admissionCycle: application.offering.cycle,
        pendingRequiredItems: application.checklistItems.filter(
          (item) => item.isRequired && !['VERIFIED', 'WAIVED'].includes(item.status),
        ).length,
        documentCount: application.documents.length,
        review: application.reviews[0],
      })),
      count: applications.length,
      privacy: 'No applicant contact details or document contents are returned.',
    };
  }

  if (toolName === 'admissions.get_application_packet') {
    const applicationId = requiredText(args.applicationId, 'applicationId', 36);
    const reviewId = requiredText(args.reviewId, 'reviewId', 36);
    return loadApplicationPacket(deps.prisma, institutionId, applicationId, reviewId);
  }

  if (toolName === 'admissions.save_reviewer_briefing') {
    const applicationId = requiredText(args.applicationId, 'applicationId', 36);
    const reviewId = requiredText(args.reviewId, 'reviewId', 36);
    const applicationNumber = requiredText(args.applicationNumber, 'applicationNumber', 60);
    const readiness = requiredText(args.readiness, 'readiness', 40);
    if (!['MISSING_EVIDENCE', 'MANUAL_DOCUMENT_INSPECTION', 'READY_FOR_HUMAN_REVIEW'].includes(readiness)) {
      throw new Error('Unsupported admissions readiness classification.');
    }
    const summary = requiredText(args.summary, 'summary', 3000, 30);
    const attentionItems = stringList(args.attentionItems, 'attentionItems', 8, 500);
    const recommendedNextSteps = stringList(args.recommendedNextSteps, 'recommendedNextSteps', 8, 500);
    const uncertaintyNotes = stringList(args.uncertaintyNotes, 'uncertaintyNotes', 8, 500);

    const [approval, requester] = await Promise.all([
      deps.prisma.agentApprovalRequest.findFirst({
        where: { institutionId, agentRunId: runId, status: 'APPROVED', reviewedByMembershipId: { not: null } },
      }),
      deps.prisma.institutionMembership.findFirst({
        where: {
          id: requesterMembershipId,
          institutionId,
          status: 'ACTIVE',
          role: { in: ['INSTITUTION_ADMIN', 'ADMISSIONS_OFFICER', 'ADMISSIONS_REVIEWER'] },
        },
        select: { id: true },
      }),
    ]);
    if (!approval || !requester) {
      throw new Error('Saving the reviewer briefing requires an approved proposal and an active admissions staff requester.');
    }

    const application = await deps.prisma.application.findFirst({
      where: { id: applicationId, institutionId, applicationNumber },
      select: { id: true },
    });
    if (!application) throw new Error('Application not found in this institution.');

    const formattedBriefing = [
      'AI-ASSISTED REVIEW BRIEFING — ADVISORY ONLY',
      'Application: ' + applicationNumber,
      'Readiness: ' + readiness,
      '',
      'Summary',
      summary,
      '',
      'Attention items',
      ...(attentionItems.length ? attentionItems.map((item) => '- ' + item) : ['- None identified by the assistant.']),
      '',
      'Recommended next steps',
      ...(recommendedNextSteps.length ? recommendedNextSteps.map((item) => '- ' + item) : ['- No additional step suggested.']),
      '',
      'Uncertainty and limitations',
      ...(uncertaintyNotes.length ? uncertaintyNotes.map((item) => '- ' + item) : ['- This is an advisory summary, not a decision or document-authenticity check.']),
      '',
      'This briefing does not verify evidence, change checklist status or make an admission decision.',
    ].join('\n');

    const updated = await deps.prisma.applicationReview.updateMany({
      where: {
        institutionId,
        id: reviewId,
        applicationId,
        status: { in: ['QUEUED', 'IN_PROGRESS'] },
        reviewerSummary: null,
      },
      data: { reviewerSummary: formattedBriefing },
    });
    if (updated.count !== 1) {
      throw new Error('The review is no longer awaiting a briefing or already contains a reviewer summary; no existing summary was overwritten.');
    }

    return {
      applicationNumber,
      reviewId,
      status: 'BRIEFING_SAVED',
      note: 'Reviewer briefing saved. Application status, checklist items, document states and admission decisions were not changed.',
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
    throw new Error('Persisted admissions task references an unregistered tool.');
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
    const message = error instanceof Error ? error.message : 'Unknown admissions tool failure.';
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
): Promise<ToolResult[]> {
  const tasks = await deps.prisma.agentTask.findMany({
    where: {
      institutionId: state.institutionId,
      agentRunId: state.runId,
      requiresApproval: false,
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
          errorMessage: error instanceof Error ? error.message.slice(0, 2000) : 'Admissions tool execution failed.',
        },
      });
      throw error;
    }
  }
  return outputs;
}

export function createAdmissionsAgentRunGraph(deps: GraphDependencies) {
  const planAdmissionsReview = async (state: GraphStateType) => {
    if (deps.aiProvider.name === 'mock') {
      throw new Error(
        'The admissions review copilot requires a real LLM. Set AI_PROVIDER=openai-compatible, AI_API_KEY and AI_MODEL in the worker environment.',
      );
    }

    const [run, requester, applications] = await Promise.all([
      deps.prisma.agentRun.findFirst({
        where: { id: state.runId, institutionId: state.institutionId, workflowType: 'ADMISSIONS_REVIEW' },
      }),
      deps.prisma.institutionMembership.findFirst({
        where: {
          id: state.requesterMembershipId,
          institutionId: state.institutionId,
          status: 'ACTIVE',
          role: { in: ['INSTITUTION_ADMIN', 'ADMISSIONS_OFFICER', 'ADMISSIONS_REVIEWER'] },
        },
      }),
      loadReviewQueue(deps.prisma, state.institutionId),
    ]);
    if (!run) throw new Error('Admissions agent run not found for this institution.');
    if (!requester) throw new Error('Requester no longer has an active admissions role.');
    if (!applications.length) {
      throw new Error('No application currently has an active review without an existing reviewer briefing.');
    }

    await deps.prisma.agentRun.update({
      where: { id: run.id },
      data: { status: 'PLANNING', startedAt: run.startedAt ?? new Date(), errorMessage: null },
    });

    const candidates = applications.map((application) => ({
      applicationId: application.id,
      applicationNumber: application.applicationNumber,
      applicationStatus: application.status,
      programme: application.offering.program,
      admissionCycle: application.offering.cycle,
      requiredOutstandingCount: application.checklistItems.filter(
        (item) => item.isRequired && !['VERIFIED', 'WAIVED'].includes(item.status),
      ).length,
      documentCount: application.documents.length,
      review: application.reviews[0],
    }));
    const reviewIds = applications.flatMap((application) => application.reviews.map((review) => review.id));
    const schema = {
      type: 'object',
      additionalProperties: false,
      required: ['summary', 'applicationId', 'applicationNumber', 'reviewId', 'focus'],
      properties: {
        summary: { type: 'string', minLength: 10, maxLength: 1600 },
        applicationId: { type: 'string', enum: candidates.map((item) => item.applicationId) },
        applicationNumber: { type: 'string', enum: candidates.map((item) => item.applicationNumber) },
        reviewId: { type: 'string', enum: reviewIds },
        focus: { type: 'string', minLength: 10, maxLength: 1000 },
      },
    };
    const generated = await deps.aiProvider.generateStructured<ReviewPlan, typeof schema>({
      systemInstruction:
        'You are an admissions operations copilot for a US university. Select one application already present in the institution review queue that best matches the staff objective. Never invent or alter application IDs, application numbers or review IDs. If the objective names an application, select that exact application. You prepare an evidence-completeness briefing only. You must never recommend admit, reject, waitlist or defer, and you must never infer academic merit or document authenticity.',
      prompt:
        'Institution: Northstar University (fictional prototype).\n' +
        'Current date: ' + new Date().toISOString().slice(0, 10) + '\n' +
        'Staff objective:\n' + state.objective +
        '\n\nApplications available for review. These records contain workflow metadata only, not applicant contact details or document content:\n' +
        JSON.stringify(candidates) +
        '\n\nChoose one application and its associated active review. Focus on completeness, evidence gaps, extraction uncertainty and the next safe staff action. Do not make an admission decision.',
      schemaName: 'edmo_admissions_review_plan_v1',
      schema,
      temperature: 0.1,
      maxOutputTokens: 1400,
      metadata: {
        objective: state.objective,
        candidatesJson: JSON.stringify(candidates),
      },
    });

    const plan = generated.output;
    if (!isObject(plan)) throw new Error('Admissions planner returned an invalid plan.');
    const applicationId = requiredText(plan.applicationId, 'applicationId', 36);
    const applicationNumber = requiredText(plan.applicationNumber, 'applicationNumber', 60);
    const reviewId = requiredText(plan.reviewId, 'reviewId', 36);
    const selected = candidates.find((item) =>
      item.applicationId === applicationId &&
      item.applicationNumber === applicationNumber &&
      item.review.id === reviewId,
    );
    if (!selected) throw new Error('Admissions planner selected an application/review pair outside the current institution review queue.');

    const parsed: ReviewPlan = {
      summary: requiredText(plan.summary, 'summary', 1600, 10),
      applicationId,
      applicationNumber,
      reviewId,
      focus: requiredText(plan.focus, 'focus', 1000, 10),
    };
    await persistTasks(deps.prisma, state.institutionId, state.runId, [
      {
        sequence: 1,
        agentName: 'admissions-intake-agent',
        title: 'Inspect the active admissions review queue',
        description: 'Retrieve institution-scoped applications that already have an active reviewer assignment.',
        toolName: 'admissions.list_review_queue',
        input: {},
      },
      {
        sequence: 2,
        agentName: 'admissions-review-agent',
        title: 'Retrieve the selected application evidence packet',
        description: 'Read programme, intake, checklist, document status and extraction metadata without applicant PII.',
        toolName: 'admissions.get_application_packet',
        input: { applicationId, reviewId },
      },
    ]);
    await deps.prisma.agentRun.update({
      where: { id: state.runId },
      data: { plan: parsed as never, status: 'RUNNING' },
    });
    return { reviewPlan: parsed };
  };

  const executeAdmissionsReads = async (state: GraphStateType) => {
    const outputs = await executePendingReadTasks(deps, state);
    return { toolResults: [...state.toolResults, ...outputs] };
  };

  const synthesizeReviewerBriefing = async (state: GraphStateType) => {
    if (!state.reviewPlan) throw new Error('Admissions review plan is missing.');
    const queue = state.toolResults.find((item) => item.toolName === 'admissions.list_review_queue');
    const packetTool = state.toolResults.find((item) => item.toolName === 'admissions.get_application_packet');
    const packet = objectValue(packetTool?.output);
    if (!queue || !packetTool || packet.applicationNumber !== state.reviewPlan.applicationNumber) {
      throw new Error('Admissions evidence packet is missing or does not match the selected application.');
    }
    const checklist = Array.isArray(packet.checklist) ? packet.checklist : [];
    const documents = Array.isArray(packet.documents) ? packet.documents : [];
    const requiredOutstanding = checklist.filter((item) =>
      isObject(item) && item.isRequired === true && !['VERIFIED', 'WAIVED'].includes(String(item.status)),
    );
    const unverifiedDocuments = documents.filter((item) =>
      isObject(item) && item.status !== 'VERIFIED',
    );
    const readiness = requiredOutstanding.length
      ? 'MISSING_EVIDENCE'
      : unverifiedDocuments.length
        ? 'MANUAL_DOCUMENT_INSPECTION'
        : 'READY_FOR_HUMAN_REVIEW';

    const schema = {
      type: 'object',
      additionalProperties: false,
      required: ['summary', 'attentionItems', 'recommendedNextSteps', 'uncertaintyNotes'],
      properties: {
        summary: { type: 'string', minLength: 30, maxLength: 2500 },
        attentionItems: { type: 'array', maxItems: 8, items: { type: 'string', minLength: 5, maxLength: 500 } },
        recommendedNextSteps: { type: 'array', maxItems: 8, items: { type: 'string', minLength: 5, maxLength: 500 } },
        uncertaintyNotes: { type: 'array', maxItems: 8, items: { type: 'string', minLength: 5, maxLength: 500 } },
      },
    };
    const generated = await deps.aiProvider.generateStructured<ReviewerBriefing, typeof schema>({
      systemInstruction:
        'You prepare an advisory admissions reviewer briefing. Do not make or imply an admission decision. Do not assess academic merit, predict acceptance, verify authenticity, infer grades or treat extracted text as verified. Use only the supplied application workflow metadata. Distinguish missing required checklist items from uploaded but unverified documents. If extracted confidence is low or extraction failed, ask a human to inspect the original file. Keep recommendations procedural and evidence-focused.',
      prompt:
        'Staff objective:\n' + state.objective +
        '\n\nSelected application and focus:\n' + JSON.stringify(state.reviewPlan) +
        '\n\nSanitized application evidence packet:\n' + JSON.stringify(packet) +
        '\n\nDeterministic readiness classification (do not change it): ' + readiness +
        '\nRequired checklist items still not VERIFIED or WAIVED: ' + JSON.stringify(requiredOutstanding) +
        '\nDocuments not in VERIFIED state: ' + JSON.stringify(unverifiedDocuments) +
        '\n\nPrepare a concise reviewer summary, attention items, safe procedural next steps and uncertainty notes. No admission decision.',
      schemaName: 'edmo_admissions_reviewer_briefing_v1',
      schema,
      temperature: 0.1,
      maxOutputTokens: 2000,
      metadata: {
        applicationNumber: state.reviewPlan.applicationNumber,
        readiness,
      },
    });
    if (!isObject(generated.output)) throw new Error('Admissions briefing model returned an invalid result.');
    const briefing: ReviewerBriefing = {
      summary: requiredText(generated.output.summary, 'briefing.summary', 2500, 30),
      attentionItems: stringList(generated.output.attentionItems, 'briefing.attentionItems', 8, 500),
      recommendedNextSteps: stringList(generated.output.recommendedNextSteps, 'briefing.recommendedNextSteps', 8, 500),
      uncertaintyNotes: stringList(generated.output.uncertaintyNotes, 'briefing.uncertaintyNotes', 8, 500),
    };
    const maxSequence = await deps.prisma.agentTask.aggregate({
      where: { institutionId: state.institutionId, agentRunId: state.runId },
      _max: { sequence: true },
    });
    const writeInput = {
      applicationId: state.reviewPlan.applicationId,
      applicationNumber: state.reviewPlan.applicationNumber,
      reviewId: state.reviewPlan.reviewId,
      readiness,
      summary: briefing.summary,
      attentionItems: briefing.attentionItems,
      recommendedNextSteps: briefing.recommendedNextSteps,
      uncertaintyNotes: briefing.uncertaintyNotes,
    };
    await persistTasks(deps.prisma, state.institutionId, state.runId, [{
      sequence: (maxSequence._max.sequence ?? 0) + 1,
      agentName: 'admissions-review-agent',
      title: 'Save the advisory reviewer briefing',
      description: 'Persist the generated briefing to the active reviewer record only after an independent staff approval.',
      toolName: 'admissions.save_reviewer_briefing',
      input: writeInput,
      requiresApproval: true,
    }]);

    const result = {
      summary: briefing.summary,
      applicationNumber: state.reviewPlan.applicationNumber,
      applicationId: state.reviewPlan.applicationId,
      reviewId: state.reviewPlan.reviewId,
      readiness,
      attentionItems: briefing.attentionItems,
      recommendedNextSteps: briefing.recommendedNextSteps,
      uncertaintyNotes: briefing.uncertaintyNotes,
      checklist: packet.checklist,
      documents: packet.documents,
      approval: 'PENDING',
      boundary: 'This is advisory only. No checklist state, document state, application status or admission decision was changed.',
    };
    await deps.prisma.agentRun.update({
      where: { id: state.runId },
      data: { result: result as never, status: 'RUNNING' },
    });
    return { briefing, result };
  };

  const approvalGate = async (state: GraphStateType) => {
    const task = await deps.prisma.agentTask.findFirst({
      where: { institutionId: state.institutionId, agentRunId: state.runId, requiresApproval: true },
      orderBy: { sequence: 'asc' },
    });
    if (!task) throw new Error('Admissions reviewer briefing task was not created.');
    const existing = await deps.prisma.agentApprovalRequest.findUnique({
      where: { institutionId_agentRunId: { institutionId: state.institutionId, agentRunId: state.runId } },
    });
    const approval = existing ?? (await deps.prisma.agentApprovalRequest.create({
      data: {
        institutionId: state.institutionId,
        agentRunId: state.runId,
        actionSummary: 'Save an advisory reviewer briefing for application ' + state.reviewPlan?.applicationNumber + '. This does not make an admission decision or verify documents.',
        payload: {
          taskId: task.id,
          taskTitle: task.title,
          toolName: task.toolName,
          proposal: task.input,
          status: 'ADVISORY_BRIEFING_ONLY',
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
      message: 'A different authorized admissions staff member must review the advisory briefing before it is saved.',
    }) as ApprovalResume;

    if (!isObject(resume) || typeof resume.approved !== 'boolean' || typeof resume.reviewerMembershipId !== 'string') {
      throw new Error('Admissions approval resume payload is invalid.');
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
          role: { in: ['INSTITUTION_ADMIN', 'ADMISSIONS_OFFICER', 'ADMISSIONS_REVIEWER'] },
        },
      }),
      deps.prisma.institutionMembership.findFirst({
        where: { id: state.requesterMembershipId, institutionId: state.institutionId },
        select: { userId: true },
      }),
    ]);
    if (!persisted || !reviewer || !requester || reviewer.userId === requester.userId) {
      throw new Error('Admissions approval must come from a different active institution administrator, officer or reviewer.');
    }
    if (persisted.reviewedByMembershipId !== reviewer.id) throw new Error('Persisted admissions reviewer does not match resume payload.');
    if (resume.approved && persisted.status !== 'APPROVED') throw new Error('Approval must be persisted before admissions workflow resume.');
    if (!resume.approved && persisted.status !== 'REJECTED') throw new Error('Rejection must be persisted before admissions workflow resume.');

    if (!resume.approved) {
      await deps.prisma.agentTask.update({
        where: { id: task.id },
        data: {
          status: 'SKIPPED',
          output: { skipped: true, reason: resume.reason ?? 'Rejected by admissions reviewer.' } as never,
          completedAt: new Date(),
        },
      });
      return {
        approved: false,
        approvalRequired: true,
        result: { ...state.result, approval: 'REJECTED', approvalReason: resume.reason ?? null },
      };
    }

    await deps.prisma.agentTask.update({
      where: { id: task.id },
      data: { status: 'RUNNING', startedAt: task.startedAt ?? new Date() },
    });
    return { approved: true, approvalRequired: true };
  };

  const saveBriefing = async (state: GraphStateType) => {
    const [task, approval] = await Promise.all([
      deps.prisma.agentTask.findFirst({
        where: { institutionId: state.institutionId, agentRunId: state.runId, requiresApproval: true },
      }),
      deps.prisma.agentApprovalRequest.findFirst({
        where: { institutionId: state.institutionId, agentRunId: state.runId, status: 'APPROVED' },
      }),
    ]);
    if (!task || !approval?.reviewedByMembershipId) {
      throw new Error('Saving an admissions briefing is blocked without a persisted independent approval.');
    }
    const output = await executeAuditedTool(deps, state, task);
    await deps.prisma.agentTask.update({
      where: { id: task.id },
      data: { status: 'COMPLETED', output: output as never, completedAt: new Date() },
    });
    return {
      result: {
        ...state.result,
        savedBriefing: output,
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
      approval: state.approvalRequired ? (state.approved ? 'APPROVED' : 'REJECTED') : 'NOT_REQUIRED',
      tasks,
    };
    await deps.prisma.agentRun.update({
      where: { id: state.runId },
      data: { status: 'COMPLETED', result: result as never, completedAt: new Date(), errorMessage: null },
    });
    return { result };
  };

  return new StateGraph(GraphState)
    .addNode('plan_admissions_review', planAdmissionsReview)
    .addNode('execute_admissions_reads', executeAdmissionsReads)
    .addNode('synthesize_reviewer_briefing', synthesizeReviewerBriefing)
    .addNode('approval_gate', approvalGate)
    .addNode('save_briefing', saveBriefing)
    .addNode('finish', finish)
    .addEdge(START, 'plan_admissions_review')
    .addEdge('plan_admissions_review', 'execute_admissions_reads')
    .addEdge('execute_admissions_reads', 'synthesize_reviewer_briefing')
    .addEdge('synthesize_reviewer_briefing', 'approval_gate')
    .addConditionalEdges('approval_gate', (state) => state.approved ? 'save_briefing' : 'finish', {
      save_briefing: 'save_briefing',
      finish: 'finish',
    })
    .addEdge('save_briefing', 'finish')
    .addEdge('finish', END)
    .compile({ checkpointer: deps.checkpointer });
}
