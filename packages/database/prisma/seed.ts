import { createHash, randomBytes, scryptSync } from 'node:crypto';

function deterministicEmbedding(input: string, dimensions = 256): number[] {
  const vector = Array.from({ length: dimensions }, () => 0);
  const tokens = input.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [];
  for (const token of tokens) {
    const digest = createHash('sha256').update(token).digest();
    const index = digest.readUInt32BE(0) % dimensions;
    vector[index] += (digest[4] & 1) === 0 ? 1 : -1;
  }
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return norm ? vector.map((value) => value / norm) : vector;
}
import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { createPrismaAdapter, PrismaClient } from '../src/index.js';

dotenv.config({ path: resolve(process.cwd(), '../../.env') });
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required to seed Northstar University.');
const prisma = new PrismaClient({ adapter: createPrismaAdapter(connectionString) });

async function main(): Promise<void> {
  const demoPassword = process.env.NODE_ENV === 'production'
    ? null
    : (process.env.DEMO_STAFF_PASSWORD ?? 'NorthstarDemo!2027');
  const demoPasswordHash = demoPassword
    ? (() => {
        if (demoPassword.length < 12) throw new Error('DEMO_STAFF_PASSWORD must contain at least 12 characters.');
        const salt = randomBytes(16).toString('hex');
        return 'scrypt$' + salt + '$' + scryptSync(demoPassword, salt, 64).toString('hex');
      })()
    : null;
  const institution = await prisma.institution.upsert({
    where: { slug: 'northstar-university' },
    update: { name: 'Northstar University', status: 'ACTIVE' },
    create: { slug: 'northstar-university', name: 'Northstar University', countryCode: 'US', timezone: 'America/Chicago', baseCurrency: 'USD' },
  });

  const people = [
    { email: 'admin@northstar.example', displayName: 'Northstar Admin', role: 'INSTITUTION_ADMIN' as const },
    { email: 'marketing@northstar.example', displayName: 'Marketing Manager', role: 'MARKETING_MANAGER' as const },
    { email: 'admissions@northstar.example', displayName: 'Admissions Reviewer', role: 'ADMISSIONS_REVIEWER' as const },
    { email: 'counselor@northstar.example', displayName: 'Northstar Admissions Counselor', role: 'COUNSELOR' as const },
    { email: 'admissions-officer@northstar.example', displayName: 'Northstar Admissions Officer', role: 'ADMISSIONS_OFFICER' as const },
    { email: 'enrollment@northstar.example', displayName: 'Northstar Enrollment Manager', role: 'ENROLLMENT_MANAGER' as const },
  ];
  const memberships = [];
  for (const person of people) {
    const emailNormalized = person.email.toLowerCase();
    const user = await prisma.user.upsert({
      where: { emailNormalized },
      update: { displayName: person.displayName, passwordHash: demoPasswordHash },
      create: { email: person.email, emailNormalized, displayName: person.displayName, passwordHash: demoPasswordHash },
    });
    memberships.push(await prisma.institutionMembership.upsert({
      where: { institutionId_userId: { institutionId: institution.id, userId: user.id } },
      update: { role: person.role, status: 'ACTIVE' },
      create: { institutionId: institution.id, userId: user.id, role: person.role, status: 'ACTIVE', joinedAt: new Date('2026-12-10T00:00:00Z') },
    }));
  }

  const programSpecs = [
    { code: 'BS-CS', name: 'Bachelor of Science in Computer Science', degreeLevel: 'BACHELOR' as const, department: 'School of Computing' },
    { code: 'BS-DS', name: 'Bachelor of Science in Data Science', degreeLevel: 'BACHELOR' as const, department: 'School of Computing' },
    { code: 'BBA', name: 'Bachelor of Business Administration', degreeLevel: 'BACHELOR' as const, department: 'School of Business' },
  ];
  const programs = [];
  for (const spec of programSpecs) {
    programs.push(await prisma.academicProgram.upsert({
      where: { institutionId_code: { institutionId: institution.id, code: spec.code } },
      update: { ...spec, status: 'ACTIVE' },
      create: { institutionId: institution.id, ...spec, status: 'ACTIVE', description: 'Fictional prototype program; requirements are illustrative.' },
    }));
  }

  const cycle = await prisma.admissionCycle.upsert({
    where: { institutionId_year_term: { institutionId: institution.id, year: 2027, term: 'FALL' } },
    update: { name: 'Fall 2027', status: 'OPEN' },
    create: { institutionId: institution.id, name: 'Fall 2027', year: 2027, term: 'FALL', status: 'OPEN', applicationOpensAt: new Date('2026-09-01T00:00:00Z'), applicationClosesAt: new Date('2027-01-15T23:59:59Z'), classesBeginAt: new Date('2027-08-23T00:00:00Z') },
  });

  const offerings = [];
  for (const program of programs) {
    offerings.push(await prisma.programOffering.upsert({
      where: { institutionId_programId_admissionCycleId: { institutionId: institution.id, programId: program.id, admissionCycleId: cycle.id } },
      update: { status: 'OPEN', applicationFee: '50.00', currency: 'USD' },
      create: { institutionId: institution.id, programId: program.id, admissionCycleId: cycle.id, status: 'OPEN', applicationFee: '50.00', currency: 'USD', applicationDeadlineAt: new Date('2027-01-15T23:59:59Z') },
    }));
  }

  for (const requirement of [
    { code: 'TRANSCRIPT', name: 'High school transcript', requirementType: 'HIGH_SCHOOL_TRANSCRIPT' as const, displayOrder: 1 },
    { code: 'ESSAY', name: 'Personal statement', requirementType: 'PERSONAL_STATEMENT' as const, displayOrder: 2 },
    { code: 'RECOMMENDATION', name: 'Recommendation letter', requirementType: 'RECOMMENDATION' as const, displayOrder: 3 },
  ]) {
    await prisma.programRequirement.upsert({
      where: { institutionId_programOfferingId_code: { institutionId: institution.id, programOfferingId: offerings[0].id, code: requirement.code } },
      update: { name: requirement.name, requirementType: requirement.requirementType, isRequired: true, displayOrder: requirement.displayOrder },
      create: { institutionId: institution.id, programOfferingId: offerings[0].id, ...requirement, isRequired: true, description: 'Illustrative sample; consult official university policy.' },
    });
  }

  const prospectSpecs = [
    { email: 'alex.johnson@example.test', firstName: 'Alex', lastName: 'Johnson', source: 'WEBSITE' as const, stage: 'INQUIRY' as const, city: 'Austin', stateProvince: 'Texas', interestedProgramCodes: ['BS-CS'], ownerMembershipId: memberships[2].id },
    { email: 'morgan.rivera@example.test', firstName: 'Morgan', lastName: 'Rivera', source: 'EVENT' as const, stage: 'ENGAGED' as const, city: 'Denver', stateProvince: 'Colorado', interestedProgramCodes: ['BS-CS'], ownerMembershipId: memberships[2].id },
    { email: 'taylor.chen@example.test', firstName: 'Taylor', lastName: 'Chen', source: 'SOCIAL_MEDIA' as const, stage: 'INQUIRY' as const, city: 'Seattle', stateProvince: 'Washington', interestedProgramCodes: ['BS-CS'], ownerMembershipId: memberships[1].id },
  ];
  const prospects = [];
  for (const p of prospectSpecs) {
    const emailNormalized = p.email.toLowerCase();
    prospects.push(await prisma.prospect.upsert({
      where: { institutionId_emailNormalized: { institutionId: institution.id, emailNormalized } },
      update: { firstName: p.firstName, lastName: p.lastName, stage: p.stage, source: p.source, interestedProgramCodes: p.interestedProgramCodes, ownerMembershipId: p.ownerMembershipId },
      create: { institutionId: institution.id, email: p.email, emailNormalized, firstName: p.firstName, lastName: p.lastName, source: p.source, stage: p.stage, city: p.city, stateProvince: p.stateProvince, countryCode: 'US', interestedProgramCodes: p.interestedProgramCodes, ownerMembershipId: p.ownerMembershipId },
    }));
  }

  const segment = await prisma.audienceSegment.upsert({
    where: { institutionId_code: { institutionId: institution.id, code: 'CS_FALL_2027_INTERESTED' } },
    update: { name: 'Fall 2027 Computer Science prospects', definition: { programCodes: ['BS-CS'], admissionCycleLabel: 'Fall 2027', stages: ['NEW', 'INQUIRY', 'ENGAGED'] } },
    create: { institutionId: institution.id, code: 'CS_FALL_2027_INTERESTED', name: 'Fall 2027 Computer Science prospects', description: 'Synthetic segment only.', definition: { programCodes: ['BS-CS'], admissionCycleLabel: 'Fall 2027', stages: ['NEW', 'INQUIRY', 'ENGAGED'] }, createdByMembershipId: memberships[1].id },
  });

  const campaign = await prisma.campaign.upsert({
    where: { institutionId_code: { institutionId: institution.id, code: 'FALL_2027_CS_AWARENESS' } },
    update: { status: 'DRAFT', audienceSegmentId: segment.id },
    create: { institutionId: institution.id, code: 'FALL_2027_CS_AWARENESS', name: 'Fall 2027 Computer Science awareness', objective: 'Introduce a fictional Computer Science program.', campaignType: 'PROGRAM_AWARENESS', primaryChannel: 'EMAIL', status: 'DRAFT', audienceSegmentId: segment.id, budgetAmount: '15000.00', budgetCurrency: 'USD', createdByMembershipId: memberships[1].id },
  });

  for (const prospect of [prospects[0], prospects[2]]) {
    await prisma.campaignAudienceMember.upsert({
      where: { institutionId_campaignId_prospectId: { institutionId: institution.id, campaignId: campaign.id, prospectId: prospect.id } },
      update: { status: 'SELECTED' },
      create: { institutionId: institution.id, campaignId: campaign.id, prospectId: prospect.id, status: 'SELECTED' },
    });
  }
  await prisma.campaignMessage.upsert({
    where: { institutionId_campaignId_variantCode: { institutionId: institution.id, campaignId: campaign.id, variantCode: 'WELCOME_A' } },
    update: { status: 'DRAFT' },
    create: { institutionId: institution.id, campaignId: campaign.id, variantCode: 'WELCOME_A', channel: 'EMAIL', status: 'DRAFT', subject: 'Explore Computer Science at Northstar', bodyText: 'Synthetic campaign content for a fictional university.' },
  });

  for (const consent of [
    { prospectId: prospects[2].id, eventKey: 'seed:taylor:email:marketing:granted', purpose: 'MARKETING' as const, status: 'GRANTED' as const },
    { prospectId: prospects[0].id, eventKey: 'seed:alex:email:admissions:granted', purpose: 'ADMISSIONS_UPDATES' as const, status: 'GRANTED' as const },
    { prospectId: prospects[1].id, eventKey: 'seed:morgan:email:marketing:revoked', purpose: 'MARKETING' as const, status: 'REVOKED' as const },
  ]) {
    await prisma.consentRecord.upsert({
      where: { institutionId_eventKey: { institutionId: institution.id, eventKey: consent.eventKey } },
      update: { status: consent.status },
      create: { institutionId: institution.id, prospectId: consent.prospectId, channel: 'EMAIL', purpose: consent.purpose, status: consent.status, source: 'DEMO_SEED', noticeVersion: 'demo-v1', eventKey: consent.eventKey, evidenceRef: 'synthetic-seed-record' },
    });
  }

  
  const knowledgeText =
    'Northstar University is a fictional institution used for this EDMO prototype. ' +
    'For the Fall 2027 intake, applications open on September 1, 2026 and the published application deadline is January 15, 2027. ' +
    'The sample application fee is USD 50. These dates and fees are illustrative demo records, not real university policy. ' +
    'The Bachelor of Science in Computer Science (BS-CS) is offered by the School of Computing. ' +
    'The sample application checklist includes a high school transcript, a personal statement and a recommendation letter. ' +
    'Applicants should consult their chosen programme offering for the final checklist and contact the admissions team when a requirement is unclear.';
  const knowledgeHash = createHash('sha256').update(knowledgeText).digest('hex');
  const knowledgeSource = await prisma.knowledgeSource.upsert({
    where: { institutionId_contentHash: { institutionId: institution.id, contentHash: knowledgeHash } },
    update: { title: 'Northstar University admissions and programme guide', sourceUrl: 'https://www.northstar.example/admissions/fall-2027', status: 'ACTIVE' },
    create: {
      institutionId: institution.id,
      createdByMembershipId: memberships[3].id,
      title: 'Northstar University admissions and programme guide',
      sourceType: 'ADMISSIONS',
      sourceUrl: 'https://www.northstar.example/admissions/fall-2027',
      contentHash: knowledgeHash,
      version: 1,
      status: 'ACTIVE',
    },
  });
  await prisma.knowledgeChunk.upsert({
    where: { institutionId_knowledgeSourceId_chunkIndex: { institutionId: institution.id, knowledgeSourceId: knowledgeSource.id, chunkIndex: 0 } },
    update: {
      content: knowledgeText,
      tokenCount: knowledgeText.split(/\s+/).length,
      embedding: deterministicEmbedding(knowledgeText) as never,
      embeddingProvider: 'mock',
      embeddingModel: 'edmo-hash-embedding-256',
    },
    create: {
      institutionId: institution.id,
      knowledgeSourceId: knowledgeSource.id,
      chunkIndex: 0,
      content: knowledgeText,
      tokenCount: knowledgeText.split(/\s+/).length,
      embedding: deterministicEmbedding(knowledgeText) as never,
      embeddingProvider: 'mock',
      embeddingModel: 'edmo-hash-embedding-256',
    },
  });

  const applicant = await prisma.application.upsert({
    where: { institutionId_applicationNumber: { institutionId: institution.id, applicationNumber: 'NSU-2027-0001' } },
    update: { status: 'AWAITING_DOCUMENTS' },
    create: { institutionId: institution.id, applicationNumber: 'NSU-2027-0001', prospectId: prospects[0].id, programOfferingId: offerings[0].id, source: 'UNIVERSITY_PORTAL', status: 'AWAITING_DOCUMENTS', submittedAt: new Date('2026-12-01T10:00:00Z') },
  });
  for (const item of [
    { requirementCode: 'TRANSCRIPT', requirementName: 'High school transcript', requirementType: 'HIGH_SCHOOL_TRANSCRIPT' as const, status: 'RECEIVED' as const },
    { requirementCode: 'ESSAY', requirementName: 'Personal statement', requirementType: 'PERSONAL_STATEMENT' as const, status: 'MISSING' as const },
    { requirementCode: 'RECOMMENDATION', requirementName: 'Recommendation letter', requirementType: 'RECOMMENDATION' as const, status: 'MISSING' as const },
  ]) {
    await prisma.applicationChecklistItem.upsert({
      where: { institutionId_applicationId_requirementCode: { institutionId: institution.id, applicationId: applicant.id, requirementCode: item.requirementCode } },
      update: { status: item.status },
      create: { institutionId: institution.id, applicationId: applicant.id, ...item },
    });
  }
  await prisma.applicationReview.upsert({
    where: { institutionId_applicationId_roundNumber: { institutionId: institution.id, applicationId: applicant.id, roundNumber: 1 } },
    update: { status: 'QUEUED', assignedToMembershipId: memberships[2].id },
    create: {
      institutionId: institution.id, applicationId: applicant.id, roundNumber: 1,
      status: 'QUEUED', assignedToMembershipId: memberships[2].id,
    },
  });

  const admitted = await prisma.application.upsert({
    where: { institutionId_applicationNumber: { institutionId: institution.id, applicationNumber: 'NSU-2027-0002' } },
    update: { status: 'ACCEPTED' },
    create: { institutionId: institution.id, applicationNumber: 'NSU-2027-0002', prospectId: prospects[1].id, programOfferingId: offerings[0].id, status: 'ACCEPTED', submittedAt: new Date('2026-10-20T10:00:00Z') },
  });
  await prisma.applicationDecision.upsert({
    where: { institutionId_applicationId_sequence: { institutionId: institution.id, applicationId: admitted.id, sequence: 1 } },
    update: { decision: 'ACCEPTED' },
    create: { institutionId: institution.id, applicationId: admitted.id, sequence: 1, decision: 'ACCEPTED', rationale: 'Synthetic decision record only.', decisionReference: 'NSU-DECISION-2027-0002-01', decidedByMembershipId: memberships[2].id, decidedAt: new Date('2026-11-20T15:00:00Z') },
  });
  const enrollment = await prisma.enrollment.upsert({
    where: { institutionId_applicationId: { institutionId: institution.id, applicationId: admitted.id } },
    update: {
      status: 'DEPOSIT_PENDING',
      offerAcceptedAt: new Date('2026-11-20T15:30:00Z'),
      offerAcceptanceReference: 'DEMO-OFFER-ACCEPTED-0002',
      depositAmount: '250.00',
      depositCurrency: 'USD',
      depositDueAt: new Date('2027-01-05T23:59:59Z'),
    },
    create: {
      institutionId: institution.id,
      applicationId: admitted.id,
      status: 'DEPOSIT_PENDING',
      offerAcceptedAt: new Date('2026-11-20T15:30:00Z'),
      offerAcceptanceReference: 'DEMO-OFFER-ACCEPTED-0002',
      depositAmount: '250.00',
      depositCurrency: 'USD',
      depositDueAt: new Date('2027-01-05T23:59:59Z'),
    },
  });
  for (const task of [
    {
      code: 'OFFER_ACCEPTANCE',
      title: 'Confirm acceptance of the admission offer',
      status: 'COMPLETED' as const,
      dueAt: new Date('2026-12-04T15:30:00Z'),
      completedAt: new Date('2026-11-20T15:30:00Z'),
      completedByMembershipId: memberships[5].id,
      notes: 'Synthetic offer acceptance recorded for the demo.',
    },
    { code: 'DEPOSIT', title: 'Pay the enrollment deposit', status: 'PENDING' as const, dueAt: new Date('2027-01-05T23:59:59Z') },
    { code: 'FINAL_TRANSCRIPT', title: 'Submit final transcript', status: 'PENDING' as const, dueAt: new Date('2027-07-15T23:59:59Z') },
    { code: 'ORIENTATION', title: 'Register for orientation', status: 'PENDING' as const, dueAt: new Date('2027-07-30T23:59:59Z') },
  ]) {
    await prisma.enrollmentTask.upsert({
      where: { institutionId_enrollmentId_code: { institutionId: institution.id, enrollmentId: enrollment.id, code: task.code } },
      update: {
        title: task.title,
        status: task.status,
        dueAt: task.dueAt,
        isRequired: true,
        completedAt: task.completedAt ?? null,
        completedByMembershipId: task.completedByMembershipId ?? null,
        notes: task.notes ?? null,
      },
      create: { institutionId: institution.id, enrollmentId: enrollment.id, isRequired: true, ...task },
    });
  }
  console.info('Northstar University demo seed is ready.', { institutionId: institution.id, programs: programs.length, prospects: prospects.length });
}

