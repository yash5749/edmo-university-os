import {
  Body, Controller, Get, Headers, Param, Post, Query,
} from '@nestjs/common';
import { MarketingService } from './marketing.service.js';
import {
  CaptureMarketingConsentDto,
  CreateCampaignDto,
  CreateProspectDto,
  CreateSegmentDto,
  RecordCampaignEngagementDto,
  ReviewCampaignApprovalDto,
} from './marketing.dto.js';

@Controller('marketing')
export class MarketingController {
  constructor(private readonly service: MarketingService) {}

  private context(institutionId: string, membershipId: string) {
    return { institutionId, membershipId };
  }

  @Get('demo-context')
  getDemoContext() { return this.service.getDemoContext(); }

  @Get('dashboard')
  dashboard(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
  ) {
    return this.service.dashboard(institutionId, membershipId);
  }

  @Get('prospects')
  listProspects(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
    @Query('q') query?: string,
    @Query('stage') stage?: string,
    @Query('source') source?: string,
  ) {
    return this.service.listProspects(institutionId, membershipId, { query, stage, source });
  }

  @Post('prospects')
  createProspect(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
    @Body() body: CreateProspectDto,
  ) {
    return this.service.createProspect(institutionId, membershipId, body);
  }

  @Post('consent')
  captureConsent(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
    @Body() body: CaptureMarketingConsentDto,
  ) {
    return this.service.captureConsent(institutionId, membershipId, body);
  }

  @Get('segments')
  listSegments(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
  ) {
    return this.service.listSegments(institutionId, membershipId);
  }

  @Post('segments')
  createSegment(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
    @Body() body: CreateSegmentDto,
  ) {
    return this.service.createSegment(institutionId, membershipId, body);
  }

  @Get('segments/:segmentId/preview')
  previewSegment(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
    @Param('segmentId') segmentId: string,
  ) {
    return this.service.previewSegment(institutionId, membershipId, segmentId);
  }

  @Get('campaigns')
  listCampaigns(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
  ) {
    return this.service.listCampaigns(institutionId, membershipId);
  }

  @Post('campaigns')
  createCampaign(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
    @Body() body: CreateCampaignDto,
  ) {
    return this.service.createCampaign(institutionId, membershipId, body);
  }

  @Post('campaigns/:campaignId/generate-content')
  generateContent(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
    @Param('campaignId') campaignId: string,
  ) {
    return this.service.generateCampaignContent(institutionId, membershipId, campaignId);
  }

  @Get('campaigns/:campaignId/audience')
  previewAudience(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
    @Param('campaignId') campaignId: string,
  ) {
    return this.service.previewCampaignAudience(institutionId, membershipId, campaignId);
  }

  @Post('campaigns/:campaignId/request-approval')
  requestApproval(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
    @Param('campaignId') campaignId: string,
  ) {
    return this.service.requestCampaignApproval(institutionId, membershipId, campaignId);
  }

  @Get('approvals')
  listApprovals(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
  ) {
    return this.service.listApprovals(institutionId, membershipId);
  }

  @Post('approvals/:approvalId/review')
  reviewApproval(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
    @Param('approvalId') approvalId: string,
    @Body() body: ReviewCampaignApprovalDto,
  ) {
    return this.service.reviewCampaignApproval(institutionId, membershipId, approvalId, body.decision, body.reason);
  }

  @Post('campaigns/:campaignId/simulate-delivery')
  simulateDelivery(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
    @Param('campaignId') campaignId: string,
  ) {
    return this.service.simulateCampaignDelivery(institutionId, membershipId, campaignId);
  }

  @Get('campaigns/:campaignId/metrics')
  metrics(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
    @Param('campaignId') campaignId: string,
  ) {
    return this.service.campaignMetrics(institutionId, membershipId, campaignId);
  }

  @Post('campaigns/:campaignId/engagement')
  engagement(
    @Headers('x-institution-id') institutionId: string,
    @Headers('x-membership-id') membershipId: string,
    @Param('campaignId') campaignId: string,
    @Body() body: RecordCampaignEngagementDto,
  ) {
    return this.service.recordSimulatedEngagement(
      institutionId, membershipId, campaignId,
      body.prospectId, body.eventType, body.idempotencyKey,
    );
  }
}
