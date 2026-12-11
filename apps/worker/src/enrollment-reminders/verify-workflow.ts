import 'reflect-metadata';
import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { createPrismaAdapter, PrismaClient } from '@edmo/database';
import { refreshEnrollmentReminders } from './refresh-reminders.js';

dotenv.config({ path: resolve(process.cwd(), '../../.env') });
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required for enrollment reminder verification.');
const prisma = new PrismaClient({ adapter: createPrismaAdapter(url) });

async function main(): Promise<void> {
  const enrollment = await prisma.enrollment.findFirst({
    where: { status: { notIn: ['CANCELLED', 'ENROLLED'] } },
    select: { institutionId: true, id: true },
  });
  if (!enrollment) throw new Error('Seed a non-terminal enrollment before verifying scheduled reminders.');
  const task = await prisma.enrollmentTask.create({
    data: { institutionId: enrollment.institutionId, enrollmentId: enrollment.id, code: 'M8_REMINDER_WORKER_VERIFY',
      title: 'Automated reminder scheduler verification', status: 'PENDING', dueAt: new Date() },
  });
  try {
    const first = await refreshEnrollmentReminders(prisma);
    const row = await prisma.enrollmentReminder.findUnique({
      where: { institutionId_enrollmentTaskId: { institutionId: task.institutionId, enrollmentTaskId: task.id } },
    });
    if (!row || row.reminderType !== 'DUE_TODAY' || row.status !== 'PENDING') {
      throw new Error('The worker did not persist a due-today reminder.');
    }
    const second = await refreshEnrollmentReminders(prisma);
    const duplicates = await prisma.enrollmentReminder.count({ where: { institutionId: task.institutionId, enrollmentTaskId: task.id } });
    if (duplicates !== 1 || second.created !== 0) throw new Error('A repeated scheduler run created a duplicate reminder.');
    await prisma.enrollmentReminder.update({ where: { id: row.id }, data: { status: 'ACKNOWLEDGED', acknowledgedAt: new Date() } });
    await refreshEnrollmentReminders(prisma);
    const after = await prisma.enrollmentReminder.findUnique({ where: { id: row.id }, select: { status: true } });
    if (after?.status !== 'ACKNOWLEDGED') throw new Error('A scheduler run reopened an acknowledged reminder.');
    await prisma.enrollmentTask.update({ where: { id: task.id }, data: { status: 'COMPLETED', completedAt: new Date() } });
    await refreshEnrollmentReminders(prisma);
    console.info('Enrollment reminder worker verification passed: due classification, idempotency and acknowledgement preservation.', { first, second });
  } finally {
    await prisma.enrollmentReminder.deleteMany({ where: { institutionId: task.institutionId, enrollmentTaskId: task.id } });
    await prisma.enrollmentTask.deleteMany({ where: { id: task.id } });
  }
}
main().catch((error: unknown) => { console.error('Reminder worker verification failed:', error); process.exitCode = 1; })
  .finally(async () => { await prisma.$disconnect(); });
