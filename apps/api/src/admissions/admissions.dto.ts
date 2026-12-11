import {
  IsEmail, IsIn, IsOptional, IsString, Length, MaxLength,
} from 'class-validator';

const documentTypes = [
  'HIGH_SCHOOL_TRANSCRIPT', 'COLLEGE_TRANSCRIPT', 'TEST_SCORE', 'PERSONAL_STATEMENT',
  'RECOMMENDATION', 'RESUME', 'ENGLISH_PROFICIENCY', 'PORTFOLIO', 'IDENTITY', 'OTHER',
] as const;

export class CreateApplicationFromInquiryDto {
  @IsString() @Length(10, 100) inquiryId!: string;
  @IsString() @Length(10, 100) programOfferingId!: string;
}

export class ChecklistReviewDto {
  @IsIn(['VERIFIED', 'REJECTED', 'WAIVED', 'IN_REVIEW']) status!: 'VERIFIED' | 'REJECTED' | 'WAIVED' | 'IN_REVIEW';
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class QueueApplicationReviewDto {
  @IsOptional() @IsString() @Length(10, 100) reviewerMembershipId?: string;
}

export class CompleteApplicationReviewDto {
  @IsString() @Length(10, 5000) notes!: string;
}

export class RecordApplicationDecisionDto {
  @IsIn(['ACCEPTED', 'REJECTED', 'WAITLISTED', 'DEFERRED']) decision!: 'ACCEPTED' | 'REJECTED' | 'WAITLISTED' | 'DEFERRED';
  @IsString() @Length(10, 5000) rationale!: string;
}
