import { Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { IsBoolean, IsISO8601, IsUUID } from 'class-validator';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import type { AuthenticatedRequest } from '../../common/authenticated-request';
import { AppointmentsService } from './appointments.service';

class BookAppointmentDto {
  @IsUUID() conversationId!: string;
  @IsUUID() doctorId!: string;
  @IsISO8601() startDateTime!: string;
  @IsISO8601() endDateTime!: string;
  @IsBoolean() confirmed!: boolean;
}

@Controller('appointments')
@UseGuards(SessionAuthGuard)
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get('doctors') listDoctors() { return this.appointments.doctors(); }
  @Get('availability') availability(@Query('date') date?: string, @Query('doctorIds') doctorIds?: string) {
    const selected = doctorIds?.split(',').map((id) => id.trim()).filter(Boolean);
    return this.appointments.availability(date, selected?.length ? selected.slice(0, 100) : undefined);
  }
  @Post('book') book(@Req() request: AuthenticatedRequest, @Body() body: BookAppointmentDto) {
    return this.appointments.book(request.user.id, body);
  }
}
