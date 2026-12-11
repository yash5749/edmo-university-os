import { Body, Controller, Get, Headers, Param, Post, Query } from '@nestjs/common';
import { EnrollmentService } from './enrollment.service.js';
import { ConfigureDepositDto, OfferAcceptanceDto, RecordDepositDto, ReminderFilterDto, UpdateEnrollmentReminderDto, UpdateEnrollmentTaskDto } from './enrollment.dto.js';

@Controller('enrollment')
export class EnrollmentController {
  constructor(private readonly service: EnrollmentService) {}
  @Get('staff/demo-context') demoContext() { return this.service.getDemoContext(); }
  @Get('staff/dashboard') dashboard(@Headers('x-institution-id') i: string, @Headers('x-membership-id') m: string) { return this.service.dashboard(i, m); }
  @Get('staff/analytics') analytics(@Headers('x-institution-id') i: string, @Headers('x-membership-id') m: string) { return this.service.analytics(i, m); }
  @Get('staff/enrollments') enrollments(@Headers('x-institution-id') i: string, @Headers('x-membership-id') m: string) { return this.service.listEnrollments(i, m); }
  @Get('staff/enrollments/:enrollmentId') enrollment(@Headers('x-institution-id') i: string, @Headers('x-membership-id') m: string, @Param('enrollmentId') id: string) { return this.service.getEnrollment(i, m, id); }
  @Post('staff/enrollments/:enrollmentId/accept-offer') acceptOffer(@Headers('x-institution-id') i: string, @Headers('x-membership-id') m: string, @Param('enrollmentId') id: string, @Body() b: OfferAcceptanceDto) { return this.service.recordOfferAcceptance(i, m, id, b.acceptanceReference); }
  @Post('staff/enrollments/:enrollmentId/configure-deposit') configureDeposit(@Headers('x-institution-id') i: string, @Headers('x-membership-id') m: string, @Param('enrollmentId') id: string, @Body() b: ConfigureDepositDto) { return this.service.configureDeposit(i, m, id, b.amount, b.currency, b.dueAt); }
  @Post('staff/enrollments/:enrollmentId/record-deposit') recordDeposit(@Headers('x-institution-id') i: string, @Headers('x-membership-id') m: string, @Param('enrollmentId') id: string, @Body() b: RecordDepositDto) { return this.service.recordDeposit(i, m, id, b.amountPaid, b.paymentReference); }
  @Post('staff/enrollment-tasks/:taskId') updateTask(@Headers('x-institution-id') i: string, @Headers('x-membership-id') m: string, @Param('taskId') id: string, @Body() b: UpdateEnrollmentTaskDto) { return this.service.updateTask(i, m, id, b.status, b.notes); }
  @Post('staff/enrollments/:enrollmentId/confirm') confirm(@Headers('x-institution-id') i: string, @Headers('x-membership-id') m: string, @Param('enrollmentId') id: string) { return this.service.confirmEnrollment(i, m, id); }
  @Post('staff/reminders/refresh') refreshReminders(@Headers('x-institution-id') i: string, @Headers('x-membership-id') m: string) { return this.service.refreshReminders(i, m); }
  @Get('staff/reminders') reminders(@Headers('x-institution-id') i: string, @Headers('x-membership-id') m: string, @Query() filter: ReminderFilterDto) { return this.service.listReminders(i, m, filter.status); }
  @Post('staff/reminders/:reminderId') updateReminder(@Headers('x-institution-id') i: string, @Headers('x-membership-id') m: string, @Param('reminderId') id: string, @Body() b: UpdateEnrollmentReminderDto) { return this.service.updateReminder(i, m, id, b.status); }
}
