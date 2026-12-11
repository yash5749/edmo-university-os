import { IsEmail, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
export class StaffLoginDto {
  @IsEmail() @MaxLength(320) email!: string;
  @IsString() @MinLength(12) @MaxLength(200) password!: string;
}
export class SelectMembershipDto { @IsUUID() membershipId!: string; }
