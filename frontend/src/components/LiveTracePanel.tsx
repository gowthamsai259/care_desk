import { useEffect, useState } from 'react';
import { Activity, AlertCircle, LoaderCircle, X } from 'lucide-react';
import TraceTurnList, { type TraceEvent, type TraceMessage } from './TraceTurnList';
import './TraceViewer.css';

type LiveTraceDetail = { messages: TraceMessage[]; traces: TraceEvent[]; langSmithConfigured: boolean };

export default function LiveTracePanel({ open, sessionId, apiBaseUrl, sessionToken, onClose }: {
  open: boolean;
  sessionId: string | null;
  apiBaseUrl: string;
  sessionToken: string;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<LiveTraceDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !sessionId) { setDetail(null); setError(''); return; }
    let active = true;
    let timer = 0;
    const load = async () => {
      try {
        const response = await fetch(`${apiBaseUrl}/admin/traces/sessions/${sessionId}`, { headers: { Authorization: `Bearer ${sessionToken}` } });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message ?? 'Could not load live traces.');
        if (active) { setDetail(data as LiveTraceDetail); setError(''); }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load live traces.');
      } finally {
        if (active) timer = window.setTimeout(() => {
          if (document.visibilityState === 'visible') void load();
          else timer = window.setTimeout(() => { void load(); }, 3000);
        }, 3000);
      }
    };
    setLoading(true);
    void load().finally(() => { if (active) setLoading(false); });
    return () => { active = false; window.clearTimeout(timer); };
  }, [open, sessionId, apiBaseUrl, sessionToken]);

  if (!open) return null;
  return <div className="trace-live-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <aside className="trace-live-drawer" role="dialog" aria-modal="true" aria-label="Live conversation traces">
      <header className="trace-live-header"><div><span className="eyebrow">LANGSMITH · LIVE</span><h2><Activity size={16} /> Traces</h2>{sessionId ? <code>{sessionId}</code> : <small>Start a conversation to see its traces.</small>}</div><button className="trace-live-close" aria-label="Close traces" onClick={onClose}><X size={17} /></button></header>
      {!sessionId ? <div className="trace-live-empty">Send a chat message to start a traced session.</div> : !detail && loading ? <div className="trace-state"><LoaderCircle className="spin" size={17} /> Loading LangSmith runs…</div> : <>
        {error && <div className="trace-error trace-live-error"><AlertCircle size={14} />{error}</div>}
        {detail && !detail.langSmithConfigured && <div className="trace-no-events"><AlertCircle size={14} /><span>LangSmith tracing is not configured on the backend.</span></div>}
        <div className="trace-live-summary"><span><strong>{detail?.messages.filter((message) => message.role === 'user').length ?? 0}</strong> inputs</span><span><strong>{detail?.traces.length ?? 0}</strong> calls</span><span className="trace-live-pulse"><i /> Refreshing every 3 seconds</span></div>
        <TraceTurnList messages={detail?.messages ?? []} traces={detail?.traces ?? []} className="trace-live-turn-list" />
      </>}
    </aside>
  </div>;
}
