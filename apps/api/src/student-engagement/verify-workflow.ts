import dotenv from 'dotenv';
import { createHash, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { createPrismaAdapter, PrismaClient } from '@edmo/database';
import { StudentEngagementService } from './student-engagement.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

dotenv.config({ path: resolve(process.cwd(), '../../.env') });
process.env.AI_PROVIDER = 'mock';
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required to verify Student Engagement.');
const prisma = new PrismaClient({ adapter: createPrismaAdapter(url) });
const service = new StudentEngagementService(prisma as unknown as PrismaService);

async function assertRejects(work: () => Promise<unknown>, message: string): Promise<void> {
  let rejected = false;
  try { await work(); } catch { rejected = true; }
  if (!rejected) throw new Error(message);
}

async function main(): Promise<void> {
  const context = await service.getStaffDemoContext();
  const institutionId = context.institution.id;
  const counselor = context.memberships.find((member) => member.role === 'COUNSELOR');
  if (!counselor) throw new Error('Northstar seed must include an active counselor membership.');

  const sources = await service.listKnowledgeSources(institutionId, counselor.id);
  const seeded = sources.find((source) => source.status === 'ACTIVE' && source.title.includes('admissions and programme guide'));
  if (!seeded) throw new Error('Seeded Northstar admissions guide is missing.');
  const seedChunk = await prisma.knowledgeChunk.findFirst({ where: { institutionId, knowledgeSourceId: seeded.id } });
  if (!seedChunk || !Array.isArray(seedChunk.embedding) || !seedChunk.embeddingProvider || !seedChunk.embeddingModel) {
    throw new Error('Seeded knowledge vector provenance is missing.');
  }

  const other = await prisma.institution.upsert({
    where: { slug: 'isolated-test-university' },
    update: { name: 'Isolated Test University' },
    create: { slug: 'isolated-test-university', name: 'Isolated Test University' },
  });
  await assertRejects(
    () => service.listKnowledgeSources(other.id, counselor.id),
    'Cross-tenant membership was able to read knowledge sources.',
  );

  const content =
    'For the fictional Northstar Computer Science programme, a portfolio submission is optional. ' +
    'Applicants should check the active programme offering for final requirements and contact admissions if uncertain.';
  const sourceInput = {
    title: 'Milestone 5 verification policy',
    sourceType: 'FAQ' as const,
    sourceUrl: 'https://www.northstar.example/demo/verification',
    content,
  };
  let sourceId: string | undefined;
  let prospectId: string | undefined;
  const conversationIds: string[] = [];

  try {
    const ingested = await service.ingestKnowledge(institutionId, counselor.id, sourceInput);
    sourceId = ingested.source.id;
    if (ingested.duplicate || ingested.chunksCreated < 1) throw new Error('Knowledge source did not create chunks.');
    const repeatedIngest = await service.ingestKnowledge(institutionId, counselor.id, sourceInput);
    if (!repeatedIngest.duplicate || repeatedIngest.source.id !== sourceId) throw new Error('Identical source ingestion was not deduplicated.');

    await assertRejects(
      () => service.ingestKnowledge(institutionId, counselor.id, { ...sourceInput, sourceUrl: 'http://example.test/source' }),
      'Non-HTTPS knowledge source URL was accepted.',
    );

    const first = await service.startConversation('northstar-university');
    conversationIds.push(first.conversationId);
    const stored = await prisma.studentConversation.findUnique({
      where: { id: first.conversationId },
      select: { sessionTokenHash: true },
    });
    const tokenHash = createHash('sha256').update(first.sessionToken).digest('hex');
    if (!stored || stored.sessionTokenHash !== tokenHash || stored.sessionTokenHash === first.sessionToken) {
      throw new Error('Raw student session token was stored or hash verification failed.');
    }
    await assertRejects(
      () => service.sendMessage(first.conversationId, 'invalid'.padEnd(40, 'x'), 'Hello university'),
      'A mismatched student session token was accepted.',
    );

    const deadline = await service.sendMessage(
      first.conversationId, first.sessionToken, 'What is the application deadline for Fall 2027?',
    );
    if (!deadline.grounded || !deadline.answer.includes('January 15, 2027') ||
      !deadline.citations.some((citation) => citation.sourceId === seeded.id)) {
      throw new Error('Fall 2027 answer was not grounded in the seeded source: ' + JSON.stringify(deadline));
    }

    const policy = await service.sendMessage(
      first.conversationId, first.sessionToken, 'Is a portfolio submission optional for Computer Science?',
    );
    if (!policy.grounded || !policy.citations.some((citation) => citation.sourceId === sourceId)) {
      throw new Error('Newly ingested knowledge was not retrieved with a source citation.');
    }

    const unsupported = await service.sendMessage(
      first.conversationId, first.sessionToken, 'Which zodiac element represents Neptune moon Triton?',
    );
    if (unsupported.grounded || unsupported.citations.length !== 0) {
      throw new Error('Unsupported question received a fabricated or irrelevant citation.');
    }

    const inquiryInput = {
      fullName: 'Milestone Five Verification',
      email: 'm5-' + randomUUID() + '@example.test',
      programmeCode: 'BS-CS',
      question: 'Please contact me about the Computer Science application checklist.',
    };
    const firstInquiry = await service.createInquiry(first.conversationId, first.sessionToken, inquiryInput);
    if (firstInquiry.deduplicated) throw new Error('First inquiry was incorrectly deduplicated.');
    prospectId = firstInquiry.prospectId;

    const secondAttempt = await service.createInquiry(first.conversationId, first.sessionToken, inquiryInput);
    if (!secondAttempt.deduplicated || secondAttempt.inquiryId !== firstInquiry.inquiryId) {
      throw new Error('Repeated inquiry in one conversation was not deduplicated.');
    }

    const second = await service.startConversation('northstar-university');
    conversationIds.push(second.conversationId);
    const returningStudent = await service.createInquiry(second.conversationId, second.sessionToken, inquiryInput);
    if (returningStudent.deduplicated || returningStudent.prospectId !== prospectId || returningStudent.inquiryId === firstInquiry.inquiryId) {
      throw new Error('Returning student did not reuse the CRM prospect and create a separate case.');
    }

    const queue = await service.listCounselorQueue(institutionId, counselor.id);
    const ownCases = queue.filter((item) => [firstInquiry.inquiryId, returningStudent.inquiryId].includes(item.inquiry.id));
    if (ownCases.length !== 2) throw new Error('Expected two counsellor escalations for two separate conversations.');

    const claimed = await service.claimEscalation(institutionId, counselor.id, firstInquiry.escalationId);
    if (claimed.status !== 'CLAIMED') throw new Error('Counsellor could not claim an escalation.');
    await assertRejects(
      () => service.claimEscalation(institutionId, counselor.id, firstInquiry.escalationId),
      'Already claimed escalation could be claimed again.',
    );
    const resolved = await service.resolveEscalation(institutionId, counselor.id, firstInquiry.escalationId);
    if (resolved.status !== 'RESOLVED') throw new Error('Counsellor could not resolve claimed escalation.');

    console.info('EDMO Student Engagement verification passed.', {
      seededKnowledge: true,
      contentHashDeduplication: true,
      nonHttpsSourceRejected: true,
      tokenStoredAsHash: true,
      invalidSessionTokenRejected: true,
      validGroundedDeadlineCitation: deadline.citations.length,
      ingestedSourceCitation: policy.citations.length,
      unsupportedQuestionGrounded: unsupported.grounded,
      sameConversationInquiryDeduplicated: secondAttempt.deduplicated,
      returningStudentReusedProspect: returningStudent.prospectId === prospectId,
      separateInquiryCases: ownCases.length,
      counselorClaimAndResolve: true,
      crossTenantReadRejected: true,
    });
  } finally {
    if (conversationIds.length) {
      await prisma.studentConversation.deleteMany({ where: { institutionId, id: { in: conversationIds } } });
    }
    if (prospectId) await prisma.prospect.deleteMany({ where: { institutionId, id: prospectId } });
    if (sourceId) await prisma.knowledgeSource.deleteMany({ where: { institutionId, id: sourceId } });
  }
}

main()
  .catch((error: unknown) => { console.error('Student Engagement verification failed:', error); process.exitCode = 1; })
  .finally(async () => { await prisma.$disconnect(); });
