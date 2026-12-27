import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  full_name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone_number?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  timezone?: string;
}
