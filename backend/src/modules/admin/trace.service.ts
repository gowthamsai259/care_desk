import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AgentAddress, Client as LangSmithClient, RunTree } from 'langsmith';

export type TraceEventInput = {
  conversationId: string;
  userId: string;
  eventType: 'llm_call' | 'tool_call';
  name: string;
  provider?: string;
  model?: string;
  status: 'success' | 'failed';
  request?: unknown;
  response?: unknown;
  error?: string;
  startedAt: string;
  durationMs: number;
};

@Injectable()
export class TraceService {
  private readonly logger = new Logger(TraceService.name);
  private databaseClient: SupabaseClient | null = null;
  private langSmithClient: LangSmithClient | null = null;

  constructor(private readonly config: ConfigService) {}

  async record(input: TraceEventInput) {
    if (!this.isLangSmithConfigured()) return;
    try {
      const run = new RunTree({
        name: input.name,
        run_type: input.eventType === 'llm_call' ? 'llm' : 'tool',
        address: this.agentAddress(),
        client: this.langSmith(),
        start_time: input.startedAt,
        inputs: this.asPayload(this.sanitize(input.request ?? null)),
        metadata: {
          care_desk_session_id: input.conversationId,
          care_desk_user_id: input.userId,
          care_desk_event_type: input.eventType,
          provider: input.provider ?? null,
          model: input.model ?? null,
          duration_ms: Math.max(0, Math.round(input.durationMs)),
        },
        tags: ['care-desk', input.eventType],
      });
      await run.postRun();
      await run.end(
        input.response === undefined ? undefined : this.asPayload(this.sanitize(input.response)),
        input.error ? this.sanitizeText(input.error) : undefined,
        Date.now(),
        { status: input.status },
      );
      await run.patchRun();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      this.logger.error(`Could not send trace to LangSmith (${input.eventType}/${input.name}): ${message}`);
    }
  }

  async listSessions(limit = 100) {
    const db = this.client();
    const { data: conversations, error } = await db.from('conversations')
      .select('id, user_id, title, created_at, updated_at')
      .order('updated_at', { ascending: false }).limit(Math.min(Math.max(limit, 1), 200));
    if (error) throw new ServiceUnavailableException('Could not load trace sessions from Supabase.');
    const rows = conversations ?? [];
    if (!rows.length) return [];
    const userIds = [...new Set(rows.map((row) => row.user_id as string))];
    const conversationIds = rows.map((row) => row.id as string);
    const [userResult, messageResult] = await Promise.all([
      db.from('app_users').select('id, email, full_name').in('id', userIds),
      db.from('messages').select('conversation_id, role').in('conversation_id', conversationIds),
    ]);
    if (userResult.error || messageResult.error) throw new ServiceUnavailableException('Could not load trace session details.');
    const users = userResult.data;
    const messages = messageResult.data;
    const userById = new Map((users ?? []).map((user) => [user.id, user]));
    const messageCounts = this.countBy(messages ?? [], 'conversation_id');
    return rows.map((row) => ({
      ...row,
      sessionId: row.id,
      user: userById.get(row.user_id) ?? null,
      messageCount: messageCounts.get(row.id) ?? 0,
    }));
  }

  async getSession(conversationId: string) {
    const db = this.client();
    const { data: conversation, error } = await db.from('conversations')
      .select('id, user_id, title, created_at, updated_at').eq('id', conversationId).maybeSingle();
    if (error) throw new ServiceUnavailableException('Could not load this trace session.');
    if (!conversation) return null;
    const [{ data: user }, { data: messages, error: messageError }] = await Promise.all([
      db.from('app_users').select('id, email, full_name').eq('id', conversation.user_id).maybeSingle(),
      db.from('messages').select('id, role, content, metadata, created_at').eq('conversation_id', conversationId).order('created_at', { ascending: true }),
    ]);
    if (messageError) throw new ServiceUnavailableException('Could not load this conversation from Supabase.');
    const configured = this.isLangSmithConfigured();
    const traces = configured ? await this.getLangSmithRuns(conversation.id, conversation.created_at) : [];
    return { ...conversation, sessionId: conversation.id, user, messages: messages ?? [], traces, langSmithConfigured: configured };
  }

