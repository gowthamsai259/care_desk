import { useEffect, useMemo, useState } from 'react';
import { Activity, AlertCircle, Bot, Clock3, LoaderCircle, MessageSquare, RefreshCw, Search, UserRound, Wrench } from 'lucide-react';
import './TraceViewer.css';

type TraceSession = {
  id: string;
  sessionId: string;
  user_id: string;
  title: string;
  created_at: string;
  updated_at: string;
  user: { email: string; full_name: string } | null;
  messageCount: number;
};
type TraceMessage = { id: string; role: 'user' | 'assistant'; content: string; metadata: Record<string, unknown> | null; created_at: string };
type TraceEvent = {
  id: string;
  session_id: string;
  event_type: 'llm_call' | 'tool_call' | 'chain_call';
  name: string;
  provider: string | null;
  model: string | null;
  status: 'success' | 'failed';
  request: unknown;
  response: unknown;
  error_message: string | null;
  started_at: string;
  duration_ms: number;
  parent_run_id?: string | null;
  trace_id?: string | null;
};
type TraceDetail = TraceSession & { messages: TraceMessage[]; traces: TraceEvent[]; langSmithConfigured: boolean };

export default function TraceViewer({ apiBaseUrl, sessionToken }: { apiBaseUrl: string; sessionToken: string }) {
  const [sessions, setSessions] = useState<TraceSession[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState<TraceDetail | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  async function loadSessions() {
    setLoadingList(true); setError('');
    try {
      const response = await fetch(`${apiBaseUrl}/admin/traces/sessions`, { headers: { Authorization: `Bearer ${sessionToken}` } });
      const data = await response.json().catch(() => []);
      if (!response.ok) throw new Error(data.message ?? 'Could not load trace sessions.');
      setSessions(data);
      setSelectedId((current) => current || data[0]?.id || '');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load trace sessions.'); }
    finally { setLoadingList(false); }
  }

  useEffect(() => { void loadSessions(); }, [apiBaseUrl, sessionToken, refreshKey]);
  useEffect(() => {
    if (!selectedId) { setDetail(null); return; }
    let active = true;
    setLoadingDetail(true); setError('');
    fetch(`${apiBaseUrl}/admin/traces/sessions/${selectedId}`, { headers: { Authorization: `Bearer ${sessionToken}` } })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message ?? 'Could not load this trace session.');
        return data as TraceDetail;
      })
      .then((data) => { if (active) setDetail(data); })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load this trace session.'); })
      .finally(() => { if (active) setLoadingDetail(false); });
    return () => { active = false; };
  }, [apiBaseUrl, sessionToken, selectedId, refreshKey]);

  const filteredSessions = useMemo(() => {
    const query = filter.trim().toLowerCase();
    return sessions.filter((item) => !query || `${item.user?.email ?? ''} ${item.user?.full_name ?? ''} ${item.title}`.toLowerCase().includes(query));
  }, [sessions, filter]);
  const timeline = useMemo(() => [
    ...(detail?.messages ?? []).map((item) => ({ type: 'message' as const, at: item.created_at, item })),
    ...(detail?.traces ?? []).map((item) => ({ type: 'trace' as const, at: item.started_at, item })),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()), [detail]);

  return <div className="admin-page trace-page">
    <div className="trace-heading"><div><span className="eyebrow">OBSERVABILITY</span><h1>Conversation traces</h1><p>Review chat sessions, model requests, and retrieval tool results.</p></div><button className="ghost-button" onClick={() => setRefreshKey((key) => key + 1)}><RefreshCw size={14} /> Refresh</button></div>
    <div className="trace-workspace">
      <aside className="trace-sessions panel">
        <div className="trace-list-heading"><div><strong>Sessions</strong><span>{sessions.length} conversations</span></div></div>
        <label className="trace-search"><Search size={14} /><input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Search email or conversation" /></label>
        {loadingList ? <div className="trace-state"><LoaderCircle className="spin" size={18} /> Loading sessions…</div> : filteredSessions.length === 0 ? <div className="trace-state">No conversations found.</div> : <div className="trace-session-list">{filteredSessions.map((item) => <button key={item.id} className={`trace-session ${selectedId === item.id ? 'selected' : ''}`} onClick={() => setSelectedId(item.id)}>
          <span className="trace-user-icon"><UserRound size={15} /></span><span className="trace-session-copy"><strong>{item.user?.email ?? 'Unknown account'}</strong><small>{item.title || 'Care conversation'}</small><small className="trace-id-text">Session · {item.sessionId}</small><small>{new Date(item.updated_at).toLocaleString()}</small></span><span className="trace-count">{item.messageCount} messages</span>
        </button>)}</div>}
      </aside>
      <section className="trace-detail panel">
        {!selectedId && !loadingList ? <div className="trace-empty"><Activity size={25} /><h2>No chat sessions yet</h2><p>Chats from signed-in users will appear here.</p></div> : loadingDetail && !detail ? <div className="trace-state"><LoaderCircle className="spin" size={18} /> Loading conversation…</div> : detail ? <>
          <div className="trace-detail-header"><div><span className="eyebrow">SESSION ID</span><h2>{detail.sessionId}</h2><p>{detail.user?.email ?? 'Unknown account'} · {detail.user?.full_name} · Started {new Date(detail.created_at).toLocaleString()}</p></div><div className="trace-session-stats"><span><MessageSquare size={14} /> {detail.messages.length} messages</span><span><Activity size={14} /> {detail.traces.length} calls</span></div></div>
          {error && <div className="trace-error"><AlertCircle size={15} />{error}</div>}
          {!detail.langSmithConfigured && <div className="trace-no-events"><AlertCircle size={15} /><span>LangSmith needs an API key, registered agent ID, and agent environment in the backend environment. Restart the backend after setting them.</span></div>}
          {detail.langSmithConfigured && detail.traces.length === 0 && <div className="trace-no-events"><AlertCircle size={15} /><span>No LangSmith runs are linked to this session yet. New graph, model, and tool calls will appear here after tracing is enabled.</span></div>}
          <div className="trace-timeline">{timeline.map((entry) => entry.type === 'message' ? <article className={`trace-entry trace-message ${entry.item.role}`} key={`message-${entry.item.id}`}>
            <span className="trace-entry-icon">{entry.item.role === 'user' ? <UserRound size={14} /> : <Bot size={14} />}</span><div className="trace-entry-body"><div className="trace-entry-meta"><strong>{entry.item.role === 'user' ? detail.user?.email ?? 'Patient' : 'Care Desk'}</strong><time>{new Date(entry.at).toLocaleString()}</time></div><p>{entry.item.content}</p></div>
          </article> : <article className={`trace-entry trace-call ${entry.item.status}`} key={`trace-${entry.item.id}`} data-session-id={entry.item.session_id}>
            <span className="trace-entry-icon">{entry.item.event_type === 'tool_call' ? <Wrench size={14} /> : <Bot size={14} />}</span><div className="trace-entry-body"><div className="trace-entry-meta"><div className="trace-call-title"><span className={`trace-type-badge ${entry.item.event_type}`}>{entry.item.event_type === 'tool_call' ? 'TOOL CALL' : entry.item.event_type === 'chain_call' ? 'AGENT STEP' : 'LLM CALL'}</span><strong>{entry.item.event_type === 'llm_call' ? `${entry.item.name} · ${entry.item.provider ?? 'Model'} · ${entry.item.model ?? ''}` : entry.item.name}</strong></div><time>{new Date(entry.at).toLocaleString()} · {entry.item.duration_ms} ms · {entry.item.status}</time></div><small className="trace-session-event-id">Session ID · {entry.item.session_id}</small>
              <div className="trace-payload-grid"><PayloadPanel title="Request sent" value={entry.item.request} /><PayloadPanel title="Response received" value={entry.item.response} /></div>
              {entry.item.error_message && <div className="trace-error trace-error-payload"><AlertCircle size={14} />{entry.item.error_message}</div>}
            </div>
          </article>)}</div>
        </> : <div className="trace-empty"><Activity size={25} /><h2>Could not load this session</h2><p>Check the database migration and try refreshing.</p></div>}
      </section>
    </div>
    {error && !detail && <div className="trace-error trace-page-error"><AlertCircle size={15} />{error}</div>}
    <p className="trace-privacy-note"><Clock3 size={13} /> Trace request and response bodies can contain patient information. Access is limited to admin accounts.</p>
  </div>;
}

function formatJson(value: unknown) {
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value, null, 2); } catch { return String(value); }
}

function PayloadPanel({ title, value }: { title: string; value: unknown }) {
  return <section className="trace-payload-card"><h3>{title}</h3>{value === null || value === undefined ? <p className="trace-no-payload">No payload recorded.</p> : <pre>{formatJson(value)}</pre>}</section>;
}