main()
  .catch((error: unknown) => { console.error('Seed failed:', error); process.exitCode = 1; })
  .finally(async () => { await prisma.$disconnect(); });
 + salt + ' await prisma.institution.upsert({
    where: { slug: 'northstar-university' },
    update: { name: 'Northstar University', status: 'ACTIVE' },
    create: { slug: 'northstar-university', name: 'Northstar University', countryCode: 'US', timezone: 'America/Chicago', baseCurrency: 'USD' },
  });

  const people = [
    { email: 'admin@northstar.example', displayName: 'Northstar Admin', role: 'INSTITUTION_ADMIN' as const },
    { email: 'marketing@northstar.example', displayName: 'Marketing Manager', role: 'MARKETING_MANAGER' as const },
    { email: 'admissions@northstar.example', displayName: 'Admissions Reviewer', role: 'ADMISSIONS_REVIEWER' as const },
    { email: 'counselor@northstar.example', displayName: 'Northstar Admissions Counselor', role: 'COUNSELOR' as const },
    { email: 'admissions-officer@northstar.example', displayName: 'Northstar Admissions Officer', role: 'ADMISSIONS_OFFICER' as const },
    { email: 'enrollment@northstar.example', displayName: 'Northstar Enrollment Manager', role: 'ENROLLMENT_MANAGER' as const },
  ];
  const memberships = [];
  for (const person of people) {
    const emailNormalized = person.email.toLowerCase();
    const user = await prisma.user.upsert({
      where: { emailNormalized },
      update: { displayName: person.displayName },
      create: { email: person.email, emailNormalized, displayName: person.displayName },
    });
    memberships.push(await prisma.institutionMembership.upsert({
      where: { institutionId_userId: { institutionId: institution.id, userId: user.id } },
      update: { role: person.role, status: 'ACTIVE' },
      create: { institutionId: institution.id, userId: user.id, role: person.role, status: 'ACTIVE', joinedAt: new Date('2026-12-10T00:00:00Z') },
    }));
  }

  const programSpecs = [
    { code: 'BS-CS', name: 'Bachelor of Science in Computer Science', degreeLevel: 'BACHELOR' as const, department: 'School of Computing' },
    { code: 'BS-DS', name: 'Bachelor of Science in Data Science', degreeLevel: 'BACHELOR' as const, department: 'School of Computing' },
    { code: 'BBA', name: 'Bachelor of Business Administration', degreeLevel: 'BACHELOR' as const, department: 'School of Business' },
  ];
  const programs = [];
  for (const spec of programSpecs) {
    programs.push(await prisma.academicProgram.upsert({
      where: { institutionId_code: { institutionId: institution.id, code: spec.code } },
      update: { ...spec, status: 'ACTIVE' },
      create: { institutionId: institution.id, ...spec, status: 'ACTIVE', description: 'Fictional prototype program; requirements are illustrative.' },
    }));
  }

  const cycle = await prisma.admissionCycle.upsert({
    where: { institutionId_year_term: { institutionId: institution.id, year: 2027, term: 'FALL' } },
    update: { name: 'Fall 2027', status: 'OPEN' },
    create: { institutionId: institution.id, name: 'Fall 2027', year: 2027, term: 'FALL', status: 'OPEN', applicationOpensAt: new Date('2026-09-01T00:00:00Z'), applicationClosesAt: new Date('2027-01-15T23:59:59Z'), classesBeginAt: new Date('2027-08-23T00:00:00Z') },
  });

  const offerings = [];
  for (const program of programs) {
    offerings.push(await prisma.programOffering.upsert({
      where: { institutionId_programId_admissionCycleId: { institutionId: institution.id, programId: program.id, admissionCycleId: cycle.id } },
      update: { status: 'OPEN', applicationFee: '50.00', currency: 'USD' },
      create: { institutionId: institution.id, programId: program.id, admissionCycleId: cycle.id, status: 'OPEN', applicationFee: '50.00', currency: 'USD', applicationDeadlineAt: new Date('2027-01-15T23:59:59Z') },
    }));
  }

  for (const requirement of [
    { code: 'TRANSCRIPT', name: 'High school transcript', requirementType: 'HIGH_SCHOOL_TRANSCRIPT' as const, displayOrder: 1 },
    { code: 'ESSAY', name: 'Personal statement', requirementType: 'PERSONAL_STATEMENT' as const, displayOrder: 2 },
    { code: 'RECOMMENDATION', name: 'Recommendation letter', requirementType: 'RECOMMENDATION' as const, displayOrder: 3 },
  ]) {
    await prisma.programRequirement.upsert({
      where: { institutionId_programOfferingId_code: { institutionId: institution.id, programOfferingId: offerings[0].id, code: requirement.code } },
      update: { name: requirement.name, requirementType: requirement.requirementType, isRequired: true, displayOrder: requirement.displayOrder },
      create: { institutionId: institution.id, programOfferingId: offerings[0].id, ...requirement, isRequired: true, description: 'Illustrative sample; consult official university policy.' },
    });
  }

  const prospectSpecs = [
    { email: 'alex.johnson@example.test', firstName: 'Alex', lastName: 'Johnson', source: 'WEBSITE' as const, stage: 'INQUIRY' as const, city: 'Austin', stateProvince: 'Texas', interestedProgramCodes: ['BS-CS'], ownerMembershipId: memberships[2].id },
    { email: 'morgan.rivera@example.test', firstName: 'Morgan', lastName: 'Rivera', source: 'EVENT' as const, stage: 'ENGAGED' as const, city: 'Denver', stateProvince: 'Colorado', interestedProgramCodes: ['BS-CS'], ownerMembershipId: memberships[2].id },
    { email: 'taylor.chen@example.test', firstName: 'Taylor', lastName: 'Chen', source: 'SOCIAL_MEDIA' as const, stage: 'INQUIRY' as const, city: 'Seattle', stateProvince: 'Washington', interestedProgramCodes: ['BS-CS'], ownerMembershipId: memberships[1].id },
  ];
  const prospects = [];
  for (const p of prospectSpecs) {
    const emailNormalized = p.email.toLowerCase();
    prospects.push(await prisma.prospect.upsert({
      where: { institutionId_emailNormalized: { institutionId: institution.id, emailNormalized } },
      update: { firstName: p.firstName, lastName: p.lastName, stage: p.stage, source: p.source, interestedProgramCodes: p.interestedProgramCodes, ownerMembershipId: p.ownerMembershipId },
      create: { institutionId: institution.id, email: p.email, emailNormalized, firstName: p.firstName, lastName: p.lastName, source: p.source, stage: p.stage, city: p.city, stateProvince: p.stateProvince, countryCode: 'US', interestedProgramCodes: p.interestedProgramCodes, ownerMembershipId: p.ownerMembershipId },
    }));
  }

  const segment = await prisma.audienceSegment.upsert({
    where: { institutionId_code: { institutionId: institution.id, code: 'CS_FALL_2027_INTERESTED' } },
    update: { name: 'Fall 2027 Computer Science prospects', definition: { programCodes: ['BS-CS'], admissionCycleLabel: 'Fall 2027', stages: ['NEW', 'INQUIRY', 'ENGAGED'] } },
    create: { institutionId: institution.id, code: 'CS_FALL_2027_INTERESTED', name: 'Fall 2027 Computer Science prospects', description: 'Synthetic segment only.', definition: { programCodes: ['BS-CS'], admissionCycleLabel: 'Fall 2027', stages: ['NEW', 'INQUIRY', 'ENGAGED'] }, createdByMembershipId: memberships[1].id },
  });

  const campaign = await prisma.campaign.upsert({
    where: { institutionId_code: { institutionId: institution.id, code: 'FALL_2027_CS_AWARENESS' } },
    update: { status: 'DRAFT', audienceSegmentId: segment.id },
    create: { institutionId: institution.id, code: 'FALL_2027_CS_AWARENESS', name: 'Fall 2027 Computer Science awareness', objective: 'Introduce a fictional Computer Science program.', campaignType: 'PROGRAM_AWARENESS', primaryChannel: 'EMAIL', status: 'DRAFT', audienceSegmentId: segment.id, budgetAmount: '15000.00', budgetCurrency: 'USD', createdByMembershipId: memberships[1].id },
  });

  for (const prospect of [prospects[0], prospects[2]]) {
    await prisma.campaignAudienceMember.upsert({
      where: { institutionId_campaignId_prospectId: { institutionId: institution.id, campaignId: campaign.id, prospectId: prospect.id } },
      update: { status: 'SELECTED' },
      create: { institutionId: institution.id, campaignId: campaign.id, prospectId: prospect.id, status: 'SELECTED' },
    });
  }
  await prisma.campaignMessage.upsert({
    where: { institutionId_campaignId_variantCode: { institutionId: institution.id, campaignId: campaign.id, variantCode: 'WELCOME_A' } },
    update: { status: 'DRAFT' },
    create: { institutionId: institution.id, campaignId: campaign.id, variantCode: 'WELCOME_A', channel: 'EMAIL', status: 'DRAFT', subject: 'Explore Computer Science at Northstar', bodyText: 'Synthetic campaign content for a fictional university.' },
  });

  for (const consent of [
    { prospectId: prospects[2].id, eventKey: 'seed:taylor:email:marketing:granted', purpose: 'MARKETING' as const, status: 'GRANTED' as const },
    { prospectId: prospects[0].id, eventKey: 'seed:alex:email:admissions:granted', purpose: 'ADMISSIONS_UPDATES' as const, status: 'GRANTED' as const },
    { prospectId: prospects[1].id, eventKey: 'seed:morgan:email:marketing:revoked', purpose: 'MARKETING' as const, status: 'REVOKED' as const },
  ]) {
    await prisma.consentRecord.upsert({
      where: { institutionId_eventKey: { institutionId: institution.id, eventKey: consent.eventKey } },
      update: { status: consent.status },
      create: { institutionId: institution.id, prospectId: consent.prospectId, channel: 'EMAIL', purpose: consent.purpose, status: consent.status, source: 'DEMO_SEED', noticeVersion: 'demo-v1', eventKey: consent.eventKey, evidenceRef: 'synthetic-seed-record' },
    });
  }

  
  const knowledgeText =
    'Northstar University is a fictional institution used for this EDMO prototype. ' +
    'For the Fall 2027 intake, applications open on September 1, 2026 and the published application deadline is January 15, 2027. ' +
    'The sample application fee is USD 50. These dates and fees are illustrative demo records, not real university policy. ' +
    'The Bachelor of Science in Computer Science (BS-CS) is offered by the School of Computing. ' +
    'The sample application checklist includes a high school transcript, a personal statement and a recommendation letter. ' +
    'Applicants should consult their chosen programme offering for the final checklist and contact the admissions team when a requirement is unclear.';
  const knowledgeHash = createHash('sha256').update(knowledgeText).digest('hex');
  const knowledgeSource = await prisma.knowledgeSource.upsert({
    where: { institutionId_contentHash: { institutionId: institution.id, contentHash: knowledgeHash } },
    update: { title: 'Northstar University admissions and programme guide', sourceUrl: 'https://www.northstar.example/admissions/fall-2027', status: 'ACTIVE' },
    create: {
      institutionId: institution.id,
      createdByMembershipId: memberships[3].id,
      title: 'Northstar University admissions and programme guide',
      sourceType: 'ADMISSIONS',
      sourceUrl: 'https://www.northstar.example/admissions/fall-2027',
      contentHash: knowledgeHash,
      version: 1,
      status: 'ACTIVE',
    },
  });
  await prisma.knowledgeChunk.upsert({
    where: { institutionId_knowledgeSourceId_chunkIndex: { institutionId: institution.id, knowledgeSourceId: knowledgeSource.id, chunkIndex: 0 } },
    update: {
      content: knowledgeText,
      tokenCount: knowledgeText.split(/\s+/).length,
      embedding: deterministicEmbedding(knowledgeText) as never,
      embeddingProvider: 'mock',
      embeddingModel: 'edmo-hash-embedding-256',
    },
    create: {
      institutionId: institution.id,
      knowledgeSourceId: knowledgeSource.id,
      chunkIndex: 0,
      content: knowledgeText,
      tokenCount: knowledgeText.split(/\s+/).length,
      embedding: deterministicEmbedding(knowledgeText) as never,
      embeddingProvider: 'mock',
      embeddingModel: 'edmo-hash-embedding-256',
    },
  });

  const applicant = await prisma.application.upsert({
    where: { institutionId_applicationNumber: { institutionId: institution.id, applicationNumber: 'NSU-2027-0001' } },
    update: { status: 'AWAITING_DOCUMENTS' },
    create: { institutionId: institution.id, applicationNumber: 'NSU-2027-0001', prospectId: prospects[0].id, programOfferingId: offerings[0].id, source: 'UNIVERSITY_PORTAL', status: 'AWAITING_DOCUMENTS', submittedAt: new Date('2026-12-01T10:00:00Z') },
  });
  for (const item of [
    { requirementCode: 'TRANSCRIPT', requirementName: 'High school transcript', requirementType: 'HIGH_SCHOOL_TRANSCRIPT' as const, status: 'RECEIVED' as const },
    { requirementCode: 'ESSAY', requirementName: 'Personal statement', requirementType: 'PERSONAL_STATEMENT' as const, status: 'MISSING' as const },
    { requirementCode: 'RECOMMENDATION', requirementName: 'Recommendation letter', requirementType: 'RECOMMENDATION' as const, status: 'MISSING' as const },
  ]) {
    await prisma.applicationChecklistItem.upsert({
      where: { institutionId_applicationId_requirementCode: { institutionId: institution.id, applicationId: applicant.id, requirementCode: item.requirementCode } },
      update: { status: item.status },
      create: { institutionId: institution.id, applicationId: applicant.id, ...item },
    });
  }
  await prisma.applicationReview.upsert({
    where: { institutionId_applicationId_roundNumber: { institutionId: institution.id, applicationId: applicant.id, roundNumber: 1 } },
    update: { status: 'QUEUED', assignedToMembershipId: memberships[2].id },
    create: {
      institutionId: institution.id, applicationId: applicant.id, roundNumber: 1,
      status: 'QUEUED', assignedToMembershipId: memberships[2].id,
    },
  });

  const admitted = await prisma.application.upsert({
    where: { institutionId_applicationNumber: { institutionId: institution.id, applicationNumber: 'NSU-2027-0002' } },
    update: { status: 'ACCEPTED' },
    create: { institutionId: institution.id, applicationNumber: 'NSU-2027-0002', prospectId: prospects[1].id, programOfferingId: offerings[0].id, status: 'ACCEPTED', submittedAt: new Date('2026-10-20T10:00:00Z') },
  });
  await prisma.applicationDecision.upsert({
    where: { institutionId_applicationId_sequence: { institutionId: institution.id, applicationId: admitted.id, sequence: 1 } },
    update: { decision: 'ACCEPTED' },
    create: { institutionId: institution.id, applicationId: admitted.id, sequence: 1, decision: 'ACCEPTED', rationale: 'Synthetic decision record only.', decisionReference: 'NSU-DECISION-2027-0002-01', decidedByMembershipId: memberships[2].id, decidedAt: new Date('2026-11-20T15:00:00Z') },
  });
  const enrollment = await prisma.enrollment.upsert({
    where: { institutionId_applicationId: { institutionId: institution.id, applicationId: admitted.id } },
    update: {
      status: 'DEPOSIT_PENDING',
      offerAcceptedAt: new Date('2026-11-20T15:30:00Z'),
      offerAcceptanceReference: 'DEMO-OFFER-ACCEPTED-0002',
      depositAmount: '250.00',
      depositCurrency: 'USD',
      depositDueAt: new Date('2027-01-05T23:59:59Z'),
    },
    create: {
      institutionId: institution.id,
      applicationId: admitted.id,
      status: 'DEPOSIT_PENDING',
      offerAcceptedAt: new Date('2026-11-20T15:30:00Z'),
      offerAcceptanceReference: 'DEMO-OFFER-ACCEPTED-0002',
      depositAmount: '250.00',
      depositCurrency: 'USD',
      depositDueAt: new Date('2027-01-05T23:59:59Z'),
    },
  });
  for (const task of [
    {
      code: 'OFFER_ACCEPTANCE',
      title: 'Confirm acceptance of the admission offer',
      status: 'COMPLETED' as const,
      dueAt: new Date('2026-12-04T15:30:00Z'),
      completedAt: new Date('2026-11-20T15:30:00Z'),
      completedByMembershipId: memberships[5].id,
      notes: 'Synthetic offer acceptance recorded for the demo.',
    },
    { code: 'DEPOSIT', title: 'Pay the enrollment deposit', status: 'PENDING' as const, dueAt: new Date('2027-01-05T23:59:59Z') },
    { code: 'FINAL_TRANSCRIPT', title: 'Submit final transcript', status: 'PENDING' as const, dueAt: new Date('2027-07-15T23:59:59Z') },
    { code: 'ORIENTATION', title: 'Register for orientation', status: 'PENDING' as const, dueAt: new Date('2027-07-30T23:59:59Z') },
  ]) {
    await prisma.enrollmentTask.upsert({
      where: { institutionId_enrollmentId_code: { institutionId: institution.id, enrollmentId: enrollment.id, code: task.code } },
      update: {
        title: task.title,
        status: task.status,
        dueAt: task.dueAt,
        isRequired: true,
        completedAt: task.completedAt ?? null,
        completedByMembershipId: task.completedByMembershipId ?? null,
        notes: task.notes ?? null,
      },
      create: { institutionId: institution.id, enrollmentId: enrollment.id, isRequired: true, ...task },
    });
  }
  console.info('Northstar University demo seed is ready.', { institutionId: institution.id, programs: programs.length, prospects: prospects.length });
}

