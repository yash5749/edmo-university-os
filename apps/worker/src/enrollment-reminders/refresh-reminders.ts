import type { PrismaClient } from '@edmo/database';
const DAY_MS = 86_400_000;
function utcDay(value: Date): number { return Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()); }

export interface ReminderRefreshResult { examinedTasks: number; created: number; updated: number; dismissed: number; }

export async function refreshEnrollmentReminders(prisma: PrismaClient, now = new Date()): Promise<ReminderRefreshResult> {
  const today = utcDay(now);
  const lastIncludedDay = today + 7 * DAY_MS;
  const tasks = await prisma.enrollmentTask.findMany({
    where: {
      status: { in: ['PENDING', 'IN_PROGRESS'] },
      dueAt: { not: null, lte: new Date(lastIncludedDay + DAY_MS - 1) },
      enrollment: { status: { notIn: ['CANCELLED', 'ENROLLED'] } },
    },
    select: { id: true, institutionId: true, dueAt: true, reminders: { take: 1 } },
  });
  let created = 0;
  let updated = 0;
  for (const task of tasks) {
    if (!task.dueAt) continue;
    const days = Math.floor((utcDay(task.dueAt) - today) / DAY_MS);
    const reminderType = days < 0 ? 'OVERDUE' : days === 0 ? 'DUE_TODAY' : 'DUE_SOON';
    const existing = task.reminders[0];
    if (!existing) {
      try {
        await prisma.enrollmentReminder.create({
          data: { institutionId: task.institutionId, enrollmentTaskId: task.id, reminderType, status: 'PENDING', remindAt: now },
        });
        created += 1;
      } catch (error) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') continue;
        throw error;
      }
    } else if (existing.status === 'PENDING' && existing.reminderType !== reminderType) {
      await prisma.enrollmentReminder.update({ where: { id: existing.id }, data: { reminderType, remindAt: now } });
      updated += 1;
    }
  }
  const stale = await prisma.enrollmentReminder.findMany({
    where: { status: 'PENDING', task: { is: { status: { in: ['COMPLETED', 'WAIVED'] } } } },
    select: { id: true },
  });
  let dismissed = 0;
  for (const reminder of stale) {
    const result = await prisma.enrollmentReminder.updateMany({
      where: { id: reminder.id, status: 'PENDING' }, data: { status: 'DISMISSED' },
    });
    dismissed += result.count;
  }
  return { examinedTasks: tasks.length, created, updated, dismissed };
}
