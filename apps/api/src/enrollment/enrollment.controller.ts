import { StaffInstitutionId, StaffMembershipId } from '../auth/staff-context.decorator.js';
import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { EnrollmentService } from './enrollment.service.js';
import { ConfigureDepositDto, OfferAcceptanceDto, RecordDepositDto, ReminderFilterDto, UpdateEnrollmentReminderDto, UpdateEnrollmentTaskDto } from './enrollment.dto.js';

@Controller('enrollment')
export class EnrollmentController {
  constructor(private readonly service: EnrollmentService) {}
  @Get('staff/demo-context') demoContext() { return this.service.getDemoContext(); }
  @Get('staff/dashboard') dashboard(@StaffInstitutionId() i: string, @StaffMembershipId() m: string) { return this.service.dashboard(i, m); }
  @Get('staff/analytics') analytics(@StaffInstitutionId() i: string, @StaffMembershipId() m: string) { return this.service.analytics(i, m); }
  @Get('staff/enrollments') enrollments(@StaffInstitutionId() i: string, @StaffMembershipId() m: string) { return this.service.listEnrollments(i, m); }
  @Get('staff/enrollments/:enrollmentId') enrollment(@StaffInstitutionId() i: string, @StaffMembershipId() m: string, @Param('enrollmentId') id: string) { return this.service.getEnrollment(i, m, id); }
  @Post('staff/enrollments/:enrollmentId/accept-offer') acceptOffer(@StaffInstitutionId() i: string, @StaffMembershipId() m: string, @Param('enrollmentId') id: string, @Body() b: OfferAcceptanceDto) { return this.service.recordOfferAcceptance(i, m, id, b.acceptanceReference); }
  @Post('staff/enrollments/:enrollmentId/configure-deposit') configureDeposit(@StaffInstitutionId() i: string, @StaffMembershipId() m: string, @Param('enrollmentId') id: string, @Body() b: ConfigureDepositDto) { return this.service.configureDeposit(i, m, id, b.amount, b.currency, b.dueAt); }
  @Post('staff/enrollments/:enrollmentId/record-deposit') recordDeposit(@StaffInstitutionId() i: string, @StaffMembershipId() m: string, @Param('enrollmentId') id: string, @Body() b: RecordDepositDto) { return this.service.recordDeposit(i, m, id, b.amountPaid, b.paymentReference); }
  @Post('staff/enrollment-tasks/:taskId') updateTask(@StaffInstitutionId() i: string, @StaffMembershipId() m: string, @Param('taskId') id: string, @Body() b: UpdateEnrollmentTaskDto) { return this.service.updateTask(i, m, id, b.status, b.notes); }
  @Post('staff/enrollments/:enrollmentId/confirm') confirm(@StaffInstitutionId() i: string, @StaffMembershipId() m: string, @Param('enrollmentId') id: string) { return this.service.confirmEnrollment(i, m, id); }
  @Post('staff/reminders/refresh') refreshReminders(@StaffInstitutionId() i: string, @StaffMembershipId() m: string) { return this.service.refreshReminders(i, m); }
  @Get('staff/reminders') reminders(@StaffInstitutionId() i: string, @StaffMembershipId() m: string, @Query() filter: ReminderFilterDto) { return this.service.listReminders(i, m, filter.status); }
  @Post('staff/reminders/:reminderId') updateReminder(@StaffInstitutionId() i: string, @StaffMembershipId() m: string, @Param('reminderId') id: string, @Body() b: UpdateEnrollmentReminderDto) { return this.service.updateReminder(i, m, id, b.status); }
}
