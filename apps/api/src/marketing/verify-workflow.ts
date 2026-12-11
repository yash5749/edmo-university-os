import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createPrismaAdapter, PrismaClient } from '@edmo/database';
import { MarketingService } from './marketing.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

dotenv.config({ path: resolve(process.cwd(), '../../.env') });
process.env.AI_PROVIDER = 'mock';
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required to verify Marketing Operations.');

const prisma = new PrismaClient({ adapter: createPrismaAdapter(url) });
const service = new MarketingService(prisma as unknown as PrismaService);

async function main(): Promise<void> {
  const context = await service.getDemoContext();
  const institutionId = context.institution.id;
  const manager = context.memberships.find((x) => x.role === 'MARKETING_MANAGER');
  const admin = context.memberships.find((x) => x.role === 'INSTITUTION_ADMIN');
  if (!manager || !admin || manager.user.displayName === admin.user.displayName) {
    throw new Error('Northstar seed must contain separate marketing-manager and admin accounts.');
  }

  let testProspectId: string | undefined;
  let segmentId: string | undefined;
  let campaignId: string | undefined;

  try {
    const testProspect = await service.createProspect(institutionId, manager.id, {
      firstName: 'Milestone',
      lastName: 'Verification',
      email: 'm4-' + randomUUID() + '@example.test',
      source: 'WEBSITE',
      stage: 'INQUIRY',
      interestedProgramCodes: ['BS-CS'],
      countryCode: 'US',
    });
    testProspectId = testProspect.id;
    await service.captureConsent(institutionId, manager.id, {
      prospectId: testProspect.id,
      status: 'GRANTED',
      eventKey: 'm4-grant-' + randomUUID(),
      source: 'AUTOMATED_INTEGRATION_TEST',
      noticeVersion: 'm4-test-v1',
    });

    const segment = await service.createSegment(institutionId, manager.id, {
      name: 'Milestone 4 verification segment',
      description: 'Disposable integration-test segment.',
      programCodes: ['BS-CS'],
      stages: ['INQUIRY', 'ENGAGED'],
    });
    segmentId = segment.id;
    const segmentPreview = await service.previewSegment(institutionId, manager.id, segment.id);
    if (segmentPreview.totalMatches !== 4 || segmentPreview.consented !== 2 || segmentPreview.suppressed !== 2) {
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
    campaignId = campaign.id;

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
    if (delivery.mode !== 'SIMULATED' || delivery.deliveryEventsCreated !== 2 || delivery.externalMessagesSent !== 0) {
      throw new Error('Simulated delivery consent check or send isolation failed: ' + JSON.stringify(delivery));
    }

    const firstMetrics = await service.campaignMetrics(institutionId, manager.id, campaign.id);
    if (firstMetrics.audience.contacted !== 2 || firstMetrics.audience.suppressed !== 2) {
      throw new Error('Campaign audience status counts are incorrect.');
    }

    await service.recordSimulatedEngagement(
      institutionId, admin.id, campaign.id, testProspect.id,
      'OPENED', 'm4-open-' + campaign.id,
    );
    await service.recordSimulatedEngagement(
      institutionId, admin.id, campaign.id, testProspect.id,
      'UNSUBSCRIBED', 'm4-unsubscribe-' + campaign.id,
    );

    const latestMarketingConsent = await prisma.consentRecord.findFirst({
      where: { institutionId, prospectId: testProspect.id, channel: 'EMAIL', purpose: 'MARKETING' },
      orderBy: [{ capturedAt: 'desc' }, { createdAt: 'desc' }],
    });
    if (latestMarketingConsent?.status !== 'REVOKED') {
      throw new Error('Unsubscribe did not append a revoked marketing-consent record.');
    }

    const secondDelivery = await service.simulateCampaignDelivery(institutionId, admin.id, campaign.id);
    const deliveredEvents = await prisma.campaignEvent.count({
      where: { institutionId, campaignId: campaign.id, eventType: 'DELIVERED' },
    });
    if (secondDelivery.deliveryEventsCreated !== 0 || deliveredEvents !== 2) {
      throw new Error('Repeated delivery created duplicate delivery events.');
    }

    const metrics = await service.campaignMetrics(institutionId, manager.id, campaign.id);
    if (metrics.events.DELIVERED !== 2 || metrics.events.OPENED !== 1 || metrics.events.UNSUBSCRIBED !== 1) {
      throw new Error('Campaign metrics do not reflect the recorded event history.');
    }
    if (metrics.rates.openRate !== 50) throw new Error('Open rate calculation is incorrect.');

    console.info('EDMO Marketing Operations verification passed.', {
      segmentMatches: segmentPreview.totalMatches,
      consented: segmentPreview.consented,
      suppressed: segmentPreview.suppressed,
      requesterSelfApproval: 'blocked',
      independentApproval: 'passed',
      simulatedDeliveries: delivery.deliveryEventsCreated,
      externalMessagesSent: 0,
      unsubscribeRevokedConsent: true,
      duplicateDeliveryEvents: 0,
      events: metrics.events,
    });
  } finally {
    if (campaignId) await prisma.campaign.deleteMany({ where: { id: campaignId, institutionId } });
    if (segmentId) await prisma.audienceSegment.deleteMany({ where: { id: segmentId, institutionId } });
    if (testProspectId) await prisma.prospect.deleteMany({ where: { id: testProspectId, institutionId } });
  }
}

main()
  .catch((error: unknown) => {
    console.error('Marketing Operations verification failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
