import { IsIn, IsOptional, IsString, Length, MaxLength } from 'class-validator';

export class CreateAgentRunDto {
  @IsString()
  @Length(20, 1500)
  objective!: string;

  @IsOptional()
  @IsIn(['MARKETING_RESEARCH', 'ADMISSIONS_REVIEW'])
  workflowType?: 'MARKETING_RESEARCH' | 'ADMISSIONS_REVIEW';

  @IsOptional()
  @IsIn(['SUPERVISED'])
  autonomyLevel?: 'SUPERVISED';
}

export class ReviewAgentApprovalDto {
  @IsIn(['APPROVE', 'REJECT'])
  decision!: 'APPROVE' | 'REJECT';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
