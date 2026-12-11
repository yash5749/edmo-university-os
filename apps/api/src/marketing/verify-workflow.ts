import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { createPrismaAdapter, PrismaClient } from '@edmo/database';
import { MockAiProvider } from '@edmo/ai-provider';
import { MarketingService } from './marketing.service.js';

dotenv.config({ path: resolve(process.cwd(), '../../.env') });
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required to verify Marketing Operations.');

const prisma = new PrismaClient({ adapter: createPrismaAdapter(url) });
const service = new MarketingService(prisma, new MockAiProvider());

async function main(): Promise<void> {
  const context = await service.getDemoContext();
  const institutionId = context.institution.id;
  const manager = context.memberships.find((x) => x.role === 'MARKETING_MANAGER');
  const admin = context.memberships.find((x) => x.role === 'INSTITUTION_ADMIN');
  if (!manager || !admin || manager.user.displayName === admin.user.displayName) {
    throw new Error('Northstar seed must contain separate marketing-manager and admin accounts.');
  }

  const segment = await service.createSegment(institutionId, manager.id, {
    name: 'Milestone 4 verification segment',
    description: 'Disposable integration-test segment.',
    programCodes: ['BS-CS'],
    stages: ['INQUIRY', 'ENGAGED'],
  });
  const segmentPreview = await service.previewSegment(institutionId, manager.id, segment.id);
  if (segmentPreview.totalMatches !== 3 || segmentPreview.consented !== 1 || segmentPreview.suppressed !== 2) {
    throw new Error('Consent-aware audience preview failed: ' + JSON.stringify({
      total: segmentPreview.totalMatches,
      consented: segmentPreview.consented,
      suppressed: segmentPreview.suppressed,
    }));
  }

  const campaign = await service.createCampaign(institutionId, manager.id, {
    name: 'Milestone 4 verification campaign',
    objective: 'Introduce prospective students to the fictional Computer Science programme and explain how to learn more.',
    campaignType: 'PROGRAM_AWARENESS',
    audienceSegmentId: segment.id,
    primaryChannel: 'EMAIL',
  });

  const generated = await service.generateCampaignContent(institutionId, manager.id, campaign.id);
  if (generated.status !== 'DRAFT' || !generated.subject || !generated.bodyText) {
    throw new Error('Campaign content generation did not produce a persisted draft.');
  }

  const approvalRequest = await service.requestCampaignApproval(institutionId, manager.id, campaign.id);
  let selfApprovalRejected = false;
  try {
    await service.reviewCampaignApproval(
      institutionId, manager.id, approvalRequest.approval.id, 'APPROVE', 'Must not self-approve.',
    );
  } catch {
    selfApprovalRejected = true;
  }
  if (!selfApprovalRejected) throw new Error('Campaign requester was able to approve their own campaign.');

  const approval = await service.reviewCampaignApproval(
    institutionId, admin.id, approvalRequest.approval.id, 'APPROVE', 'Independent integration-test approval.',
  );
  if (approval.status !== 'APPROVED') throw new Error('Independent campaign approval did not persist.');

  const delivery = await service.simulateCampaignDelivery(institutionId, admin.id, campaign.id);
  if (delivery.mode !== 'SIMULATED' || delivery.deliveryEventsCreated !== 1 || delivery.externalMessagesSent !== 0) {
    throw new Error('Simulated delivery consent check or send isolation failed: ' + JSON.stringify(delivery));
  }

  const firstMetrics = await service.campaignMetrics(institutionId, manager.id, campaign.id);
  if (firstMetrics.audience.contacted !== 1 || firstMetrics.audience.suppressed !== 2) {
    throw new Error('Campaign audience status counts are incorrect.');
  }

  const deliveredMember = await prisma.campaignAudienceMember.findFirst({
    where: { institutionId, campaignId: campaign.id, status: 'CONTACTED' },
    select: { prospectId: true },
  });
  if (!deliveredMember) throw new Error('Expected one consented simulated recipient.');

  await service.recordSimulatedEngagement(
    institutionId, admin.id, campaign.id, deliveredMember.prospectId,
    'OPENED', 'm4-open-' + campaign.id,
  );
  await service.recordSimulatedEngagement(
    institutionId, admin.id, campaign.id, deliveredMember.prospectId,
    'UNSUBSCRIBED', 'm4-unsubscribe-' + campaign.id,
  );

  const latestMarketingConsent = await prisma.consentRecord.findFirst({
    where: { institutionId, prospectId: deliveredMember.prospectId, channel: 'EMAIL', purpose: 'MARKETING' },
    orderBy: [{ capturedAt: 'desc' }, { createdAt: 'desc' }],
  });
  if (latestMarketingConsent?.status !== 'REVOKED') {
    throw new Error('Unsubscribe did not append a revoked marketing-consent record.');
  }

  const secondDelivery = await service.simulateCampaignDelivery(institutionId, admin.id, campaign.id);
  const deliveredEvents = await prisma.campaignEvent.count({
    where: { institutionId, campaignId: campaign.id, eventType: 'DELIVERED' },
  });
  if (secondDelivery.deliveryEventsCreated !== 0 || deliveredEvents !== 1) {
    throw new Error('Repeated delivery created duplicate delivery events.');
  }

  const metrics = await service.campaignMetrics(institutionId, manager.id, campaign.id);
  if (metrics.events.DELIVERED !== 1 || metrics.events.OPENED !== 1 || metrics.events.UNSUBSCRIBED !== 1) {
    throw new Error('Campaign metrics do not reflect the recorded event history.');
  }
  if (metrics.rates.openRate !== 100) throw new Error('Open rate calculation is incorrect.');

  console.info('EDMO Marketing Operations verification passed.', {
    segmentMatches: segmentPreview.totalMatches,
    consented: segmentPreview.consented,
    suppressed: segmentPreview.suppressed,
    requesterSelfApproval: 'blocked',
    independentApproval: 'passed',
    simulatedDeliveries: delivery.deliveryEventsCreated,
    outboundMessages: 0,
    unsubscribeRevokedConsent: true,
    duplicateDeliveryEvents: 0,
    events: metrics.events,
  });

  await prisma.campaign.deleteMany({ where: { id: campaign.id, institutionId } });
  await prisma.audienceSegment.deleteMany({ where: { id: segment.id, institutionId } });
}

main()
  .catch((error: unknown) => {
    console.error('Marketing Operations verification failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
