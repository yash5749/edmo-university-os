import { Injectable } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { AGENT_RUN_QUEUE_NAME, createRedisConnectionOptions } from '@edmo/shared';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class HealthService implements OnModuleDestroy {
  private readonly queue: Queue;

  constructor(private readonly prisma: PrismaService) {
    this.queue = new Queue(AGENT_RUN_QUEUE_NAME, {
      connection: createRedisConnectionOptions(),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue.close();
  }

  getStatus() {
    return {
      status: 'ok' as const,
      service: 'edmo-api',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      environment: process.env.NODE_ENV ?? 'development',
    };
  }

  async getReadiness() {
    await this.prisma.$queryRawUnsafe('SELECT 1');
    const redis = await this.queue.client;
    await redis.ping();
    return {
      status: 'ready' as const,
      service: 'edmo-api',
      checks: { database: 'ok' as const, redis: 'ok' as const },
      timestamp: new Date().toISOString(),
    };
  }
}
