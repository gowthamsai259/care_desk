import { Module } from '@nestjs/common';
import { SecretEncryptionService } from '../../common/secret-encryption.service';
import { AuthModule } from '../auth/auth.module';
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { GoogleCalendarCallbackController, GoogleCalendarController, GoogleCalendarService } from './google-calendar.service';

@Module({
  imports: [AuthModule],
  controllers: [GoogleCalendarController, GoogleCalendarCallbackController],
  providers: [GoogleCalendarService, SecretEncryptionService, AdminAuthGuard],
  exports: [GoogleCalendarService],
})
export class ToolsModule {}
