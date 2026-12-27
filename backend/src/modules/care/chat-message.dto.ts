import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsISO8601, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateNested } from 'class-validator';

class ChatAppointmentSelectionDto {
  @IsUUID()
  doctorId!: string;

  @IsISO8601()
  startDateTime!: string;

  @IsISO8601()
  endDateTime!: string;
}

export class ChatMessageDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  content!: string;

  @IsOptional()
  @IsUUID()
  conversationId?: string;

  @IsOptional()
  @IsBoolean()
  confirmBooking?: boolean;

  @IsOptional()
  @ValidateNested()
  @Type(() => ChatAppointmentSelectionDto)
  appointmentSelection?: ChatAppointmentSelectionDto;
}
