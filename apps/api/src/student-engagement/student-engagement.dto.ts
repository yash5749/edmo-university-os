import {
  IsEmail, IsIn, IsOptional, IsString, Length, MaxLength,
} from 'class-validator';

const knowledgeTypes = ['ADMISSIONS', 'PROGRAMME', 'FINANCIAL_AID', 'CAMPUS_LIFE', 'INTERNATIONAL', 'FAQ', 'POLICY', 'OTHER'] as const;

export class IngestKnowledgeDto {
  @IsString() @Length(2, 200) title!: string;
  @IsIn(knowledgeTypes) sourceType!: (typeof knowledgeTypes)[number];
  @IsOptional() @IsString() @MaxLength(1000) sourceUrl?: string;
  @IsString() @Length(40, 100000) content!: string;
}

export class StudentMessageDto {
  @IsString() @Length(1, 2000) message!: string;
}

export class CreateStudentInquiryDto {
  @IsString() @Length(2, 200) fullName!: string;
  @IsEmail() @MaxLength(320) email!: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(40) programmeCode?: string;
  @IsString() @Length(5, 2000) question!: string;
}
