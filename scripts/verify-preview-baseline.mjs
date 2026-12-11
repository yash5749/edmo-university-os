import { createPrismaAdapter, PrismaClient } from '../packages/database/dist/src/index.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required to verify the Northstar preview baseline.');

const prisma = new PrismaClient({ adapter: createPrismaAdapter(databaseUrl) });

async function main() {
  const institution = await prisma.institution.findUnique({
    where: { slug: 'northstar-university' },
    select: { id: true },
  });
  if (!institution) throw new Error('Northstar preview baseline is missing; seed is required.');

  const institutionId = institution.id;
  const [programs, cycle, segment, firstApplication, secondApplication, memberships] = await Promise.all([
    prisma.academicProgram.findMany({
      where: { institutionId, code: { in: ['BS-CS', 'BS-DS', 'BBA'] } },
      select: { code: true },
    }),
    prisma.admissionCycle.findFirst({
      where: { institutionId, year: 2027, term: 'FALL' },
      select: { id: true },
    }),
    prisma.audienceSegment.findFirst({
      where: { institutionId, code: 'CS_FALL_2027_INTERESTED' },
      select: { id: true },
    }),
    prisma.application.findFirst({
      where: { institutionId, applicationNumber: 'NSU-2027-0001' },
      select: { id: true },
    }),
    prisma.application.findFirst({
      where: { institutionId, applicationNumber: 'NSU-2027-0002' },
      select: { id: true },
    }),
    prisma.institutionMembership.findMany({
      where: { institutionId, status: 'ACTIVE' },
      select: { role: true, user: { select: { emailNormalized: true, passwordHash: true } } },
    }),
  ]);

  const requiredPrograms = new Set(programs.map((program) => program.code));
  const requiredAccounts = [
    ['admin@northstar.example', 'INSTITUTION_ADMIN'],
    ['marketing@northstar.example', 'MARKETING_MANAGER'],
    ['admissions-officer@northstar.example', 'ADMISSIONS_OFFICER'],
    ['admissions@northstar.example', 'ADMISSIONS_REVIEWER'],
    ['counselor@northstar.example', 'COUNSELOR'],
    ['enrollment@northstar.example', 'ENROLLMENT_MANAGER'],
  ];
  const accountSet = new Set(
    memberships
      .filter((membership) => membership.user.passwordHash)
      .map((membership) => membership.user.emailNormalized + ':' + membership.role),
  );
  const missingAccounts = requiredAccounts.filter(([email, role]) => !accountSet.has(email + ':' + role));
  const missingPrograms = ['BS-CS', 'BS-DS', 'BBA'].filter((code) => !requiredPrograms.has(code));

  if (!cycle || !segment || !firstApplication || !secondApplication || missingPrograms.length || missingAccounts.length) {
    throw new Error(
      'Northstar preview baseline is incomplete. Missing programs=' + missingPrograms.join(',') +
      '; cycle=' + Boolean(cycle) + '; segment=' + Boolean(segment) +
      '; application1=' + Boolean(firstApplication) + '; application2=' + Boolean(secondApplication) +
      '; staffAccounts=' + missingAccounts.map(([email]) => email).join(','),
    );
  }

  console.info('Northstar preview baseline exists; preserving current synthetic workflow data.');
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
