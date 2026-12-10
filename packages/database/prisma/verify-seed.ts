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
  const applications = await prisma.application.count({ where: { institutionId: tenant.id } });
  const tasks = await prisma.enrollmentTask.count({ where: { institutionId: tenant.id } });
  if (applications !== 2 || tasks !== 3) throw new Error('Application/enrollment record counts are incorrect.');
  console.info('Northstar University seed verification passed.');
}

main()
  .catch((error: unknown) => { console.error(error); process.exitCode = 1; })
  .finally(async () => { await prisma.$disconnect(); });
