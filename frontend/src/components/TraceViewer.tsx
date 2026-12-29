import { useEffect, useMemo, useState } from 'react';
import { Activity, AlertCircle, Clock3, Download, LoaderCircle, MessageSquare, RefreshCw, Search, UserRound } from 'lucide-react';
import TraceTurnList, { type TraceEvent, type TraceMessage } from './TraceTurnList';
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

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    const refreshSelectedSession = async () => {
      try {
        const response = await fetch(`${apiBaseUrl}/admin/traces/sessions/${selectedId}`, { headers: { Authorization: `Bearer ${sessionToken}` } });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message ?? 'Could not refresh this trace session.');
        if (active) setDetail(data as TraceDetail);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not refresh this trace session.');
      }
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshSelectedSession();
    }, 10_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [apiBaseUrl, sessionToken, selectedId]);

  const filteredSessions = useMemo(() => {
    const query = filter.trim().toLowerCase();
    return sessions.filter((item) => !query || `${item.user?.email ?? ''} ${item.user?.full_name ?? ''} ${item.title}`.toLowerCase().includes(query));
  }, [sessions, filter]);
  function downloadTrace() {
    if (!detail) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      source: 'Care Desk admin traces',
      session: {
        id: detail.id,
        sessionId: detail.sessionId,
        user: detail.user,
        title: detail.title,
        created_at: detail.created_at,
        updated_at: detail.updated_at,
      },
      langSmithConfigured: detail.langSmithConfigured,
      messages: detail.messages,
      traces: detail.traces,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `care-desk-trace-${detail.sessionId}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return <div className="admin-page trace-page">
    <div className="trace-heading"><div><span className="eyebrow">OBSERVABILITY</span><h1>Conversation traces</h1><p>Review each patient input and the agents, model calls, and tools it passed through.</p></div><div className="trace-refresh-actions"><span className="trace-live-label"><i /> Live · checks every 10 seconds</span><button className="ghost-button" onClick={() => setRefreshKey((key) => key + 1)}><RefreshCw size={14} /> Refresh</button></div></div>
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
          <div className="trace-detail-header"><div><span className="eyebrow">SESSION ID</span><h2>{detail.sessionId}</h2><p>{detail.user?.email ?? 'Unknown account'} · {detail.user?.full_name} · Started {new Date(detail.created_at).toLocaleString()}</p></div><div className="trace-header-actions"><div className="trace-session-stats"><span><MessageSquare size={14} /> {detail.messages.length} messages</span><span><Activity size={14} /> {detail.traces.length} calls</span></div><button className="ghost-button trace-download-button" onClick={downloadTrace}><Download size={14} /> Download JSON</button></div></div>
          {error && <div className="trace-error"><AlertCircle size={15} />{error}</div>}
          {!detail.langSmithConfigured && <div className="trace-no-events"><AlertCircle size={15} /><span>LangSmith needs an API key, registered agent ID, and agent environment in the backend environment. Restart the backend after setting them.</span></div>}
          {detail.langSmithConfigured && detail.traces.length === 0 && <div className="trace-no-events"><AlertCircle size={15} /><span>No LangSmith runs are linked to this session yet. New graph, model, and tool calls will appear here after tracing is enabled.</span></div>}
          <TraceTurnList messages={detail.messages} traces={detail.traces} />
        </> : <div className="trace-empty"><Activity size={25} /><h2>Could not load this session</h2><p>Check the database migration and try refreshing.</p></div>}
      </section>
    </div>
    {error && !detail && <div className="trace-error trace-page-error"><AlertCircle size={15} />{error}</div>}
    <p className="trace-privacy-note"><Clock3 size={13} /> Trace request and response bodies can contain patient information. Access is limited to admin accounts.</p>
  </div>;
}

