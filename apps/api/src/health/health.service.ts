import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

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

    return {
      status: 'ready' as const,
      service: 'edmo-api',
      checks: {
        database: 'ok' as const,
      },
      timestamp: new Date().toISOString(),
    };
  }
}
