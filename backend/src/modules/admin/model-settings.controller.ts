import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { AdminAuthGuard } from './admin-auth.guard';
import { MODEL_PROVIDERS, ModelProviderName, SaveProviderDto, SetDefaultModelDto, ValidateProviderDto } from './model-settings.dto';
import { ModelSettingsService } from './model-settings.service';

@Controller('admin/models')
@UseGuards(AdminAuthGuard)
export class ModelSettingsController {
  constructor(private readonly settings: ModelSettingsService) {}

  @Get()
  list() { return this.settings.list(); }

  @Post('validate')
  validate(@Body() body: ValidateProviderDto) { return this.settings.validate(body.provider, body.apiKey); }

  @Put('default')
  setDefault(@Body() body: SetDefaultModelDto) { return this.settings.setDefault(body.provider, body.model); }

  @Put(':provider')
  save(@Param('provider') provider: string, @Body() body: SaveProviderDto) {
    return this.settings.save(this.parseProvider(provider), body);
  }

  @Delete(':provider')
  remove(@Param('provider') provider: string) { return this.settings.remove(this.parseProvider(provider)); }

  private parseProvider(provider: string): ModelProviderName {
    if (MODEL_PROVIDERS.includes(provider as ModelProviderName)) return provider as ModelProviderName;
    throw new BadRequestException('Unsupported model provider.');
  }
}
