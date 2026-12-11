import { StaffInstitutionId, StaffMembershipId } from '../auth/staff-context.decorator.js';
import { Body, Controller, Get, Headers, Param, Post } from '@nestjs/common';
import { StudentEngagementService } from './student-engagement.service.js';
import { CreateStudentInquiryDto, IngestKnowledgeDto, StudentMessageDto } from './student-engagement.dto.js';

@Controller('student-engagement')
export class StudentEngagementController {
  constructor(private readonly service: StudentEngagementService) {}

  @Get('institutions/:slug')
  institution(@Param('slug') slug: string) {
    return this.service.getPublicInstitution(slug);
  }

  @Post('institutions/:slug/conversations')
  startConversation(@Param('slug') slug: string) {
    return this.service.startConversation(slug);
  }

  @Post('conversations/:conversationId/messages')
  sendMessage(
    @Param('conversationId') conversationId: string,
    @Headers('x-student-session-token') token: string,
    @Body() body: StudentMessageDto,
  ) {
    return this.service.sendMessage(conversationId, token, body.message);
  }

  @Post('conversations/:conversationId/inquiry')
  createInquiry(
    @Param('conversationId') conversationId: string,
    @Headers('x-student-session-token') token: string,
    @Body() body: CreateStudentInquiryDto,
  ) {
    return this.service.createInquiry(conversationId, token, body);
  }

  @Get('staff/demo-context')
  demoContext() {
    return this.service.getStaffDemoContext();
  }

  @Get('staff/knowledge')
  listKnowledge(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
  ) {
    return this.service.listKnowledgeSources(institutionId, membershipId);
  }

  @Post('staff/knowledge')
  ingestKnowledge(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
    @Body() body: IngestKnowledgeDto,
  ) {
    return this.service.ingestKnowledge(institutionId, membershipId, body);
  }

  @Get('staff/counselor-queue')
  counselorQueue(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
  ) {
    return this.service.listCounselorQueue(institutionId, membershipId);
  }

  @Post('staff/counselor-queue/:escalationId/claim')
  claim(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
    @Param('escalationId') escalationId: string,
  ) {
    return this.service.claimEscalation(institutionId, membershipId, escalationId);
  }

  @Post('staff/counselor-queue/:escalationId/resolve')
  resolve(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
    @Param('escalationId') escalationId: string,
  ) {
    return this.service.resolveEscalation(institutionId, membershipId, escalationId);
  }
}
