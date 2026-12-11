import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { Queue, Worker } from 'bullmq';
import { Command } from '@langchain/langgraph';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { createAiProviderFromEnv } from '@edmo/ai-provider';
import { AGENT_RUN_QUEUE_NAME, ENROLLMENT_REMINDER_QUEUE_NAME, type AgentQueueJob } from '@edmo/shared';
import { createPrismaAdapter, PrismaClient } from '@edmo/database';
import { createAgentRunGraph } from './agent-run/graph.js';
import { createAdmissionsAgentRunGraph } from './agent-run/admissions-graph.js';
import { createMarketSearchProviderFromEnv } from './agent-run/market-search.js';
import { refreshEnrollmentReminders } from './enrollment-reminders/refresh-reminders.js';

dotenv.config({ path: resolve(process.cwd(), '../../.env') });

async function bootstrap(): Promise<void> {
  if (process.env.WORKER_ENABLED === 'false') {
    console.info('EDMO worker is disabled by WORKER_ENABLED=false.');
    return;
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required by the EDMO worker.');

  const prisma = new PrismaClient({ adapter: createPrismaAdapter(databaseUrl) });
  const checkpointer = PostgresSaver.fromConnString(databaseUrl);
  await prisma.$connect();
  await checkpointer.setup();
  const aiProvider = createAiProviderFromEnv();
  const marketingGraph = createAgentRunGraph({
    prisma,
    aiProvider,
    marketSearch: createMarketSearchProviderFromEnv(),
    checkpointer,
  });
  const admissionsGraph = createAdmissionsAgentRunGraph({ prisma, aiProvider, checkpointer });
  const connection = {
    host: process.env.REDIS_HOST ?? 'localhost',
    port: Number(process.env.REDIS_PORT ?? 6379),
    ...(process.env.REDIS_PASSWORD ? { password: process.env.REDIS_PASSWORD } : {}),
    maxRetriesPerRequest: null,
  };

  await refreshEnrollmentReminders(prisma);
  const reminderQueue = new Queue(ENROLLMENT_REMINDER_QUEUE_NAME, { connection });
  await reminderQueue.add('hourly-enrollment-reminder-refresh', {}, {
    jobId: 'hourly-enrollment-reminder-refresh',
    repeat: { pattern: '0 * * * *' },
  });
  const reminderWorker = new Worker(
    ENROLLMENT_REMINDER_QUEUE_NAME,
    async () => refreshEnrollmentReminders(prisma),
    { connection, concurrency: 1 },
  );
  reminderWorker.on('completed', (job, result: unknown) => {
    console.info('Enrollment reminder refresh ' + (job.id ?? 'unknown') + ' completed.', result);
  });
  reminderWorker.on('failed', (job, error) => {
    console.error('Enrollment reminder refresh ' + (job?.id ?? 'unknown') + ' failed:', error.message);
  });
  reminderWorker.on('error', (error) => console.error('EDMO reminder worker error:', error));

  const worker = new Worker<AgentQueueJob>(
    AGENT_RUN_QUEUE_NAME,
    async (job) => {
      const { runId, institutionId } = job.data;
      const run = await prisma.agentRun.findFirst({ where: { id: runId, institutionId } });
      if (!run) throw new Error('Agent run not found for queued job.');
      if (['COMPLETED', 'CANCELLED', 'FAILED'].includes(run.status)) return { runId, status: run.status, skipped: true };

      const config = { configurable: { thread_id: runId } };
      const graph = (run.workflowType === 'ADMISSIONS_REVIEW' ? admissionsGraph : marketingGraph) as unknown as {
        invoke(input: unknown, config: { configurable: { thread_id: string } }): Promise<unknown>;
      };
      if (job.data.action === 'start') {
        if (run.status === 'WAITING_FOR_APPROVAL') return { runId, status: run.status, skipped: true };
        await graph.invoke({
          runId,
          institutionId,
          requesterMembershipId: run.requestedByMembershipId,
          objective: run.objective,
        }, config);
      } else {
        if (!job.data.decision) throw new Error('Resume job is missing an approval decision.');
        if (run.status !== 'WAITING_FOR_APPROVAL') return { runId, status: run.status, skipped: true };
        await graph.invoke(new Command({ resume: job.data.decision }), config);
      }

      const after = await prisma.agentRun.findFirst({
        where: { id: runId, institutionId },
        select: { status: true },
      });
      await job.updateProgress(100);
      return { runId, status: after?.status ?? 'UNKNOWN' };
    },
    { connection, concurrency: 2 },
  );

  worker.on('ready', () => console.info('EDMO agent worker is ready.'));
  worker.on('completed', (job) => console.info('Agent job ' + (job.id ?? 'unknown') + ' completed.'));
  worker.on('failed', (job, error) => {
    console.error('Agent job ' + (job?.id ?? 'unknown') + ' failed:', error.message);
    if (job && job.attemptsMade >= Number(job.opts.attempts ?? 1)) {
      void prisma.agentRun.updateMany({
        where: {
          id: job.data.runId,
          institutionId: job.data.institutionId,
          status: { notIn: ['COMPLETED', 'WAITING_FOR_APPROVAL', 'CANCELLED'] },
        },
        data: { status: 'FAILED', errorMessage: error.message.slice(0, 2000), completedAt: new Date() },
      });
    }
  });
  worker.on('error', (error) => console.error('EDMO agent worker error:', error));

  const shutdown = async (signal: string) => {
    console.info('Received ' + signal + '; closing EDMO worker.');
    await Promise.all([worker.close(), reminderWorker.close(), reminderQueue.close()]);
    await checkpointer.end();
    await prisma.$disconnect();
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  console.info('EDMO agent worker listening on "' + AGENT_RUN_QUEUE_NAME + '".');
}

void bootstrap().catch((error: unknown) => {
  console.error('EDMO worker failed to start:', error);
  process.exitCode = 1;
});
