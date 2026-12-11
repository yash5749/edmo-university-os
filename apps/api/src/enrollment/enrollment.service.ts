import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';

const READ_ROLES = ['INSTITUTION_ADMIN', 'ADMISSIONS_OFFICER', 'ADMISSIONS_REVIEWER', 'ENROLLMENT_MANAGER'] as const;
const WRITE_ROLES = ['INSTITUTION_ADMIN', 'ENROLLMENT_MANAGER'] as const;
const DAY_MS = 86_400_000;
function minor(value: string): number {
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(value)) throw new BadRequestException('Amount must be a positive decimal with at most two fractional digits.');
  const [whole, fraction = ''] = value.split('.');
  return Number(whole) * 100 + Number((fraction + '00').slice(0, 2));
}
function utcDay(value: Date) { return Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()); }
function rate(n: number, d: number) { return d ? Math.round(n / d * 10000) / 100 : 0; }

@Injectable()
export class EnrollmentService {
  constructor(private readonly prisma: PrismaService) {}

  private async membership(institutionId: string, membershipId: string) {
    if (process.env.NODE_ENV === 'production') throw new UnauthorizedException('Real authenticated-principal integration is required in production.');
    if (!institutionId || !membershipId) throw new UnauthorizedException('x-institution-id and x-membership-id are required.');
    const member = await this.prisma.institutionMembership.findFirst({
      where: { institutionId, id: membershipId, status: 'ACTIVE' },
      include: { user: { select: { displayName: true, email: true } } },
    });
    if (!member || !(READ_ROLES as readonly string[]).includes(member.role)) throw new ForbiddenException('Active enrollment staff membership required.');
    return member;
  }
  private async manager(institutionId: string, membershipId: string) {
    const member = await this.membership(institutionId, membershipId);
    if (!(WRITE_ROLES as readonly string[]).includes(member.role)) throw new ForbiddenException('Only an enrollment manager or institution administrator can change enrollment records.');
    return member;
  }

  async getDemoContext() {
    if (process.env.NODE_ENV === 'production') throw new NotFoundException('Demo context is disabled in production.');
    const institution = await this.prisma.institution.findUnique({ where: { slug: 'northstar-university' }, select: { id: true, name: true, slug: true } });
    if (!institution) throw new NotFoundException('Seed Northstar University first.');
    const memberships = await this.prisma.institutionMembership.findMany({
      where: { institutionId: institution.id, status: 'ACTIVE', role: { in: [...READ_ROLES] } },
      orderBy: { role: 'asc' },
      select: { id: true, role: true, user: { select: { displayName: true, email: true } } },
    });
    return { institution, memberships };
  }

  async listEnrollments(institutionId: string, membershipId: string) {
    await this.membership(institutionId, membershipId);
    return this.prisma.enrollment.findMany({
      where: { institutionId, status: { not: 'CANCELLED' } },
      orderBy: { updatedAt: 'desc' },
      take: 200,
      include: {
        application: {
          include: {
            prospect: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
            offering: { include: {
              program: { select: { code: true, name: true, degreeLevel: true } },
              cycle: { select: { name: true, year: true, classesBeginAt: true } },
            } },
          },
        },
        tasks: { orderBy: [{ dueAt: 'asc' }, { code: 'asc' }] },
        depositRecordedBy: { include: { user: { select: { displayName: true } } } },
        enrolledBy: { include: { user: { select: { displayName: true } } } },
      },
    });
  }

