import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { createPrismaAdapter, PrismaClient } from '../src/index.js';
dotenv.config({ path: resolve(process.cwd(), '../../.env') });
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required.');
const prisma = new PrismaClient({ adapter: createPrismaAdapter(connectionString) });

async function main(): Promise<void> {
  const tenant = await prisma.institution.findUnique({
    where: { slug: 'northstar-university' },
    include: { programs: true, prospects: true, campaigns: { include: { audienceMembers: true, messages: true } } },
  });
  if (!tenant) throw new Error('Northstar University seed is missing.');
  if (tenant.programs.length !== 3) throw new Error('Expected 3 programs.');
  if (tenant.prospects.length !== 3) throw new Error('Expected 3 prospects.');
  if (tenant.campaigns.length !== 1) throw new Error('Expected 1 campaign.');
  if (tenant.campaigns[0].audienceMembers.length !== 2) throw new Error('Expected 2 campaign audience members.');
  const counselor = await prisma.institutionMembership.findFirst({
    where: { institutionId: tenant.id, role: 'COUNSELOR', status: 'ACTIVE' },
  });
  if (!counselor) throw new Error('Expected an active Northstar counselor membership.');
  const knowledgeSource = await prisma.knowledgeSource.findFirst({
    where: { institutionId: tenant.id, title: 'Northstar University admissions and programme guide', status: 'ACTIVE' },
    include: { chunks: true },
  });
  if (!knowledgeSource || knowledgeSource.chunks.length < 1) throw new Error('Seeded university knowledge source is missing.');
  const firstChunk = knowledgeSource.chunks[0];
  if (!Array.isArray(firstChunk.embedding) || firstChunk.embedding.length < 1 ||
      !firstChunk.embeddingProvider || !firstChunk.embeddingModel) {
    throw new Error('Seeded knowledge vector or embedding provenance is missing.');
  }

  const applications = await prisma.application.findMany({
    where: { institutionId: tenant.id },
    include: { checklistItems: true, reviews: true, decisions: true },
  });
  const documentReviewSample = applications.find((application) => application.applicationNumber === 'NSU-2027-0001');
  const admittedSample = applications.find((application) => application.applicationNumber === 'NSU-2027-0002');
  if (!documentReviewSample || documentReviewSample.checklistItems.length !== 3 || documentReviewSample.reviews.length !== 1) {
    throw new Error('Seeded application checklist/reviewer workflow is incomplete.');
  }
  if (!admittedSample || admittedSample.decisions.length !== 1 || admittedSample.status !== 'ACCEPTED') {
    throw new Error('Seeded accepted application and human-attributed decision are missing.');
  }

  const applicationsCount = applications.length;
  const enrollment = await prisma.enrollment.findFirst({
    where: { institutionId: tenant.id, applicationId: admittedSample.id },
    include: { tasks: true },
  });
  if (
    !enrollment ||
    enrollment.status !== 'DEPOSIT_PENDING' ||
    !enrollment.offerAcceptedAt ||
    enrollment.tasks.length !== 4 ||
    !enrollment.tasks.some((task) => task.code === 'OFFER_ACCEPTANCE' && task.status === 'COMPLETED')
  ) throw new Error('Seeded offer acceptance, deposit and yield tasks are incomplete.');
  const tasks = await prisma.enrollmentTask.count({ where: { institutionId: tenant.id } });
  if (applicationsCount !== 2 || tasks !== 4) throw new Error('Application/enrollment record counts are incorrect.');

  // Defense-in-depth check: the database must reject a foreign institution's cycle.
  const otherInstitution = await prisma.institution.upsert({
    where: { slug: 'isolated-test-university' },
    update: { name: 'Isolated Test University' },
    create: { slug: 'isolated-test-university', name: 'Isolated Test University' },
  });
  const otherCycle = await prisma.admissionCycle.upsert({
    where: {
      institutionId_year_term: {
        institutionId: otherInstitution.id,
        year: 2030,
        term: 'SPRING',
      },
    },
    update: { name: 'Spring 2030' },
    create: {
      institutionId: otherInstitution.id,
      name: 'Spring 2030',
      year: 2030,
      term: 'SPRING',
    },
  });

  let crossTenantReferenceRejected = false;
  try {
    await prisma.programOffering.create({
      data: {
        institutionId: tenant.id,
        programId: tenant.programs[0].id,
        admissionCycleId: otherCycle.id,
        status: 'DRAFT',
      },
    });
  } catch {
    crossTenantReferenceRejected = true;
  }

  if (!crossTenantReferenceRejected) {
    throw new Error('Tenant isolation check failed: a program offering linked to another institution cycle.');
  }

  console.info('Northstar University seed and tenant-isolation verification passed.');
}

main()
  .catch((error: unknown) => { console.error(error); process.exitCode = 1; })
  .finally(async () => { await prisma.$disconnect(); });
