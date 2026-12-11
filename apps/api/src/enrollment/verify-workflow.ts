import dotenv from 'dotenv';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { createPrismaAdapter, PrismaClient } from '@edmo/database';
import { AdmissionsService } from '../admissions/admissions.service.js';
import { PrivateDocumentStorageService } from '../admissions/private-document-storage.service.js';
import { EnrollmentService } from './enrollment.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

dotenv.config({ path: resolve(process.cwd(), '../../.env') });
process.env.AI_PROVIDER = 'mock';
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required to verify Enrollment Operations.');
const prisma = new PrismaClient({ adapter: createPrismaAdapter(databaseUrl) });
const prismaService = prisma as unknown as PrismaService;
const admissions = new AdmissionsService(prismaService, new PrivateDocumentStorageService());
const enrollment = new EnrollmentService(prismaService);

async function assertRejects(work: () => Promise<unknown>, description: string): Promise<void> {
  let rejected = false;
  try { await work(); } catch { rejected = true; }
  if (!rejected) throw new Error(description);
}

async function main(): Promise<void> {
  const context = await enrollment.getDemoContext();
  const institutionId = context.institution.id;
  const admin = context.memberships.find((member) => member.role === 'INSTITUTION_ADMIN');
  const manager = context.memberships.find((member) => member.role === 'ENROLLMENT_MANAGER');
  const officer = context.memberships.find((member) => member.role === 'ADMISSIONS_OFFICER');
  const reviewer = context.memberships.find((member) => member.role === 'ADMISSIONS_REVIEWER');
  if (!admin || !manager || !officer || !reviewer) {
    throw new Error('Northstar seed must include admin, enrollment manager, admissions officer and reviewer memberships.');
  }

  const offering = await prisma.programOffering.findFirst({
    where: { institutionId, status: 'OPEN', program: { code: 'BS-CS' } },
    include: { cycle: true, program: true },
  });
  const campaign = await prisma.campaign.findFirst({ where: { institutionId } });
  if (!offering || !campaign) throw new Error('Seeded open BS-CS offering and campaign are required.');

  const suffix = randomUUID();
  const email = 'm7-' + suffix + '@example.test';
  let prospectId: string | undefined;
  let applicationId: string | undefined;
  let enrollmentId: string | undefined;
  let campaignEventId: string | undefined;
  let taskIds: string[] = [];

  try {
    const prospect = await prisma.prospect.create({
      data: {
        institutionId,
        firstName: 'Milestone',
        lastName: 'Seven Verification',
        email,
        emailNormalized: email.toLowerCase(),
        source: 'WEBSITE',
        stage: 'APPLICANT',
        interestedProgramCodes: ['BS-CS'],
        ownerMembershipId: admin.id,
      },
    });
    prospectId = prospect.id;

    const application = await prisma.application.create({
      data: {
        institutionId,
        applicationNumber: 'M7-' + suffix.slice(0, 12).toUpperCase(),
        prospectId: prospect.id,
        programOfferingId: offering.id,
        status: 'DECISION_PENDING',
        submittedAt: new Date(),
      },
    });
    applicationId = application.id;
    await prisma.applicationReview.create({
      data: {
        institutionId,
        applicationId: application.id,
        roundNumber: 1,
        status: 'COMPLETED',
        assignedToMembershipId: reviewer.id,
        reviewerSummary: 'Synthetic reviewer summary for the enrollment integration test.',
        reviewerNotes: 'Synthetic review completed before the test decision.',
        assignedAt: new Date(),
        completedAt: new Date(),
      },
    });

    const decision = await admissions.recordDecision(
      institutionId,
      admin.id,
      application.id,
      'ACCEPTED',
      'Synthetic acceptance created only to verify the enrollment workflow; this is not a real student decision.',
    );
    const created = await prisma.enrollment.findUnique({
      where: { institutionId_applicationId: { institutionId, applicationId: application.id } },
      include: { tasks: true },
    });
    if (!created || created.status !== 'OFFERED' || created.tasks.length !== 3) {
      throw new Error('Accepted human decision did not create an OFFERED enrollment with three yield tasks.');
    }
    enrollmentId = created.id;
    taskIds = created.tasks.map((task) => task.id);
    if (decision.decision !== 'ACCEPTED') throw new Error('Accepted decision was not persisted.');

    await assertRejects(
      () => enrollment.recordOfferAcceptance(institutionId, officer.id, created.id, 'OFFICER-UNAUTHORIZED-ACCEPTANCE'),
      'Admissions officer was able to modify enrollment without enrollment-manager authorization.',
    );

    const accepted = await enrollment.recordOfferAcceptance(institutionId, manager.id, created.id, 'CALL-LOG-' + suffix.slice(0, 8));
    if (accepted.status !== 'OFFER_ACCEPTED' || !accepted.offerAcceptedAt) {
      throw new Error('Offer acceptance was not recorded with a timestamp.');
    }
    const acceptanceTask = accepted.tasks.find((task) => task.code === 'OFFER_ACCEPTANCE');
    if (acceptanceTask?.status !== 'COMPLETED' || acceptanceTask.completedByMembershipId !== manager.id) {
      throw new Error('Offer acceptance task lacks a completed state and staff attribution.');
    }

    const dueAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const depositPending = await enrollment.configureDeposit(institutionId, manager.id, created.id, '250.00', 'USD', dueAt);
    if (depositPending.status !== 'DEPOSIT_PENDING' || depositPending.depositAmount !== '250') {
      throw new Error('Deposit tracking was not configured as pending.');
    }

    await assertRejects(
      () => enrollment.recordDeposit(institutionId, manager.id, created.id, '249.99', 'BANK-REF-WRONG'),
      'A deposit amount that differs from the configured amount was accepted.',
    );
    const depositPaid = await enrollment.recordDeposit(institutionId, manager.id, created.id, '250.00', 'BANK-REF-' + suffix.slice(0, 8));
    if (depositPaid.status !== 'DEPOSIT_PAID' || !depositPaid.depositPaidAt || depositPaid.depositRecordedByMembershipId !== manager.id) {
      throw new Error('Deposit confirmation lacks paid state, timestamp or staff attribution.');
    }

    const finalTranscript = depositPaid.tasks.find((task) => task.code === 'FINAL_TRANSCRIPT');
    const orientation = depositPaid.tasks.find((task) => task.code === 'ORIENTATION');
    if (!finalTranscript || !orientation) throw new Error('Final transcript and orientation tasks are missing.');
    await prisma.enrollmentTask.update({
      where: { id: finalTranscript.id },
      data: { dueAt: new Date(Date.now() + 3 * 86_400_000) },
    });
    await prisma.enrollmentTask.update({
      where: { id: orientation.id },
      data: { dueAt: new Date(Date.now() - 2 * 86_400_000) },
    });

    const reminderRefresh = await enrollment.refreshReminders(institutionId, manager.id);
    if (reminderRefresh.created !== 2 || reminderRefresh.mode !== 'IN_APP_ONLY') {
      throw new Error('Reminder refresh did not create an upcoming and an overdue in-app reminder.');
    }
    const reminderRows = await enrollment.listReminders(institutionId, manager.id);
    const dueSoon = reminderRows.find((item) => item.task.id === finalTranscript.id);
    const overdue = reminderRows.find((item) => item.task.id === orientation.id);
    if (dueSoon?.reminderType !== 'DUE_SOON' || overdue?.reminderType !== 'OVERDUE') {
      throw new Error('Reminder severity classification is incorrect.');
    }

    await enrollment.updateReminder(institutionId, manager.id, dueSoon.id, 'ACKNOWLEDGED');
    const secondRefresh = await enrollment.refreshReminders(institutionId, manager.id);
    if (secondRefresh.created !== 0) throw new Error('Repeated reminder refresh created duplicate reminder rows.');
    const acknowledged = await prisma.enrollmentReminder.findUnique({ where: { id: dueSoon.id }, select: { status: true } });
    if (acknowledged?.status !== 'ACKNOWLEDGED') throw new Error('Acknowledged reminder was re-opened by a subsequent refresh.');

    await assertRejects(
      () => enrollment.confirmEnrollment(institutionId, manager.id, created.id),
      'Enrollment was confirmed while mandatory yield tasks remained incomplete.',
    );
    await assertRejects(
      () => enrollment.updateTask(institutionId, manager.id, orientation.id, 'WAIVED'),
      'A required task was waived without a reason.',
    );

    await enrollment.updateTask(institutionId, manager.id, finalTranscript.id, 'COMPLETED', 'Synthetic final transcript inspected.');
    await enrollment.updateTask(institutionId, manager.id, orientation.id, 'COMPLETED', 'Synthetic orientation completion recorded.');
    const enrolled = await enrollment.confirmEnrollment(institutionId, manager.id, created.id);
    if (enrolled.status !== 'ENROLLED' || !enrolled.enrolledAt || enrolled.enrolledByMembershipId !== manager.id) {
      throw new Error('Final enrollment was not confirmed with staff attribution.');
    }

    const updatedProspect = await prisma.prospect.findFirst({ where: { institutionId, id: prospect.id }, select: { stage: true } });
    const updatedApplication = await prisma.application.findFirst({ where: { institutionId, id: application.id }, select: { status: true } });
    if (updatedProspect?.stage !== 'ENROLLED' || updatedApplication?.status !== 'ENROLLED') {
      throw new Error('Prospect and application states did not move to ENROLLED together.');
    }

    const event = await prisma.campaignEvent.create({
      data: {
        institutionId,
        campaignId: campaign.id,
        prospectId: prospect.id,
        eventKey: 'm7-conversion:' + suffix,
        eventType: 'CONVERTED',
        channel: 'EMAIL',
        metadata: { source: 'milestone-7-integration-test' },
      },
    });
    campaignEventId = event.id;
    const metrics = await enrollment.analytics(institutionId, manager.id);
    const campaignMetric = metrics.campaignConversions.find((item) => item.campaignId === campaign.id);
    if (!campaignMetric || campaignMetric.convertedProspects < 1 || metrics.funnel.enrolled < 1) {
      throw new Error('Analytics did not include the persisted campaign conversion and enrolled record.');
    }

    const otherInstitution = await prisma.institution.upsert({
      where: { slug: 'm7-isolated-test-university' },
      update: { name: 'M7 Isolated Test University' },
      create: { slug: 'm7-isolated-test-university', name: 'M7 Isolated Test University' },
    });
    await assertRejects(
      () => enrollment.getEnrollment(otherInstitution.id, manager.id, created.id),
      'Cross-tenant enrollment access was not rejected.',
    );

    console.info('EDMO Enrollment Operations verification passed.', {
      acceptedDecisionCreatedOffer: true,
      offerAcceptanceRecorded: true,
      unauthorizedStaffMutationRejected: true,
      depositConfigurationAndAmountMatch: true,
      paymentReferenceStoredWithoutPaymentProcessing: true,
      dueSoonReminderCreated: true,
      overdueReminderCreated: true,
      reminderRefreshIdempotent: true,
      acknowledgedReminderStayedAcknowledged: true,
      incompleteTasksBlockedEnrollment: true,
      requiredTaskWaiverRequiresReason: true,
      enrollmentHumanConfirmed: true,
      applicationAndProspectStagesUpdated: true,
      campaignConversionDerivedFromEvent: true,
      tenantIsolationEnforced: true,
    });
  } finally {
    if (taskIds.length) {
      await prisma.enrollmentReminder.deleteMany({ where: { institutionId, enrollmentTaskId: { in: taskIds } } });
      await prisma.enrollmentTask.deleteMany({ where: { institutionId, id: { in: taskIds } } });
    }
    if (enrollmentId) await prisma.enrollment.deleteMany({ where: { institutionId, id: enrollmentId } });
    if (campaignEventId) await prisma.campaignEvent.deleteMany({ where: { institutionId, id: campaignEventId } });
    if (applicationId) {
      await prisma.applicationDecision.deleteMany({ where: { institutionId, applicationId } });
      await prisma.applicationReview.deleteMany({ where: { institutionId, applicationId } });
      await prisma.application.deleteMany({ where: { institutionId, id: applicationId } });
    }
    if (prospectId) {
      await prisma.interaction.deleteMany({ where: { institutionId, prospectId } });
      await prisma.prospect.deleteMany({ where: { institutionId, id: prospectId } });
    }
  }
}

main()
  .catch((error: unknown) => {
    console.error('Enrollment Operations verification failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
