import { StaffInstitutionId, StaffMembershipId } from '../auth/staff-context.decorator.js';
import {
  Body, Controller, Get, Header, Param, Post, UploadedFile,
  UseInterceptors, BadRequestException, StreamableFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AdmissionsService } from './admissions.service.js';
import {
  ChecklistReviewDto,
  CompleteApplicationReviewDto,
  CreateApplicationFromInquiryDto,
  QueueApplicationReviewDto,
  RecordApplicationDecisionDto,
} from './admissions.dto.js';

interface UploadedDocumentFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Controller('admissions')
export class AdmissionsController {
  constructor(private readonly service: AdmissionsService) {}

  @Get('staff/demo-context')
  demoContext() { return this.service.getDemoContext(); }

  @Get('staff/dashboard')
  dashboard(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
  ) { return this.service.dashboard(institutionId, membershipId); }

  @Get('staff/inquiries')
  inquiries(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
  ) { return this.service.listInquiries(institutionId, membershipId); }

  @Get('staff/offerings')
  offerings(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
  ) { return this.service.listOpenOfferings(institutionId, membershipId); }

  @Get('staff/applications')
  applications(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
  ) { return this.service.listApplications(institutionId, membershipId); }

  @Post('staff/applications/from-inquiry')
  createFromInquiry(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
    @Body() body: CreateApplicationFromInquiryDto,
  ) { return this.service.createApplicationFromInquiry(institutionId, membershipId, body); }

  @Get('staff/applications/:applicationId')
  application(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
    @Param('applicationId') applicationId: string,
  ) { return this.service.getApplication(institutionId, membershipId, applicationId); }

  @Post('staff/applications/:applicationId/submit')
  submit(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
    @Param('applicationId') applicationId: string,
  ) { return this.service.submitApplication(institutionId, membershipId, applicationId); }

  @Post('staff/applications/:applicationId/documents')
  @UseInterceptors(FileInterceptor('file', {
    limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 5, parts: 6 },
  }))
  upload(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
    @Param('applicationId') applicationId: string,
    @Body('documentType') documentType: string,
    @UploadedFile() file?: UploadedDocumentFile,
  ) {
    if (!file) throw new BadRequestException('Multipart field "file" is required.');
    return this.service.uploadDocument(institutionId, membershipId, applicationId, documentType, file);
  }

  @Get('staff/documents/:documentId/download')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Pragma', 'no-cache')
  @Header('X-Content-Type-Options', 'nosniff')
  async download(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
    @Param('documentId') documentId: string,
  ) {
    const result = await this.service.downloadDocument(institutionId, membershipId, documentId);
    return new StreamableFile(result.buffer, {
      type: result.contentType,
      disposition: 'attachment; filename="' + result.fileName.replace(/["\\\r\n]/g, '_') + '"',
    });
  }

  @Post('staff/documents/:documentId/extract')
  extract(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
    @Param('documentId') documentId: string,
  ) { return this.service.extractDocument(institutionId, membershipId, documentId); }

  @Post('staff/applications/:applicationId/checklist/:itemId/review')
  reviewChecklist(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
    @Param('applicationId') applicationId: string,
    @Param('itemId') itemId: string,
    @Body() body: ChecklistReviewDto,
  ) { return this.service.reviewChecklistItem(institutionId, membershipId, applicationId, itemId, body); }

  @Post('staff/applications/:applicationId/reviews')
  queueReview(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
    @Param('applicationId') applicationId: string,
    @Body() body: QueueApplicationReviewDto,
  ) { return this.service.queueForReview(institutionId, membershipId, applicationId, body.reviewerMembershipId); }

  @Post('staff/reviews/:reviewId/complete')
  completeReview(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
    @Param('reviewId') reviewId: string,
    @Body() body: CompleteApplicationReviewDto,
  ) { return this.service.completeReview(institutionId, membershipId, reviewId, body.notes); }

  @Post('staff/applications/:applicationId/decision')
  decision(
    @StaffInstitutionId() institutionId: string,
    @StaffMembershipId() membershipId: string,
    @Param('applicationId') applicationId: string,
    @Body() body: RecordApplicationDecisionDto,
  ) { return this.service.recordDecision(institutionId, membershipId, applicationId, body.decision, body.rationale); }
}
