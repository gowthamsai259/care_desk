import { BadGatewayException, BadRequestException, Injectable, InternalServerErrorException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SecretEncryptionService } from '../../common/secret-encryption.service';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ChatOpenAI } from '@langchain/openai';
import { ChatAnthropic } from '@langchain/anthropic';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import type { BaseMessage } from '@langchain/core/messages';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { MODEL_PROVIDERS, type ModelProviderName } from './model-settings.dto';
import { TraceService } from './trace.service';

type ModelResponse = { data?: Array<{ id?: string }>; models?: Array<{ name?: string; supportedGenerationMethods?: string[] }> };

const anthropicVersion = '2023-06-01';

@Injectable()
export class ModelSettingsService {
  private databaseClient: SupabaseClient | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly encryption: SecretEncryptionService,
    private readonly traces: TraceService,
  ) {}

  async list() {
    const db = this.client();
    const [{ data: providers, error: providerError }, { data: defaults, error: defaultError }] = await Promise.all([
      db.from('model_providers').select('provider, available_models, selected_models').order('provider'),
      db.from('model_defaults').select('provider, model').eq('id', 1).maybeSingle(),
    ]);
    if (providerError || defaultError) throw new InternalServerErrorException('Could not load model settings. Apply models.sql and try again.');
    return {
      providers: (providers ?? []).map((provider) => ({
        provider: provider.provider,
        availableModels: provider.available_models ?? [],
        selectedModels: provider.selected_models ?? [],
        apiKeyConfigured: true,
      })),
      defaultModel: defaults?.provider && defaults?.model ? { provider: defaults.provider, model: defaults.model } : null,
    };
  }

  async validate(provider: ModelProviderName, apiKey: string) {
    const models = await this.fetchModels(provider, apiKey);
    if (!models.length) throw new BadRequestException('The provider returned no supported models for this key.');
    return { provider, models };
  }

  async save(provider: ModelProviderName, input: { apiKey?: string; selectedModels: string[] }) {
    const db = this.client();
    const selectedModels = [...new Set(input.selectedModels.map((model) => model.trim()).filter(Boolean))];
    if (!selectedModels.length) throw new BadRequestException('Select at least one model.');

    const { data: existing, error: existingError } = await db.from('model_providers')
      .select('api_key_encrypted, available_models').eq('provider', provider).maybeSingle();
    if (existingError) throw new InternalServerErrorException('Could not load the saved provider.');

    let apiKey = input.apiKey?.trim();
    let availableModels: string[];
    if (apiKey) {
      availableModels = await this.fetchModels(provider, apiKey);
      if (!availableModels.length) throw new BadRequestException('The provider returned no supported models for this key.');
    } else if (existing) {
      apiKey = this.encryption.decrypt(existing.api_key_encrypted);
      availableModels = await this.fetchModels(provider, apiKey);
    } else {
      throw new BadRequestException('Validate an API key before saving this provider.');
    }

    if (selectedModels.some((model) => !availableModels.includes(model))) {
      throw new BadRequestException('One or more selected models are not available for this provider key.');
    }
    const { error } = await db.from('model_providers').upsert({
      provider,
      api_key_encrypted: this.encryption.encrypt(apiKey),
      available_models: availableModels,
      selected_models: selectedModels,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'provider' });
    if (error) throw new InternalServerErrorException('Could not save the provider settings.');
    const { data: currentDefault, error: defaultLoadError } = await db.from('model_defaults')
      .select('provider, model').eq('id', 1).maybeSingle();
    if (defaultLoadError) throw new InternalServerErrorException('Provider was saved, but the default model could not be checked.');
    if (currentDefault?.provider === provider && !selectedModels.includes(currentDefault.model)) {
      const { error: clearError } = await db.from('model_defaults')
        .update({ provider: null, model: null, updated_at: new Date().toISOString() }).eq('id', 1);
      if (clearError) throw new InternalServerErrorException('Provider was saved, but its removed default model could not be cleared.');
    }
    return { provider, availableModels, selectedModels, apiKeyConfigured: true };
  }

  async setDefault(provider: ModelProviderName, model: string) {
    const db = this.client();
    const { data, error: loadError } = await db.from('model_providers').select('selected_models').eq('provider', provider).maybeSingle();
    if (loadError) throw new InternalServerErrorException('Could not load the selected provider.');
    if (!data?.selected_models?.includes(model)) throw new BadRequestException('Choose a model that is enabled for this provider.');
    const { error } = await db.from('model_defaults').upsert({ id: 1, provider, model, updated_at: new Date().toISOString() }, { onConflict: 'id' });
    if (error) throw new InternalServerErrorException('Could not save the default model.');
    return { provider, model };
  }

  async generateCareResponse(
    systemPrompt: string,
    userPrompt: string,
    traceContext?: { userId: string; conversationId: string; agentName?: string },
  ) {
    const startedAt = new Date().toISOString();
    const started = Date.now();
    let providerName: ModelProviderName | undefined;
    let selectedModel: string | undefined;
    try {
      const configured = await this.configuredModel();
      providerName = configured.provider;
      selectedModel = configured.model;
      const response = await configured.chat.invoke([
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ]);
      const content = this.messageText(response.content).trim();
      if (!content) throw new BadGatewayException('The configured model returned an empty response.');
      if (traceContext) await this.traces.record({
        userId: traceContext.userId, conversationId: traceContext.conversationId,
        eventType: 'llm_call', name: traceContext.agentName ?? 'generate_care_response', provider: providerName,
        model: selectedModel, status: 'success', request: { systemPrompt, userPrompt },
        response: { content }, startedAt, durationMs: Date.now() - started,
      });
      return { provider: configured.provider, model: configured.model, content };
    } catch (error) {
      if (traceContext) await this.traces.record({
        userId: traceContext.userId, conversationId: traceContext.conversationId,
        eventType: 'llm_call', name: traceContext.agentName ?? 'generate_care_response', provider: providerName,
        model: selectedModel, status: 'failed', request: { systemPrompt, userPrompt },
        error: error instanceof Error ? error.message : 'Model request failed.', startedAt, durationMs: Date.now() - started,
      });
      throw error;
    }
  }

  async invokeWithTools(
    messages: BaseMessage[],
    tools: StructuredToolInterface[],
    traceContext: { userId: string; conversationId: string; agentName: string },
  ) {
    const startedAt = new Date().toISOString();
    const started = Date.now();
    let providerName: ModelProviderName | undefined;
    let selectedModel: string | undefined;
    const request = { messages: messages.map((message) => ({ type: message.type, content: message.content })), tools: tools.map((item) => ({ name: item.name, description: item.description, schema: item.schema })) };
    try {
      const configured = await this.configuredModel();
      providerName = configured.provider;
      selectedModel = configured.model;
      const bindTools = configured.chat.bindTools;
      if (!bindTools) throw new ServiceUnavailableException('The selected model does not support LangChain tool calls.');
      const response = await bindTools.call(configured.chat, tools).invoke(messages);
      const result = { content: this.messageText(response.content), toolCalls: response.tool_calls ?? [] };
      await this.traces.record({
        userId: traceContext.userId, conversationId: traceContext.conversationId, eventType: 'llm_call', name: traceContext.agentName,
        provider: providerName, model: selectedModel, status: 'success', request, response: result, startedAt, durationMs: Date.now() - started,
      });
      return { provider: providerName, model: selectedModel, message: response };
    } catch (error) {
      await this.traces.record({
        userId: traceContext.userId, conversationId: traceContext.conversationId, eventType: 'llm_call', name: traceContext.agentName,
        provider: providerName, model: selectedModel, status: 'failed', request,
        error: error instanceof Error ? error.message : 'Model request failed.', startedAt, durationMs: Date.now() - started,
      });
      throw error;
    }
  }

  async remove(provider: ModelProviderName) {
    const db = this.client();
    const { error } = await db.from('model_providers').delete().eq('provider', provider);
    if (error) throw new InternalServerErrorException('Could not delete the provider.');
    const { data: current } = await db.from('model_defaults').select('provider').eq('id', 1).maybeSingle();
    if (current?.provider === provider) {
      const { error: clearError } = await db.from('model_defaults').update({ provider: null, model: null, updated_at: new Date().toISOString() }).eq('id', 1);
      if (clearError) throw new InternalServerErrorException('Provider was deleted, but the default model could not be cleared.');
    }
    return { ok: true };
  }

  private async fetchModels(provider: ModelProviderName, apiKey: string): Promise<string[]> {
    const url = provider === 'OpenAI'
      ? 'https://api.openai.com/v1/models'
      : provider === 'Anthropic'
        ? 'https://api.anthropic.com/v1/models?limit=1000'
        : 'https://generativelanguage.googleapis.com/v1beta/models';
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (provider === 'OpenAI') headers.Authorization = `Bearer ${apiKey}`;
    if (provider === 'Anthropic') {
      headers['x-api-key'] = apiKey;
      headers['anthropic-version'] = anthropicVersion;
    }
    if (provider === 'Google') headers['x-goog-api-key'] = apiKey;
    let response: Response;
    try {
      response = await fetch(url, { headers, signal: AbortSignal.timeout(12_000) });
    } catch (error) {
      const code = (error as { cause?: { code?: string } })?.cause?.code;
      if (code === 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY' || code === 'SELF_SIGNED_CERT_IN_CHAIN') {
        throw new BadGatewayException('TLS certificate verification failed. Configure HOST_CA_BUNDLE_PATH to include your organization’s trusted CA certificate, then recreate the backend container.');
      }
      throw new BadGatewayException(`Could not connect to ${provider}. Try again.`);
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new BadRequestException(`${provider} rejected this API key.`);
      throw new BadGatewayException(`${provider} could not return its model list (HTTP ${response.status}).`);
    }
    const payload = await response.json() as ModelResponse;
    const models = provider === 'Google'
      ? (payload.models ?? []).filter((model) => model.supportedGenerationMethods?.includes('generateContent')).map((model) => model.name?.replace(/^models\//, '') ?? '')
      : (payload.data ?? []).map((model) => model.id ?? '');
    return [...new Set(models.filter((model) => this.isChatModel(provider, model)))].sort((a, b) => a.localeCompare(b));
  }

  private async configuredModel(): Promise<{ provider: ModelProviderName; model: string; chat: BaseChatModel }> {
    const { data: selected, error: selectedError } = await this.client().from('model_defaults')
      .select('provider, model').eq('id', 1).maybeSingle();
    if (selectedError) throw new InternalServerErrorException('Could not load the default model.');
    if (!selected?.provider || !selected?.model || !MODEL_PROVIDERS.includes(selected.provider as ModelProviderName)) {
      throw new ServiceUnavailableException('An administrator must configure a default chat model first.');
    }
    const providerName = selected.provider as ModelProviderName;
    const { data: provider, error: providerError } = await this.client().from('model_providers')
      .select('api_key_encrypted').eq('provider', providerName).maybeSingle();
    if (providerError) throw new InternalServerErrorException('Could not load the configured model provider.');
    if (!provider?.api_key_encrypted) throw new ServiceUnavailableException('The default model provider has no saved API key.');
    const apiKey = this.encryption.decrypt(provider.api_key_encrypted);
    const model = selected.model as string;
    const chat = providerName === 'OpenAI'
      ? new ChatOpenAI({ apiKey, model, temperature: 0.2, maxTokens: 700 })
      : providerName === 'Anthropic'
        ? new ChatAnthropic({ apiKey, model, temperature: 0.2, maxTokens: 700 })
        : new ChatGoogleGenerativeAI({ apiKey, model, temperature: 0.2, maxOutputTokens: 700 });
    return { provider: providerName, model, chat };
  }

  private messageText(content: unknown): string {
    if (typeof content === 'string') return content;
    if (!Array.isArray(content)) return '';
    return content.map((part) => part && typeof part === 'object' && 'text' in part ? String((part as { text: unknown }).text) : '').join('');
  }

  private isChatModel(provider: ModelProviderName, model: string) {
    if (provider === 'OpenAI') return /^(gpt-|o[134](?:-|$)|chatgpt-)/i.test(model);
    if (provider === 'Anthropic') return /^claude-/i.test(model);
    return /^gemini-/i.test(model);
  }

  private client() {
    if (this.databaseClient) return this.databaseClient;
    const url = this.config.get<string>('SUPABASE_URL');
    const serviceRoleKey = this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !serviceRoleKey) throw new ServiceUnavailableException('Supabase database access is not configured.');
    this.databaseClient = createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    return this.databaseClient;
  }
}