  private async getLangSmithRuns(conversationId: string, createdAt: string) {
    if (!this.isLangSmithConfigured()) return [];
    try {
      const project = await this.langSmith().sessions.resolve({
        kind: 'AGENT',
        id: this.agentId(),
        environment: this.agentEnvironment().toUpperCase() as 'LOCAL' | 'DEVELOPMENT' | 'STAGING' | 'PRODUCTION',
      });
      const runs = [];
      for await (const run of this.langSmith().runs.queryV2({
        project_ids: [project.session_id],
        min_start_time: new Date(createdAt).toISOString(),
        filter: `metadata.care_desk_session_id:${conversationId}`,
        selects: ['ID', 'NAME', 'RUN_TYPE', 'STATUS', 'START_TIME', 'END_TIME', 'LATENCY_SECONDS', 'ERROR', 'INPUTS', 'OUTPUTS', 'METADATA', 'EXTRA', 'PARENT_RUN_IDS', 'TRACE_ID'],
      })) {
        const metadata = (run.metadata ?? run.extra?.metadata) as Record<string, unknown> | undefined;
        if (metadata?.care_desk_session_id !== conversationId) continue;
        const eventType = metadata?.care_desk_event_type;
        const runType = String(run.run_type ?? '').toLowerCase();
        const start = run.start_time ?? null;
        const end = run.end_time ?? null;
        const status = String(run.status ?? '').toLowerCase();
        runs.push({
          id: run.id,
          session_id: conversationId,
          event_type: eventType === 'tool_call' || runType === 'tool' ? 'tool_call' : runType === 'llm' ? 'llm_call' : 'chain_call',
          name: run.name,
          provider: typeof metadata?.provider === 'string' ? metadata.provider : null,
          model: typeof metadata?.model === 'string' ? metadata.model : null,
          status: run.error || status === 'error' ? 'failed' : 'success',
          request: this.sanitize(run.inputs ?? null),
          response: this.sanitize(run.outputs ?? null),
          error_message: run.error ? this.sanitizeText(run.error) : null,
          started_at: start,
          duration_ms: start && end ? Math.max(0, new Date(end).getTime() - new Date(start).getTime()) : Math.max(0, Math.round(Number(run.latency_seconds ?? metadata?.duration_ms ?? 0) * (run.latency_seconds ? 1000 : 1))),
          parent_run_id: run.parent_run_ids?.at(-1) ?? null,
          trace_id: run.trace_id ?? null,
        });
      }
      return runs;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      this.logger.error(`Could not load LangSmith runs for session ${conversationId}: ${message}`);
      const forbidden = /\b403\b|forbidden/i.test(message);
      throw new ServiceUnavailableException(forbidden
        ? 'LangSmith returned 403 Forbidden. Check that the API key can access this workspace and read trace runs.'
        : 'Could not load this session from LangSmith. Check the API key, agent ID, environment, and workspace settings.');
    }
  }

  isLangSmithConfigured() {
    return Boolean(this.config.get<string>('LANGSMITH_API_KEY') && this.config.get<string>('LANGSMITH_AGENT_ID') && this.config.get<string>('LANGSMITH_AGENT_ENVIRONMENT'));
  }

  private langSmith() {
    if (this.langSmithClient) return this.langSmithClient;
    this.langSmithClient = new LangSmithClient({
      apiKey: this.config.get<string>('LANGSMITH_API_KEY'),
      apiUrl: this.config.get<string>('LANGSMITH_ENDPOINT') || undefined,
      workspaceId: this.config.get<string>('LANGSMITH_WORKSPACE_ID') || undefined,
    });
    return this.langSmithClient;
  }

  private agentId() {
    return this.config.get<string>('LANGSMITH_AGENT_ID') ?? '';
  }

  private agentEnvironment() {
    return this.config.get<string>('LANGSMITH_AGENT_ENVIRONMENT') ?? 'local';
  }

  private agentAddress() {
    return new AgentAddress(this.agentId(), this.agentEnvironment());
  }

  private asPayload(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : { value };
  }

  private countBy(rows: Array<Record<string, unknown>>, key: string) {
    const result = new Map<string, number>();
    for (const row of rows) {
      const id = row[key];
      if (typeof id === 'string') result.set(id, (result.get(id) ?? 0) + 1);
    }
    return result;
  }

  private sanitize(value: unknown): unknown {
    if (typeof value === 'string') return this.sanitizeText(value);
    if (Array.isArray(value)) return value.map((item) => this.sanitize(item));
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, item]) =>
        [key, /api.?key|authorization|access.?token|password|secret/i.test(key) ? '[REDACTED]' : this.sanitize(item)],
      ));
    }
    return value;
  }

  private sanitizeText(value: string) {
    return value
      .replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g, '[REDACTED_API_KEY]')
      .replace(/\bAIza[A-Za-z0-9_-]{20,}\b/g, '[REDACTED_API_KEY]')
      .replace(/\bBearer\s+\S+/gi, 'Bearer [REDACTED]');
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
