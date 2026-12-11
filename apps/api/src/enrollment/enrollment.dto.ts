import { IsIn, IsISO8601, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
export class OfferAcceptanceDto { @IsString() @Length(3, 180) acceptanceReference!: string; }
export class ConfigureDepositDto {
  @IsString() @Matches(/^\d{1,10}(?:\.\d{1,2})?$/) amount!: string;
  @IsString() @Matches(/^[A-Za-z]{3}$/) currency!: string;
  @IsISO8601() dueAt!: string;
}
export class RecordDepositDto {
  @IsString() @Matches(/^\d{1,10}(?:\.\d{1,2})?$/) amountPaid!: string;
  @IsString() @Length(3, 180) paymentReference!: string;
}
export class UpdateEnrollmentTaskDto {
  @IsIn(['IN_PROGRESS', 'COMPLETED', 'WAIVED']) status!: 'IN_PROGRESS' | 'COMPLETED' | 'WAIVED';
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}
export class UpdateEnrollmentReminderDto { @IsIn(['ACKNOWLEDGED', 'DISMISSED']) status!: 'ACKNOWLEDGED' | 'DISMISSED'; }
export class ReminderFilterDto { @IsOptional() @IsIn(['PENDING', 'ACKNOWLEDGED', 'DISMISSED']) status?: string; }