main()
  .catch((error: unknown) => { console.error('Seed failed:', error); process.exitCode = 1; })
  .finally(async () => { await prisma.$disconnect(); });
 + scryptSync(demoPassword, salt, 64).toString('hex');
  })() : null;
  const institution = await prisma.institution.upsert({
    where: { slug: 'northstar-university' },
    update: { name: 'Northstar University', status: 'ACTIVE' },
    create: { slug: 'northstar-university', name: 'Northstar University', countryCode: 'US', timezone: 'America/Chicago', baseCurrency: 'USD' },
  });

  const people = [
    { email: 'admin@northstar.example', displayName: 'Northstar Admin', role: 'INSTITUTION_ADMIN' as const },
    { email: 'marketing@northstar.example', displayName: 'Marketing Manager', role: 'MARKETING_MANAGER' as const },
    { email: 'admissions@northstar.example', displayName: 'Admissions Reviewer', role: 'ADMISSIONS_REVIEWER' as const },
    { email: 'counselor@northstar.example', displayName: 'Northstar Admissions Counselor', role: 'COUNSELOR' as const },
    { email: 'admissions-officer@northstar.example', displayName: 'Northstar Admissions Officer', role: 'ADMISSIONS_OFFICER' as const },
    { email: 'enrollment@northstar.example', displayName: 'Northstar Enrollment Manager', role: 'ENROLLMENT_MANAGER' as const },
  ];
  const memberships = [];
  for (const person of people) {
    const emailNormalized = person.email.toLowerCase();
    const user = await prisma.user.upsert({
      where: { emailNormalized },
      update: { displayName: person.displayName },
      create: { email: person.email, emailNormalized, displayName: person.displayName },
    });
    memberships.push(await prisma.institutionMembership.upsert({
      where: { institutionId_userId: { institutionId: institution.id, userId: user.id } },
      update: { role: person.role, status: 'ACTIVE' },
      create: { institutionId: institution.id, userId: user.id, role: person.role, status: 'ACTIVE', joinedAt: new Date('2026-12-10T00:00:00Z') },
    }));
  }

  const programSpecs = [
    { code: 'BS-CS', name: 'Bachelor of Science in Computer Science', degreeLevel: 'BACHELOR' as const, department: 'School of Computing' },
    { code: 'BS-DS', name: 'Bachelor of Science in Data Science', degreeLevel: 'BACHELOR' as const, department: 'School of Computing' },
    { code: 'BBA', name: 'Bachelor of Business Administration', degreeLevel: 'BACHELOR' as const, department: 'School of Business' },
  ];
  const programs = [];
  for (const spec of programSpecs) {
    programs.push(await prisma.academicProgram.upsert({
      where: { institutionId_code: { institutionId: institution.id, code: spec.code } },
      update: { ...spec, status: 'ACTIVE' },
      create: { institutionId: institution.id, ...spec, status: 'ACTIVE', description: 'Fictional prototype program; requirements are illustrative.' },
    }));
  }

  const cycle = await prisma.admissionCycle.upsert({
    where: { institutionId_year_term: { institutionId: institution.id, year: 2027, term: 'FALL' } },
    update: { name: 'Fall 2027', status: 'OPEN' },
    create: { institutionId: institution.id, name: 'Fall 2027', year: 2027, term: 'FALL', status: 'OPEN', applicationOpensAt: new Date('2026-09-01T00:00:00Z'), applicationClosesAt: new Date('2027-01-15T23:59:59Z'), classesBeginAt: new Date('2027-08-23T00:00:00Z') },
  });

  const offerings = [];
  for (const program of programs) {
    offerings.push(await prisma.programOffering.upsert({
      where: { institutionId_programId_admissionCycleId: { institutionId: institution.id, programId: program.id, admissionCycleId: cycle.id } },
      update: { status: 'OPEN', applicationFee: '50.00', currency: 'USD' },
      create: { institutionId: institution.id, programId: program.id, admissionCycleId: cycle.id, status: 'OPEN', applicationFee: '50.00', currency: 'USD', applicationDeadlineAt: new Date('2027-01-15T23:59:59Z') },
    }));
  }

  for (const requirement of [
    { code: 'TRANSCRIPT', name: 'High school transcript', requirementType: 'HIGH_SCHOOL_TRANSCRIPT' as const, displayOrder: 1 },
    { code: 'ESSAY', name: 'Personal statement', requirementType: 'PERSONAL_STATEMENT' as const, displayOrder: 2 },
    { code: 'RECOMMENDATION', name: 'Recommendation letter', requirementType: 'RECOMMENDATION' as const, displayOrder: 3 },
  ]) {
    await prisma.programRequirement.upsert({
      where: { institutionId_programOfferingId_code: { institutionId: institution.id, programOfferingId: offerings[0].id, code: requirement.code } },
      update: { name: requirement.name, requirementType: requirement.requirementType, isRequired: true, displayOrder: requirement.displayOrder },
      create: { institutionId: institution.id, programOfferingId: offerings[0].id, ...requirement, isRequired: true, description: 'Illustrative sample; consult official university policy.' },
    });
  }

  const prospectSpecs = [
    { email: 'alex.johnson@example.test', firstName: 'Alex', lastName: 'Johnson', source: 'WEBSITE' as const, stage: 'INQUIRY' as const, city: 'Austin', stateProvince: 'Texas', interestedProgramCodes: ['BS-CS'], ownerMembershipId: memberships[2].id },
    { email: 'morgan.rivera@example.test', firstName: 'Morgan', lastName: 'Rivera', source: 'EVENT' as const, stage: 'ENGAGED' as const, city: 'Denver', stateProvince: 'Colorado', interestedProgramCodes: ['BS-CS'], ownerMembershipId: memberships[2].id },
    { email: 'taylor.chen@example.test', firstName: 'Taylor', lastName: 'Chen', source: 'SOCIAL_MEDIA' as const, stage: 'INQUIRY' as const, city: 'Seattle', stateProvince: 'Washington', interestedProgramCodes: ['BS-CS'], ownerMembershipId: memberships[1].id },
  ];
  const prospects = [];
  for (const p of prospectSpecs) {
    const emailNormalized = p.email.toLowerCase();
    prospects.push(await prisma.prospect.upsert({
      where: { institutionId_emailNormalized: { institutionId: institution.id, emailNormalized } },
      update: { firstName: p.firstName, lastName: p.lastName, stage: p.stage, source: p.source, interestedProgramCodes: p.interestedProgramCodes, ownerMembershipId: p.ownerMembershipId },
      create: { institutionId: institution.id, email: p.email, emailNormalized, firstName: p.firstName, lastName: p.lastName, source: p.source, stage: p.stage, city: p.city, stateProvince: p.stateProvince, countryCode: 'US', interestedProgramCodes: p.interestedProgramCodes, ownerMembershipId: p.ownerMembershipId },
    }));
  }

  const segment = await prisma.audienceSegment.upsert({
    where: { institutionId_code: { institutionId: institution.id, code: 'CS_FALL_2027_INTERESTED' } },
    update: { name: 'Fall 2027 Computer Science prospects', definition: { programCodes: ['BS-CS'], admissionCycleLabel: 'Fall 2027', stages: ['NEW', 'INQUIRY', 'ENGAGED'] } },
    create: { institutionId: institution.id, code: 'CS_FALL_2027_INTERESTED', name: 'Fall 2027 Computer Science prospects', description: 'Synthetic segment only.', definition: { programCodes: ['BS-CS'], admissionCycleLabel: 'Fall 2027', stages: ['NEW', 'INQUIRY', 'ENGAGED'] }, createdByMembershipId: memberships[1].id },
  });

  const campaign = await prisma.campaign.upsert({
    where: { institutionId_code: { institutionId: institution.id, code: 'FALL_2027_CS_AWARENESS' } },
    update: { status: 'DRAFT', audienceSegmentId: segment.id },
    create: { institutionId: institution.id, code: 'FALL_2027_CS_AWARENESS', name: 'Fall 2027 Computer Science awareness', objective: 'Introduce a fictional Computer Science program.', campaignType: 'PROGRAM_AWARENESS', primaryChannel: 'EMAIL', status: 'DRAFT', audienceSegmentId: segment.id, budgetAmount: '15000.00', budgetCurrency: 'USD', createdByMembershipId: memberships[1].id },
  });

  for (const prospect of [prospects[0], prospects[2]]) {
    await prisma.campaignAudienceMember.upsert({
      where: { institutionId_campaignId_prospectId: { institutionId: institution.id, campaignId: campaign.id, prospectId: prospect.id } },
      update: { status: 'SELECTED' },
      create: { institutionId: institution.id, campaignId: campaign.id, prospectId: prospect.id, status: 'SELECTED' },
    });
  }
  await prisma.campaignMessage.upsert({
    where: { institutionId_campaignId_variantCode: { institutionId: institution.id, campaignId: campaign.id, variantCode: 'WELCOME_A' } },
    update: { status: 'DRAFT' },
    create: { institutionId: institution.id, campaignId: campaign.id, variantCode: 'WELCOME_A', channel: 'EMAIL', status: 'DRAFT', subject: 'Explore Computer Science at Northstar', bodyText: 'Synthetic campaign content for a fictional university.' },
  });

  for (const consent of [
    { prospectId: prospects[2].id, eventKey: 'seed:taylor:email:marketing:granted', purpose: 'MARKETING' as const, status: 'GRANTED' as const },
    { prospectId: prospects[0].id, eventKey: 'seed:alex:email:admissions:granted', purpose: 'ADMISSIONS_UPDATES' as const, status: 'GRANTED' as const },
    { prospectId: prospects[1].id, eventKey: 'seed:morgan:email:marketing:revoked', purpose: 'MARKETING' as const, status: 'REVOKED' as const },
  ]) {
    await prisma.consentRecord.upsert({
      where: { institutionId_eventKey: { institutionId: institution.id, eventKey: consent.eventKey } },
      update: { status: consent.status },
      create: { institutionId: institution.id, prospectId: consent.prospectId, channel: 'EMAIL', purpose: consent.purpose, status: consent.status, source: 'DEMO_SEED', noticeVersion: 'demo-v1', eventKey: consent.eventKey, evidenceRef: 'synthetic-seed-record' },
    });
  }

  
  const knowledgeText =
    'Northstar University is a fictional institution used for this EDMO prototype. ' +
    'For the Fall 2027 intake, applications open on September 1, 2026 and the published application deadline is January 15, 2027. ' +
    'The sample application fee is USD 50. These dates and fees are illustrative demo records, not real university policy. ' +
    'The Bachelor of Science in Computer Science (BS-CS) is offered by the School of Computing. ' +
    'The sample application checklist includes a high school transcript, a personal statement and a recommendation letter. ' +
    'Applicants should consult their chosen programme offering for the final checklist and contact the admissions team when a requirement is unclear.';
  const knowledgeHash = createHash('sha256').update(knowledgeText).digest('hex');
  const knowledgeSource = await prisma.knowledgeSource.upsert({
    where: { institutionId_contentHash: { institutionId: institution.id, contentHash: knowledgeHash } },
    update: { title: 'Northstar University admissions and programme guide', sourceUrl: 'https://www.northstar.example/admissions/fall-2027', status: 'ACTIVE' },
    create: {
      institutionId: institution.id,
      createdByMembershipId: memberships[3].id,
      title: 'Northstar University admissions and programme guide',
      sourceType: 'ADMISSIONS',
      sourceUrl: 'https://www.northstar.example/admissions/fall-2027',
      contentHash: knowledgeHash,
      version: 1,
      status: 'ACTIVE',
    },
  });
  await prisma.knowledgeChunk.upsert({
    where: { institutionId_knowledgeSourceId_chunkIndex: { institutionId: institution.id, knowledgeSourceId: knowledgeSource.id, chunkIndex: 0 } },
    update: {
      content: knowledgeText,
      tokenCount: knowledgeText.split(/\s+/).length,
      embedding: deterministicEmbedding(knowledgeText) as never,
      embeddingProvider: 'mock',
      embeddingModel: 'edmo-hash-embedding-256',
    },
    create: {
      institutionId: institution.id,
      knowledgeSourceId: knowledgeSource.id,
      chunkIndex: 0,
      content: knowledgeText,
      tokenCount: knowledgeText.split(/\s+/).length,
      embedding: deterministicEmbedding(knowledgeText) as never,
      embeddingProvider: 'mock',
      embeddingModel: 'edmo-hash-embedding-256',
    },
  });

  const applicant = await prisma.application.upsert({
    where: { institutionId_applicationNumber: { institutionId: institution.id, applicationNumber: 'NSU-2027-0001' } },
    update: { status: 'AWAITING_DOCUMENTS' },
    create: { institutionId: institution.id, applicationNumber: 'NSU-2027-0001', prospectId: prospects[0].id, programOfferingId: offerings[0].id, source: 'UNIVERSITY_PORTAL', status: 'AWAITING_DOCUMENTS', submittedAt: new Date('2026-12-01T10:00:00Z') },
  });
  for (const item of [
    { requirementCode: 'TRANSCRIPT', requirementName: 'High school transcript', requirementType: 'HIGH_SCHOOL_TRANSCRIPT' as const, status: 'RECEIVED' as const },
    { requirementCode: 'ESSAY', requirementName: 'Personal statement', requirementType: 'PERSONAL_STATEMENT' as const, status: 'MISSING' as const },
    { requirementCode: 'RECOMMENDATION', requirementName: 'Recommendation letter', requirementType: 'RECOMMENDATION' as const, status: 'MISSING' as const },
  ]) {
    await prisma.applicationChecklistItem.upsert({
      where: { institutionId_applicationId_requirementCode: { institutionId: institution.id, applicationId: applicant.id, requirementCode: item.requirementCode } },
      update: { status: item.status },
      create: { institutionId: institution.id, applicationId: applicant.id, ...item },
    });
  }
  await prisma.applicationReview.upsert({
    where: { institutionId_applicationId_roundNumber: { institutionId: institution.id, applicationId: applicant.id, roundNumber: 1 } },
    update: { status: 'QUEUED', assignedToMembershipId: memberships[2].id },
    create: {
      institutionId: institution.id, applicationId: applicant.id, roundNumber: 1,
      status: 'QUEUED', assignedToMembershipId: memberships[2].id,
    },
  });

  const admitted = await prisma.application.upsert({
    where: { institutionId_applicationNumber: { institutionId: institution.id, applicationNumber: 'NSU-2027-0002' } },
    update: { status: 'ACCEPTED' },
    create: { institutionId: institution.id, applicationNumber: 'NSU-2027-0002', prospectId: prospects[1].id, programOfferingId: offerings[0].id, status: 'ACCEPTED', submittedAt: new Date('2026-10-20T10:00:00Z') },
  });
  await prisma.applicationDecision.upsert({
    where: { institutionId_applicationId_sequence: { institutionId: institution.id, applicationId: admitted.id, sequence: 1 } },
    update: { decision: 'ACCEPTED' },
    create: { institutionId: institution.id, applicationId: admitted.id, sequence: 1, decision: 'ACCEPTED', rationale: 'Synthetic decision record only.', decisionReference: 'NSU-DECISION-2027-0002-01', decidedByMembershipId: memberships[2].id, decidedAt: new Date('2026-11-20T15:00:00Z') },
  });
  const enrollment = await prisma.enrollment.upsert({
    where: { institutionId_applicationId: { institutionId: institution.id, applicationId: admitted.id } },
    update: {
      status: 'DEPOSIT_PENDING',
      offerAcceptedAt: new Date('2026-11-20T15:30:00Z'),
      offerAcceptanceReference: 'DEMO-OFFER-ACCEPTED-0002',
      depositAmount: '250.00',
      depositCurrency: 'USD',
      depositDueAt: new Date('2027-01-05T23:59:59Z'),
    },
    create: {
      institutionId: institution.id,
      applicationId: admitted.id,
      status: 'DEPOSIT_PENDING',
      offerAcceptedAt: new Date('2026-11-20T15:30:00Z'),
      offerAcceptanceReference: 'DEMO-OFFER-ACCEPTED-0002',
      depositAmount: '250.00',
      depositCurrency: 'USD',
      depositDueAt: new Date('2027-01-05T23:59:59Z'),
    },
  });
  for (const task of [
    {
      code: 'OFFER_ACCEPTANCE',
      title: 'Confirm acceptance of the admission offer',
      status: 'COMPLETED' as const,
      dueAt: new Date('2026-12-04T15:30:00Z'),
      completedAt: new Date('2026-11-20T15:30:00Z'),
      completedByMembershipId: memberships[5].id,
      notes: 'Synthetic offer acceptance recorded for the demo.',
    },
    { code: 'DEPOSIT', title: 'Pay the enrollment deposit', status: 'PENDING' as const, dueAt: new Date('2027-01-05T23:59:59Z') },
    { code: 'FINAL_TRANSCRIPT', title: 'Submit final transcript', status: 'PENDING' as const, dueAt: new Date('2027-07-15T23:59:59Z') },
    { code: 'ORIENTATION', title: 'Register for orientation', status: 'PENDING' as const, dueAt: new Date('2027-07-30T23:59:59Z') },
  ]) {
    await prisma.enrollmentTask.upsert({
      where: { institutionId_enrollmentId_code: { institutionId: institution.id, enrollmentId: enrollment.id, code: task.code } },
      update: {
        title: task.title,
        status: task.status,
        dueAt: task.dueAt,
        isRequired: true,
        completedAt: task.completedAt ?? null,
        completedByMembershipId: task.completedByMembershipId ?? null,
        notes: task.notes ?? null,
      },
      create: { institutionId: institution.id, enrollmentId: enrollment.id, isRequired: true, ...task },
    });
  }
  console.info('Northstar University demo seed is ready.', { institutionId: institution.id, programs: programs.length, prospects: prospects.length });
}

main()
  .catch((error: unknown) => { console.error('Seed failed:', error); process.exitCode = 1; })
  .finally(async () => { await prisma.$disconnect(); });
