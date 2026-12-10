import { Body, Controller, Get, Headers, Param, Post } from '@nestjs/common';
import { AgentRunsService } from './agent-runs.service.js';
import { CreateAgentRunDto, ReviewAgentApprovalDto } from './agent-runs.dto.js';

@Controller('agent-runs')
export class AgentRunsController {
  constructor(private readonly service: AgentRunsService) {}

  @Post()
  create(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() body: CreateAgentRunDto,
  ) {
    return this.service.createRun(institutionId, membershipId, idempotencyKey, body);
  }

  @Get()
  list(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
  ) {
    return this.service.listRuns(institutionId, membershipId);
  }

  @Get(':runId')
  get(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
    @Param('runId') runId: string,
  ) {
    return this.service.getRun(institutionId, membershipId, runId);
  }

  @Post(':runId/approval')
  review(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
    @Param('runId') runId: string,
    @Body() body: ReviewAgentApprovalDto,
  ) {
    return this.service.reviewApproval(institutionId, membershipId, runId, body);
  }
}