  async getEnrollment(institutionId: string, membershipId: string, enrollmentId: string) {
    await this.membership(institutionId, membershipId);
    const row = await this.prisma.enrollment.findFirst({
      where: { institutionId, id: enrollmentId },
      include: {
        application: {
          include: {
            prospect: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, source: true } },
            offering: { include: {
              program: { select: { code: true, name: true, degreeLevel: true } },
              cycle: { select: { name: true, year: true, classesBeginAt: true } },
            } },
          },
        },
        tasks: { orderBy: [{ dueAt: 'asc' }, { code: 'asc' }], include: { reminders: { orderBy: { remindAt: 'desc' }, take: 1 } } },
        depositRecordedBy: { include: { user: { select: { displayName: true, email: true } } } },
        enrolledBy: { include: { user: { select: { displayName: true, email: true } } } },
      },
    });
    if (!row) throw new NotFoundException('Enrollment record not found.');
    return { ...row, depositAmount: row.depositAmount?.toString() ?? null };
  }

  async dashboard(institutionId: string, membershipId: string) {
    await this.membership(institutionId, membershipId);
    const [total, offered, offerAccepted, depositPending, depositPaid, enrolled, overdueTasks, pendingReminders] = await Promise.all([
      this.prisma.enrollment.count({ where: { institutionId, status: { not: 'CANCELLED' } } }),
      this.prisma.enrollment.count({ where: { institutionId, status: 'OFFERED' } }),
      this.prisma.enrollment.count({ where: { institutionId, offerAcceptedAt: { not: null } } }),
      this.prisma.enrollment.count({ where: { institutionId, status: 'DEPOSIT_PENDING' } }),
      this.prisma.enrollment.count({ where: { institutionId, status: { in: ['DEPOSIT_PAID', 'ENROLLED'] } } }),
      this.prisma.enrollment.count({ where: { institutionId, status: 'ENROLLED' } }),
      this.prisma.enrollmentTask.count({ where: { institutionId, status: { in: ['PENDING', 'IN_PROGRESS'] }, dueAt: { lt: new Date() } } }),
      this.prisma.enrollmentReminder.count({ where: { institutionId, status: 'PENDING' } }),
    ]);
    return { total, offered, offerAccepted, depositPending, depositPaid, enrolled, overdueTasks, pendingReminders };
  }

  async analytics(institutionId: string, membershipId: string) {
    await this.membership(institutionId, membershipId);
    const [prospectTotal, stages, inquiries, applicationTotal, distinctApplicants, acceptedDecisions, applicationGroups, enrollmentGroups, offersIssued, offersAccepted, depositsPaid, enrolled, events, sources] = await Promise.all([
      this.prisma.prospect.count({ where: { institutionId } }),
      this.prisma.prospect.groupBy({ by: ['stage'], where: { institutionId }, _count: { _all: true } }),
      this.prisma.studentInquiry.count({ where: { institutionId } }),
      this.prisma.application.count({ where: { institutionId } }),
      this.prisma.application.findMany({ where: { institutionId }, distinct: ['prospectId'], select: { prospectId: true } }),
      this.prisma.applicationDecision.findMany({ where: { institutionId, decision: 'ACCEPTED' }, distinct: ['applicationId'], select: { applicationId: true } }),
      this.prisma.application.groupBy({ by: ['status'], where: { institutionId }, _count: { _all: true } }),
      this.prisma.enrollment.groupBy({ by: ['status'], where: { institutionId }, _count: { _all: true } }),
      this.prisma.enrollment.count({ where: { institutionId, status: { not: 'CANCELLED' } } }),
      this.prisma.enrollment.count({ where: { institutionId, offerAcceptedAt: { not: null } } }),
      this.prisma.enrollment.count({ where: { institutionId, status: { in: ['DEPOSIT_PAID', 'ENROLLED'] } } }),
      this.prisma.enrollment.count({ where: { institutionId, status: 'ENROLLED' } }),
      this.prisma.campaignEvent.findMany({
        where: { institutionId, eventType: 'CONVERTED' }, orderBy: { occurredAt: 'desc' }, take: 2000,
        select: { campaignId: true, prospectId: true, occurredAt: true, campaign: { select: { code: true, name: true } } },
      }),
      this.prisma.prospect.groupBy({ by: ['source'], where: { institutionId }, _count: { _all: true } }),
    ]);
    const stageCounts = Object.fromEntries(stages.map((x) => [x.stage, x._count._all]));
    const appCounts = Object.fromEntries(applicationGroups.map((x) => [x.status, x._count._all]));
    const enrollmentCounts = Object.fromEntries(enrollmentGroups.map((x) => [x.status, x._count._all]));
    const campaigns = new Map<string, { campaignId: string; code: string; name: string; eventCount: number; prospects: Set<string>; latestAt: Date }>();
    for (const event of events) {
      let item = campaigns.get(event.campaignId);
      if (!item) {
        item = { campaignId: event.campaignId, code: event.campaign.code, name: event.campaign.name, eventCount: 0, prospects: new Set<string>(), latestAt: event.occurredAt };
        campaigns.set(event.campaignId, item);
      }
      item.eventCount += 1;
      item.prospects.add(event.prospectId);
      if (event.occurredAt > item.latestAt) item.latestAt = event.occurredAt;
    }
    return {
      generatedAt: new Date(),
      funnel: {
        prospects: prospectTotal, inquiries, applications: applicationTotal,
        applicants: distinctApplicants.length, admitted: acceptedDecisions.length, offersIssued, offersAccepted, depositsPaid, enrolled,
      },
      conversionRates: {
        prospectToApplicationPercent: rate(distinctApplicants.length, prospectTotal),
        applicationToAdmissionPercent: rate(acceptedDecisions.length, applicationTotal),
        offerAcceptancePercent: rate(offersAccepted, offersIssued),
        depositPaymentPercent: rate(depositsPaid, offersAccepted),
        admittedToEnrolledPercent: rate(enrolled, acceptedDecisions.length),
      },
      prospectStages: stageCounts,
      applicationStatuses: appCounts,
      enrollmentStatuses: enrollmentCounts,
      prospectSources: Object.fromEntries(sources.map((x) => [x.source, x._count._all])),
      campaignConversions: [...campaigns.values()].map((x) => ({
        campaignId: x.campaignId, code: x.code, name: x.name, conversionEvents: x.eventCount,
        convertedProspects: x.prospects.size, latestAt: x.latestAt,
      })).sort((a, b) => b.convertedProspects - a.convertedProspects).slice(0, 10),
      notes: [
        'Metrics are calculated from institution records, not sample projections.',
        'Campaign conversions are explicit CONVERTED events and do not prove campaign causality.',
      ],
    };
  }

  async recordOfferAcceptance(institutionId: string, membershipId: string, enrollmentId: string, acceptanceReference: string) {
    const staff = await this.manager(institutionId, membershipId);
    const reference = acceptanceReference.trim();
    if (reference.length < 3 || reference.length > 180) throw new BadRequestException('Offer acceptance reference must be 3–180 characters.');
    const row = await this.prisma.enrollment.findFirst({ where: { institutionId, id: enrollmentId }, include: { tasks: { where: { code: 'OFFER_ACCEPTANCE' }, take: 1 } } });
    if (!row) throw new NotFoundException('Enrollment record not found.');
    if (row.status !== 'OFFERED') throw new ConflictException('Only an outstanding offer can be marked as accepted.');
    await this.prisma.$transaction(async (tx) => {
      await tx.enrollment.update({ where: { id: row.id }, data: { status: 'OFFER_ACCEPTED', offerAcceptedAt: new Date(), offerAcceptanceReference: reference } });
      const task = row.tasks[0];
      if (task) {
        await tx.enrollmentTask.update({
          where: { id: task.id },
          data: { status: 'COMPLETED', completedAt: new Date(), completedByMembershipId: staff.id, notes: 'Acceptance reference: ' + reference },
        });
        await tx.enrollmentReminder.updateMany({
          where: { institutionId, enrollmentTaskId: task.id, status: 'PENDING' },
          data: { status: 'DISMISSED' },
        });
      }
      const application = await tx.application.findUniqueOrThrow({ where: { id: row.applicationId }, select: { prospectId: true } });
      await tx.interaction.create({
        data: { institutionId, prospectId: application.prospectId, eventKey: 'enrollment-offer-accepted:' + row.id, channel: 'OTHER', direction: 'INTERNAL', subject: 'Applicant accepted admission offer', summary: 'Acceptance recorded by ' + staff.user.displayName + '. Reference ' + reference + '.' },
      });
    });
    return this.getEnrollment(institutionId, membershipId, enrollmentId);
  }

  async configureDeposit(institutionId: string, membershipId: string, enrollmentId: string, amount: string, currency: string, dueAtValue: string) {
    const staff = await this.manager(institutionId, membershipId);
    if (minor(amount) <= 0) throw new BadRequestException('Deposit amount must be greater than zero.');
    const code = currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) throw new BadRequestException('Currency must be a three-letter code.');
    const dueAt = new Date(dueAtValue);
    if (!Number.isFinite(dueAt.getTime()) || dueAt <= new Date()) throw new BadRequestException('Deposit due date must be in the future.');
    const row = await this.prisma.enrollment.findFirst({ where: { institutionId, id: enrollmentId } });
    if (!row) throw new NotFoundException('Enrollment record not found.');
    if (row.status !== 'OFFER_ACCEPTED') throw new ConflictException('The offer must be accepted before a deposit request can be configured.');
    await this.prisma.$transaction(async (tx) => {
      await tx.enrollment.update({ where: { id: row.id }, data: { status: 'DEPOSIT_PENDING', depositAmount: amount, depositCurrency: code, depositDueAt: dueAt } });
      await tx.enrollmentTask.upsert({
        where: { institutionId_enrollmentId_code: { institutionId, enrollmentId, code: 'DEPOSIT' } },
        update: { dueAt, title: 'Pay the enrollment deposit', isRequired: true },
        create: { institutionId, enrollmentId, code: 'DEPOSIT', title: 'Pay the enrollment deposit', description: 'Payment must be confirmed by an authorized enrollment manager.', dueAt, isRequired: true },
      });
      const application = await tx.application.findUniqueOrThrow({ where: { id: row.applicationId }, select: { prospectId: true } });
      await tx.interaction.create({
        data: { institutionId, prospectId: application.prospectId, eventKey: 'enrollment-deposit-request:' + row.id, channel: 'OTHER', direction: 'INTERNAL', subject: 'Enrollment deposit configured', summary: 'Deposit of ' + code + ' ' + amount + ' configured by ' + staff.user.displayName + '. No payment request was sent.' },
      });
    });
    return this.getEnrollment(institutionId, membershipId, enrollmentId);
  }

  async recordDeposit(institutionId: string, membershipId: string, enrollmentId: string, amountPaid: string, paymentReference: string) {
    const staff = await this.manager(institutionId, membershipId);
    const paidMinor = minor(amountPaid);
    if (paidMinor <= 0) throw new BadRequestException('Recorded deposit must be greater than zero.');
    const reference = paymentReference.trim();
    if (reference.length < 3 || reference.length > 180) throw new BadRequestException('Payment reference must be 3–180 characters.');
    const row = await this.prisma.enrollment.findFirst({ where: { institutionId, id: enrollmentId }, include: { tasks: { where: { code: 'DEPOSIT' }, take: 1 } } });
    if (!row) throw new NotFoundException('Enrollment record not found.');
    if (row.status !== 'DEPOSIT_PENDING' || !row.depositAmount) throw new ConflictException('A configured pending deposit is required.');
    if (minor(row.depositAmount.toString()) !== paidMinor) throw new ConflictException('Payment amount does not match the configured deposit.');
    const task = row.tasks[0];
    if (!task) throw new ConflictException('Deposit task is missing.');
    await this.prisma.$transaction(async (tx) => {
      await tx.enrollment.update({ where: { id: row.id }, data: { status: 'DEPOSIT_PAID', depositPaidAt: new Date(), depositReference: reference, depositRecordedByMembershipId: staff.id } });
      await tx.enrollmentTask.update({ where: { id: task.id }, data: { status: 'COMPLETED', completedAt: new Date(), completedByMembershipId: staff.id, notes: 'Payment reference: ' + reference } });
      await tx.enrollmentReminder.updateMany({ where: { institutionId, enrollmentTaskId: task.id, status: 'PENDING' }, data: { status: 'DISMISSED' } });
      const application = await tx.application.findUniqueOrThrow({ where: { id: row.applicationId }, select: { prospectId: true } });
      await tx.interaction.create({
        data: { institutionId, prospectId: application.prospectId, eventKey: 'enrollment-deposit-paid:' + row.id, channel: 'OTHER', direction: 'INTERNAL', subject: 'Enrollment deposit payment recorded', summary: 'Payment ' + row.depositCurrency + ' ' + amountPaid + ' recorded by ' + staff.user.displayName + '. Reference ' + reference + '. Payment was not processed by EDMO.' },
      });
    });
    return this.getEnrollment(institutionId, membershipId, enrollmentId);
  }

  async updateTask(institutionId: string, membershipId: string, taskId: string, status: 'IN_PROGRESS' | 'COMPLETED' | 'WAIVED', notes?: string) {
    const staff = await this.manager(institutionId, membershipId);
    const note = notes?.trim() || null;
    if (status === 'WAIVED' && (!note || note.length < 5)) throw new BadRequestException('A reason of at least five characters is required to waive a task.');
    if (note && note.length > 2000) throw new BadRequestException('Task notes must not exceed 2000 characters.');
    const task = await this.prisma.enrollmentTask.findFirst({
      where: { institutionId, id: taskId },
      include: { enrollment: { select: { id: true, status: true, applicationId: true } } },
    });
    if (!task) throw new NotFoundException('Enrollment task not found.');
    if (['OFFER_ACCEPTANCE', 'DEPOSIT'].includes(task.code)) throw new ConflictException('Offer acceptance and deposit tasks use dedicated workflow actions.');
    if (['ENROLLED', 'CANCELLED'].includes(task.enrollment.status)) throw new ConflictException('Tasks cannot change after enrolment is confirmed or cancelled.');
    await this.prisma.$transaction(async (tx) => {
      await tx.enrollmentTask.update({
        where: { id: task.id },
        data: { status, notes: note, completedAt: status === 'IN_PROGRESS' ? null : new Date(), completedByMembershipId: status === 'IN_PROGRESS' ? null : staff.id },
      });
      if (status !== 'IN_PROGRESS') await tx.enrollmentReminder.updateMany({
        where: { institutionId, enrollmentTaskId: task.id, status: 'PENDING' }, data: { status: 'DISMISSED' },
      });
      const application = await tx.application.findUniqueOrThrow({ where: { id: task.enrollment.applicationId }, select: { prospectId: true } });
      await tx.interaction.create({
        data: { institutionId, prospectId: application.prospectId, eventKey: 'enrollment-task:' + task.id + ':' + randomUUID(), channel: 'OTHER', direction: 'INTERNAL', subject: 'Enrollment task updated', summary: task.title + ' marked ' + status + ' by ' + staff.user.displayName + (note ? '. Note: ' + note : '.') },
      });
    });
    return this.prisma.enrollmentTask.findFirst({ where: { institutionId, id: task.id }, include: { reminders: true } });
  }

  async confirmEnrollment(institutionId: string, membershipId: string, enrollmentId: string) {
    const staff = await this.manager(institutionId, membershipId);
    const row = await this.prisma.enrollment.findFirst({
      where: { institutionId, id: enrollmentId },
      include: { tasks: true, application: { select: { id: true, prospectId: true } } },
    });
    if (!row) throw new NotFoundException('Enrollment record not found.');
    if (row.status !== 'DEPOSIT_PAID') throw new ConflictException('A verified deposit must be recorded before enrolment can be confirmed.');
    const incomplete = row.tasks.filter((task) => task.isRequired && !['COMPLETED', 'WAIVED'].includes(task.status));
    if (incomplete.length) throw new ConflictException('Complete or waive the remaining tasks: ' + incomplete.map((task) => task.title).join(', '));
    await this.prisma.$transaction(async (tx) => {
      await tx.enrollment.update({ where: { id: row.id }, data: { status: 'ENROLLED', enrolledAt: new Date(), enrolledByMembershipId: staff.id } });
      await tx.enrollmentReminder.updateMany({
        where: { institutionId, task: { enrollmentId: row.id }, status: 'PENDING' },
        data: { status: 'DISMISSED' },
      });
      await tx.application.update({ where: { id: row.applicationId }, data: { status: 'ENROLLED' } });
      await tx.prospect.updateMany({ where: { institutionId, id: row.application.prospectId }, data: { stage: 'ENROLLED' } });
      await tx.interaction.create({
        data: { institutionId, prospectId: row.application.prospectId, eventKey: 'enrollment-confirmed:' + row.id, channel: 'OTHER', direction: 'INTERNAL', subject: 'Student enrollment confirmed', summary: 'Enrollment confirmed by ' + staff.user.displayName + '.' },
      });
    });
    return this.getEnrollment(institutionId, membershipId, enrollmentId);
  }

  async refreshReminders(institutionId: string, membershipId: string) {
    await this.manager(institutionId, membershipId);
    const now = new Date();
    const today = utcDay(now);
    const tasks = await this.prisma.enrollmentTask.findMany({
      where: { institutionId, status: { in: ['PENDING', 'IN_PROGRESS'] }, dueAt: { not: null }, enrollment: { status: { notIn: ['CANCELLED', 'ENROLLED'] } } },
      select: { id: true, dueAt: true },
    });
    let created = 0; let updated = 0;
    for (const task of tasks) {
      if (!task.dueAt) continue;
      const days = Math.floor((utcDay(task.dueAt) - today) / DAY_MS);
      if (days > 7) continue;
      const reminderType = days < 0 ? 'OVERDUE' : days === 0 ? 'DUE_TODAY' : 'DUE_SOON';
      const existing = await this.prisma.enrollmentReminder.findFirst({ where: { institutionId, enrollmentTaskId: task.id } });
      if (!existing) {
        try {
          await this.prisma.enrollmentReminder.create({ data: { institutionId, enrollmentTaskId: task.id, reminderType, status: 'PENDING', remindAt: now } });
          created += 1;
        } catch (error) {
          if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') continue;
          throw error;
        }
      } else if (existing.status === 'PENDING' && existing.reminderType !== reminderType) {
        await this.prisma.enrollmentReminder.update({ where: { id: existing.id }, data: { reminderType, remindAt: now } });
        updated += 1;
      }
    }
    return { examinedTasks: tasks.length, created, updated, mode: 'IN_APP_ONLY' as const };
  }

  async listReminders(institutionId: string, membershipId: string, status?: string) {
    await this.membership(institutionId, membershipId);
    if (status && !['PENDING', 'ACKNOWLEDGED', 'DISMISSED'].includes(status)) {
      throw new BadRequestException('Unsupported reminder status.');
    }
    return this.prisma.enrollmentReminder.findMany({
      where: {
        institutionId,
        ...(status ? { status: status as never } : { status: 'PENDING' }),
      },
      orderBy: [{ reminderType: 'desc' }, { remindAt: 'desc' }],
      take: 200,
      include: {
        task: {
          include: {
            enrollment: {
              include: {
                application: {
                  include: {
                    prospect: { select: { firstName: true, lastName: true, email: true } },
                    offering: {
                      include: {
                        program: { select: { code: true, name: true } },
                        cycle: { select: { name: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
  }

  async updateReminder(institutionId: string, membershipId: string, reminderId: string, status: 'ACKNOWLEDGED' | 'DISMISSED') {
    const staff = await this.manager(institutionId, membershipId);
    const row = await this.prisma.enrollmentReminder.findFirst({ where: { institutionId, id: reminderId } });
    if (!row) throw new NotFoundException('Enrollment reminder not found.');
    if (row.status !== 'PENDING') throw new ConflictException('Only pending reminders can be acknowledged or dismissed.');
    return this.prisma.enrollmentReminder.update({
      where: { id: row.id }, data: { status, acknowledgedAt: new Date(), acknowledgedByMembershipId: staff.id },
    });
  }
}
