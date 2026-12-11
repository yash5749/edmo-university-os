import dotenv from 'dotenv';
import { createHash, randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createPrismaAdapter, PrismaClient } from '@edmo/database';
import { AdmissionsService } from './admissions.service.js';
import { PrivateDocumentStorageService } from './private-document-storage.service.js';
import { StudentEngagementService } from '../student-engagement/student-engagement.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

dotenv.config({ path: resolve(process.cwd(), '../../.env') });
process.env.AI_PROVIDER = 'mock';
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required to verify Admissions Operations.');

const prisma = new PrismaClient({ adapter: createPrismaAdapter(databaseUrl) });
const prismaService = prisma as unknown as PrismaService;
const storageRoot = resolve(process.cwd(), '.private-documents-test', randomUUID());
process.env.DOCUMENT_STORAGE_ROOT = storageRoot;
const storage = new PrivateDocumentStorageService();
const admissions = new AdmissionsService(prismaService, storage);
const studentEngagement = new StudentEngagementService(prismaService);

async function assertRejects(work: () => Promise<unknown>, description: string): Promise<void> {
  let rejected = false;
  try { await work(); } catch { rejected = true; }
  if (!rejected) throw new Error(description);
}

async function main(): Promise<void> {
  const context = await admissions.getDemoContext();
  const institutionId = context.institution.id;
  const admin = context.memberships.find((member) => member.role === 'INSTITUTION_ADMIN');
  const reviewer = context.memberships.find((member) => member.role === 'ADMISSIONS_REVIEWER');
  const officer = context.memberships.find((member) => member.role === 'ADMISSIONS_OFFICER');
  if (!admin || !reviewer || !officer) {
    throw new Error('Northstar seed must include an admin, admissions reviewer and admissions officer.');
  }

  const offerings = await admissions.listOpenOfferings(institutionId, reviewer.id);
  const offering = offerings.find((item) => item.program.code === 'BS-CS');
  if (!offering || offering._count.requirements < 3) {
    throw new Error('Open BS-CS offering with programme requirements is missing.');
  }

  let prospectId: string | undefined;
  let conversationId: string | undefined;
  let applicationId: string | undefined;
  let documentId: string | undefined;
  let inquiryId: string | undefined;

  try {
    const chat = await studentEngagement.startConversation('northstar-university');
    conversationId = chat.conversationId;
    const inquiry = await studentEngagement.createInquiry(chat.conversationId, chat.sessionToken, {
      fullName: 'Milestone Six Verification',
      email: 'm6-' + randomUUID() + '@example.test',
      phone: '+1-555-0106',
      programmeCode: 'BS-CS',
      question: 'I would like to apply to the Northstar Computer Science programme for Fall 2027. Please contact me about the application steps.',
    });
    inquiryId = inquiry.inquiryId;
    prospectId = inquiry.prospectId;

    const created = await admissions.createApplicationFromInquiry(institutionId, reviewer.id, {
      inquiryId: inquiry.inquiryId,
      programOfferingId: offering.id,
    });
    applicationId = created.id;
    if (created.status !== 'DRAFT' || created.checklistItems.length !== offering._count.requirements) {
      throw new Error('Application did not start as DRAFT with a complete requirement snapshot.');
    }

    await assertRejects(
      () => admissions.createApplicationFromInquiry(institutionId, reviewer.id, {
        inquiryId: inquiry.inquiryId,
        programOfferingId: offering.id,
      }),
      'A duplicate active application was created for the same prospect and offering.',
    );

    const initialSubmit = await admissions.submitApplication(institutionId, reviewer.id, created.id);
    if (initialSubmit.status !== 'AWAITING_DOCUMENTS' || initialSubmit.incompleteRequirements.length !== 3) {
      throw new Error('Application was not held for missing required evidence.');
    }

    const documentText = [
      'NORTHSTAR UNIVERSITY — FICTIONAL SAMPLE TRANSCRIPT',
      'Student: Milestone Six Verification',
      'Programme interest: Bachelor of Science in Computer Science',
      'Institution: Example Secondary School',
      'This synthetic text file is used only to verify the private document workflow.',
      'No grades, award, identity or authenticity claims are represented by this document.',
    ].join('\n');
    const bytes = Buffer.from(documentText, 'utf8');
    const uploaded = await admissions.uploadDocument(
      institutionId,
      reviewer.id,
      created.id,
      'HIGH_SCHOOL_TRANSCRIPT',
      {
        originalname: '../../student-transcript.txt',
        mimetype: 'text/plain',
        size: bytes.length,
        buffer: bytes,
      },
    );
    documentId = uploaded.id;
    if (uploaded.originalFileName.includes('/') || uploaded.checksumSha256?.length !== 64) {
      throw new Error('Document filename sanitization or SHA-256 checksum failed.');
    }

    await assertRejects(
      () => admissions.uploadDocument(institutionId, reviewer.id, created.id, 'HIGH_SCHOOL_TRANSCRIPT', {
        originalname: 'malicious.pdf',
        mimetype: 'application/pdf',
        size: 4,
        buffer: Buffer.from('not-a-pdf'),
      }),
      'Upload accepted a PDF with no PDF signature.',
    );

    const downloaded = await admissions.downloadDocument(institutionId, reviewer.id, uploaded.id);
    if (!downloaded.buffer.equals(bytes) || downloaded.fileName !== 'student-transcript.txt') {
      throw new Error('Private document download did not return the exact original bytes and sanitized name.');
    }

    const extraction = await admissions.extractDocument(institutionId, reviewer.id, uploaded.id);
    if (extraction.documentStatus !== 'NEEDS_REVIEW' || extraction.extraction.status !== 'PARTIAL') {
      throw new Error('Mock extraction was incorrectly presented as verification or passed as a confident extraction.');
    }

    const afterExtraction = await admissions.getApplication(institutionId, reviewer.id, created.id);
    const transcriptItem = afterExtraction.checklistItems.find((item) => item.requirementCode === 'TRANSCRIPT');
    const essayItem = afterExtraction.checklistItems.find((item) => item.requirementCode === 'ESSAY');
    const recommendationItem = afterExtraction.checklistItems.find((item) => item.requirementCode === 'RECOMMENDATION');
    if (!transcriptItem || !essayItem || !recommendationItem || transcriptItem.receivedDocumentId !== uploaded.id) {
      throw new Error('Uploaded transcript was not linked to the correct programme requirement.');
    }

    const readyWithoutVerification = await admissions.submitApplication(institutionId, reviewer.id, created.id);
    if (readyWithoutVerification.status !== 'AWAITING_DOCUMENTS') {
      throw new Error('Application became review-ready without human checklist verification.');
    }

    await admissions.reviewChecklistItem(institutionId, reviewer.id, created.id, transcriptItem.id, {
      status: 'VERIFIED',
      notes: 'Original synthetic text document inspected by the human reviewer.',
    });
    await admissions.reviewChecklistItem(institutionId, reviewer.id, created.id, essayItem.id, {
      status: 'WAIVED',
      notes: 'Waived for this synthetic prototype integration case.',
    });
    await admissions.reviewChecklistItem(institutionId, reviewer.id, created.id, recommendationItem.id, {
      status: 'WAIVED',
      notes: 'Waived for this synthetic prototype integration case.',
    });

    const verifiedDocument = await prisma.applicationDocument.findFirst({
      where: { institutionId, id: uploaded.id },
      select: { status: true },
    });
    if (verifiedDocument?.status !== 'VERIFIED') {
      throw new Error('Human checklist verification did not update document verification status.');
    }

    const ready = await admissions.submitApplication(institutionId, reviewer.id, created.id);
    if (ready.status !== 'READY_FOR_REVIEW' || ready.incompleteRequirements.length !== 0) {
      throw new Error('Application did not become ready after every required item was human-verified or waived.');
    }

    const prematureDecision = await assertRejects(
      () => admissions.recordDecision(
        institutionId, reviewer.id, created.id, 'ACCEPTED',
        'A decision must not be recorded before a completed human review exists.',
      ),
      'An admission decision was allowed before the review workflow was completed.',
    );

    const queued = await admissions.queueForReview(institutionId, admin.id, created.id, reviewer.id);
    if (queued.review.status !== 'IN_PROGRESS' || !queued.summary.summary.includes('NSU-')) {
      throw new Error('Human review was not created with a persisted reviewer summary.');
    }

    await assertRejects(
      () => admissions.completeReview(
        institutionId,
        officer.id,
        queued.review.id,
        'This unassigned officer must not complete another reviewer’s case.',
      ),
      'An unassigned admissions officer was able to complete a reviewer case.',
    );

    const completed = await admissions.completeReview(
      institutionId,
      reviewer.id,
      queued.review.id,
      'I inspected the synthetic evidence and checklist. This is a test-only human reviewer note.',
    );
    if (completed.applicationStatus !== 'DECISION_PENDING') {
      throw new Error('Completed review did not move application to decision pending.');
    }

    const decision = await admissions.recordDecision(
      institutionId,
      reviewer.id,
      created.id,
      'ACCEPTED',
      'Synthetic acceptance recorded only to exercise the human decision lifecycle. Not a real admissions outcome.',
    );
    if (decision.decision !== 'ACCEPTED' || !decision.decisionReference) {
      throw new Error('Human decision record or audit reference is missing.');
    }

    await assertRejects(
      () => admissions.recordDecision(
        institutionId,
        reviewer.id,
        created.id,
        'REJECTED',
        'A second terminal decision must not overwrite the completed application.',
      ),
      'A second conflicting admission decision was allowed.',
    );

    const final = await admissions.getApplication(institutionId, reviewer.id, created.id);
    if (final.status !== 'ACCEPTED' || final.decisions.length !== 1 || final.reviews[0].status !== 'COMPLETED') {
      throw new Error('Final application state does not reconcile with its review and decision records.');
    }

    const updatedProspect = await prisma.prospect.findFirst({
      where: { institutionId, id: prospectId },
      select: { stage: true },
    });
    if (updatedProspect?.stage !== 'ADMITTED') {
      throw new Error('Accepted application did not move the prospect to ADMITTED.');
    }

    const otherInstitution = await prisma.institution.upsert({
      where: { slug: 'm6-isolated-test-university' },
      update: { name: 'M6 Isolated Test University' },
      create: { slug: 'm6-isolated-test-university', name: 'M6 Isolated Test University' },
    });
    await assertRejects(
      () => admissions.getApplication(otherInstitution.id, reviewer.id, created.id),
      'Cross-tenant application retrieval was not rejected.',
    );

    console.info('EDMO Admissions Operations verification passed.', {
      applicationCreatedFromInquiry: true,
      checklistSnapshotCount: created.checklistItems.length,
      duplicateApplicationPrevented: true,
      incompleteSubmissionHeld: true,
      privateUploadAndChecksum: true,
      invalidPdfSignatureRejected: true,
      privateDownloadRoundTrip: true,
      advisoryExtraction: extraction.extraction.status,
      humanChecklistVerification: true,
      reviewerSummaryGenerated: true,
      unassignedReviewerActionRejected: true,
      prematureDecisionRejected: true,
      reviewCompleted: completed.status,
      humanDecisionRecorded: decision.decision,
      prospectStage: updatedProspect.stage,
      crossTenantReadRejected: true,
    });
  } finally {
    if (applicationId) {
      const testEnrollment = await prisma.enrollment.findFirst({
        where: { institutionId, applicationId },
        select: { id: true },
      });
      if (testEnrollment) {
        const testTasks = await prisma.enrollmentTask.findMany({
          where: { institutionId, enrollmentId: testEnrollment.id },
          select: { id: true },
        });
        const testTaskIds = testTasks.map((task) => task.id);
        if (testTaskIds.length) {
          await prisma.enrollmentReminder.deleteMany({
            where: { institutionId, enrollmentTaskId: { in: testTaskIds } },
          });
          await prisma.enrollmentTask.deleteMany({
            where: { institutionId, id: { in: testTaskIds } },
          });
        }
        await prisma.enrollment.deleteMany({ where: { institutionId, id: testEnrollment.id } });
      }
      await prisma.applicationDecision.deleteMany({ where: { institutionId, applicationId } });
      await prisma.applicationReview.deleteMany({ where: { institutionId, applicationId } });
      await prisma.applicationChecklistItem.deleteMany({ where: { institutionId, applicationId } });
      if (documentId) {
        await prisma.documentExtraction.deleteMany({ where: { institutionId, applicationDocumentId: documentId } });
        await prisma.applicationDocument.deleteMany({ where: { institutionId, id: documentId } });
      }
      await prisma.application.deleteMany({ where: { institutionId, id: applicationId } });
    }
    if (inquiryId) {
      await prisma.counselorEscalation.deleteMany({ where: { institutionId, inquiryId } });
      await prisma.studentInquiry.deleteMany({ where: { institutionId, id: inquiryId } });
    }
    if (conversationId) await prisma.studentConversation.deleteMany({ where: { institutionId, id: conversationId } });
    if (prospectId) await prisma.prospect.deleteMany({ where: { institutionId, id: prospectId } });
    await rm(storageRoot, { recursive: true, force: true });
  }
}

main()
  .catch((error: unknown) => {
    console.error('Admissions Operations verification failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
