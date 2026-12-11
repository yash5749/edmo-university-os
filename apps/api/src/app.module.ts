import { Module } from '@nestjs/common';
import { HealthController } from './health/health.controller.js';
import { HealthService } from './health/health.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AgentRunsModule } from './agent-runs/agent-runs.module.js';
import { MarketingModule } from './marketing/marketing.module.js';

@Module({
  imports: [PrismaModule, AgentRunsModule, MarketingModule],
  controllers: [HealthController],
  providers: [HealthService],
})
export class AppModule {}
