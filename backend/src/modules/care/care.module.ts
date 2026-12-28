import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { AuthModule } from '../auth/auth.module';
import { KnowledgeModule } from '../knowledge/knowledge.module';
import { ToolsModule } from '../tools/tools.module';
import { AppointmentsModule } from '../appointments/appointments.module';
import { ChatGateway } from './chat.gateway';
import { ChatService } from './chat.service';

@Module({ imports: [AuthModule, AdminModule, KnowledgeModule, ToolsModule, AppointmentsModule], providers: [ChatGateway, ChatService] })
export class CareModule {}
