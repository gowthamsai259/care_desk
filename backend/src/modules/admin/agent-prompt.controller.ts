import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/authenticated-request';
import { AdminAuthGuard } from './admin-auth.guard';
import { AddPromptAllowlistDto, SaveAgentPromptDto } from './agent-prompt.dto';
import { AGENT_PROMPT_KEYS, AgentPromptKey, AgentPromptService } from './agent-prompt.service';

@Controller('admin/prompts')
@UseGuards(AdminAuthGuard)
export class AgentPromptController {
  constructor(private readonly prompts: AgentPromptService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.prompts.listForParent(request.user.id);
  }

  @Put(':agentKey/default')
  saveDefault(@Param('agentKey') agentKey: string, @Body() body: SaveAgentPromptDto) {
    return this.prompts.saveDefault(this.parseKey(agentKey), body.prompt);
  }

  @Put(':agentKey/custom')
  saveCustom(@Param('agentKey') agentKey: string, @Body() body: SaveAgentPromptDto, @Req() request: AuthenticatedRequest) {
    return this.prompts.saveCustom(request.user.id, this.parseKey(agentKey), body.prompt);
  }

  @Post('allowlist')
  addAllowlist(@Body() body: AddPromptAllowlistDto, @Req() request: AuthenticatedRequest) {
    return this.prompts.addAllowlist(request.user.id, body.email);
  }

  @Delete('allowlist/:id')
  removeAllowlist(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.prompts.removeAllowlist(request.user.id, id);
  }

  private parseKey(key: string): AgentPromptKey {
    if (AGENT_PROMPT_KEYS.includes(key as AgentPromptKey)) return key as AgentPromptKey;
    throw new BadRequestException('Unknown agent prompt.');
  }
}
