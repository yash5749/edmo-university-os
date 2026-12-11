import { Module } from '@nestjs/common';
import { HealthController } from './health/health.controller.js';
import { HealthService } from './health/health.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AgentRunsModule } from './agent-runs/agent-runs.module.js';
import { MarketingModule } from './marketing/marketing.module.js';
import { StudentEngagementModule } from './student-engagement/student-engagement.module.js';
import { AdmissionsModule } from './admissions/admissions.module.js';
import { EnrollmentModule } from './enrollment/enrollment.module.js';
import { AuthModule } from './auth/auth.module.js';
import { AuditModule } from './audit/audit.module.js';

@Module({
  imports: [PrismaModule, AuthModule, AuditModule, AgentRunsModule, MarketingModule, StudentEngagementModule, AdmissionsModule, EnrollmentModule],
  controllers: [HealthController],
  providers: [HealthService],
})
export class AppModule {}
