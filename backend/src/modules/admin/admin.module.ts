import { Module } from '@nestjs/common';
import { SecretEncryptionService } from '../../common/secret-encryption.service';
import { AuthModule } from '../auth/auth.module';
import { AdminAuthGuard } from './admin-auth.guard';
import { ModelSettingsController } from './model-settings.controller';
import { ModelSettingsService } from './model-settings.service';
import { TraceController } from './trace.controller';
import { TraceService } from './trace.service';
import { AgentPromptController } from './agent-prompt.controller';
import { AgentPromptService } from './agent-prompt.service';
import { DirectoryController } from './directory.controller';
import { DirectoryService } from './directory.service';

@Module({
  imports: [AuthModule],
  controllers: [ModelSettingsController, TraceController, AgentPromptController, DirectoryController],
  providers: [ModelSettingsService, TraceService, AgentPromptService, DirectoryService, AdminAuthGuard, SecretEncryptionService],
  exports: [ModelSettingsService, TraceService, AgentPromptService, DirectoryService],
})
export class AdminModule {}
