import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

const prospectStages = ['NEW', 'INQUIRY', 'ENGAGED', 'APPLICANT', 'ADMITTED', 'DEPOSITED', 'ENROLLED', 'CLOSED'] as const;
const leadSources = ['WEBSITE', 'ORGANIC_SEARCH', 'PAID_SEARCH', 'SOCIAL_MEDIA', 'REFERRAL', 'EVENT', 'HIGH_SCHOOL_COUNSELOR', 'EDUCATION_AGENT', 'COMMON_APP', 'IMPORT', 'OTHER'] as const;
const campaignTypes = ['PROGRAM_AWARENESS', 'LEAD_NURTURE', 'EVENT_PROMOTION', 'APPLICATION_CONVERSION', 'YIELD', 'OTHER'] as const;

export class CreateProspectDto {
  @IsString() @Length(1, 100) firstName!: string;
  @IsString() @Length(1, 100) lastName!: string;
  @IsEmail() @MaxLength(320) email!: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(100) city?: string;
  @IsOptional() @IsString() @MaxLength(100) stateProvince?: string;
  @IsOptional() @IsString() @Length(2, 2) countryCode?: string;
  @IsOptional() @IsIn(leadSources) source?: (typeof leadSources)[number];
  @IsOptional() @IsIn(prospectStages) stage?: (typeof prospectStages)[number];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ArrayUnique() interestedProgramCodes?: string[];
}

export class CreateSegmentDto {
  @IsString() @Length(2, 160) name!: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ArrayUnique() programCodes?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ArrayUnique() @IsIn(prospectStages, { each: true }) stages?: (typeof prospectStages)[number][];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ArrayUnique() @IsIn(leadSources, { each: true }) sources?: (typeof leadSources)[number][];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ArrayUnique() countryCodes?: string[];
}

export class CreateCampaignDto {
  @IsString() @Length(3, 180) name!: string;
  @IsString() @Length(20, 2000) objective!: string;
  @IsIn(campaignTypes) campaignType!: (typeof campaignTypes)[number];
  @IsString() @Length(36, 36) audienceSegmentId!: string;
  @IsOptional() @IsIn(['EMAIL']) primaryChannel?: 'EMAIL';
}

export class CaptureMarketingConsentDto {
  @IsString() @Length(36, 36) prospectId!: string;
  @IsIn(['GRANTED', 'DENIED', 'REVOKED']) status!: 'GRANTED' | 'DENIED' | 'REVOKED';
  @IsString() @Length(8, 160) eventKey!: string;
  @IsString() @Length(2, 80) source!: string;
  @IsOptional() @IsString() @MaxLength(80) noticeVersion?: string;
  @IsOptional() @IsString() @MaxLength(500) evidenceRef?: string;
}

export class ReviewCampaignApprovalDto {
  @IsIn(['APPROVE', 'REJECT']) decision!: 'APPROVE' | 'REJECT';
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class RecordCampaignEngagementDto {
  @IsString() @Length(36, 36) prospectId!: string;
  @IsIn(['OPENED', 'CLICKED', 'BOUNCED', 'UNSUBSCRIBED', 'CONVERTED'])
  eventType!: 'OPENED' | 'CLICKED' | 'BOUNCED' | 'UNSUBSCRIBED' | 'CONVERTED';
  @IsString() @Length(8, 180) idempotencyKey!: string;
}
