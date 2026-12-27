import { Controller, Get, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { AdminAuthGuard } from './admin-auth.guard';
import { TraceService } from './trace.service';

@Controller('admin/traces')
@UseGuards(AdminAuthGuard)
export class TraceController {
  constructor(private readonly traces: TraceService) {}

  @Get('sessions')
  listSessions(@Query('limit') limit?: string) {
    const parsed = limit ? Number.parseInt(limit, 10) : 100;
    return this.traces.listSessions(Number.isFinite(parsed) ? parsed : 100);
  }

  @Get('sessions/:id')
  async getSession(@Param('id') id: string) {
    const result = await this.traces.getSession(id);
    if (!result) throw new NotFoundException('Trace session not found.');
    return result;
  }
}
