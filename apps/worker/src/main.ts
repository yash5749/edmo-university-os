import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { Worker } from 'bullmq';

dotenv.config({ path: resolve(process.cwd(), '../../.env') });

const queueName = 'edmo-system';
const connection = {
  host: process.env.REDIS_HOST ?? 'localhost',
  port: Number(process.env.REDIS_PORT ?? 6379),
  ...(process.env.REDIS_PASSWORD ? { password: process.env.REDIS_PASSWORD } : {}),
  maxRetriesPerRequest: null,
};

if (process.env.WORKER_ENABLED === 'false') {
  console.info('EDMO worker is disabled by WORKER_ENABLED=false.');
} else {
  const worker = new Worker(
    queueName,
    async (job) => {
      if (job.name !== 'system-health-check') {
        throw new Error('No processor registered for job: ' + job.name);
      }
      return {
        status: 'processed',
        jobId: job.id,
        processedAt: new Date().toISOString(),
      };
    },
    { connection, concurrency: 2 },
  );

  worker.on('ready', () => {
    console.info('EDMO worker connected; listening on queue "' + queueName + '".');
  });
  worker.on('completed', (job) => {
    console.info('Job ' + (job.id ?? 'unknown') + ' completed.');
  });
  worker.on('failed', (job, error) => {
    console.error('Job ' + (job?.id ?? 'unknown') + ' failed:', error.message);
  });
  worker.on('error', (error) => {
    console.error('EDMO worker connection/runtime error:', error);
  });

  const shutdown = async (signal: string) => {
    console.info('Received ' + signal + '; closing worker gracefully.');
    await worker.close();
    process.exit(0);
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}
