import { useMemo, useState } from 'react';
import { ArrowRight, Bot, ChevronDown, Wrench } from 'lucide-react';

export type TraceMessage = { id: string; role: 'user' | 'assistant'; content: string; metadata: Record<string, unknown> | null; created_at: string };
export type TraceEvent = {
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
};
type TraceTurn = { user: TraceMessage; assistant?: TraceMessage; events: TraceEvent[] };

export default function TraceTurnList({ messages, traces, className = '' }: { messages: TraceMessage[]; traces: TraceEvent[]; className?: string }) {
  const [openTurnId, setOpenTurnId] = useState<string | null>(null);
  const turns = useMemo<TraceTurn[]>(() => {
    const sortedMessages = [...messages].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    const users = sortedMessages.filter((message) => message.role === 'user');
    const assistants = sortedMessages.filter((message) => message.role === 'assistant');
    return users.map((user, index) => {
      const start = new Date(user.created_at).getTime();
      const nextStart = users[index + 1] ? new Date(users[index + 1].created_at).getTime() : Number.POSITIVE_INFINITY;
      const events = traces.filter((event) => {
        const at = new Date(event.started_at).getTime();
        return at >= start && at < nextStart;
      }).sort((a, b) => new Date(a.started_at).getTime() - new Date(b.started_at).getTime());
      const assistant = assistants.find((message) => {
        const at = new Date(message.created_at).getTime();
        return at >= start && at < nextStart;
      });
      return { user, assistant, events };
    });
  }, [messages, traces]);

  function label(event: TraceEvent) {
    if (event.event_type === 'tool_call') {
      if (event.name.startsWith('pinecone.')) return 'Pinecone search';
      if (event.name === 'find_doctors') return 'Doctor lookup';
      if (event.name === 'google_calendar.create_event') return 'Google Calendar';
      return event.name;
    }
    return event.name === 'supervisor' ? 'Supervisor' : event.name === 'appointment_scheduler' ? 'Appointment Scheduler' : event.name;
  }

  return <div className={`trace-timeline trace-turn-list ${className}`}>
    {turns.length === 0 ? <div className="trace-live-empty">No chat inputs yet. Send a message and its traces will appear here.</div> : turns.map((turn, index) => {
      const flow = turn.events.reduce<string[]>((items, event) => {
        const name = label(event);
        if (items[items.length - 1] !== name) items.push(name);
        return items;
      }, []);
      const isOpen = openTurnId === turn.user.id;
      return <article className={`trace-turn-card ${isOpen ? 'open' : ''}`} key={turn.user.id}>
        <button className="trace-turn-summary" type="button" aria-expanded={isOpen} onClick={() => setOpenTurnId(isOpen ? null : turn.user.id)}>
          <span className="trace-turn-number">{index + 1}</span><span className="trace-turn-summary-copy"><strong>{turn.user.content}</strong><small>{new Date(turn.user.created_at).toLocaleString()} · {turn.events.length} traced calls{turn.assistant ? ' · response received' : ' · waiting for response'}</small></span><ChevronDown className="trace-turn-chevron" size={15} />
          <span className="trace-flow">{flow.length ? flow.map((name, flowIndex) => <span className="trace-flow-step" key={`${name}-${flowIndex}`}>{flowIndex > 0 && <ArrowRight size={12} />}{name}</span>) : <span className="trace-flow-empty">Trace calls are still arriving</span>}</span>
        </button>
        {isOpen && <div className="trace-turn-content">
          {turn.events.map((event) => <article className={`trace-entry trace-call ${event.status}`} key={event.id}>
            <span className="trace-entry-icon">{event.event_type === 'tool_call' ? <Wrench size={14} /> : <Bot size={14} />}</span><div className="trace-entry-body"><div className="trace-entry-meta"><div className="trace-call-title"><span className={`trace-type-badge ${event.event_type}`}>{event.event_type === 'tool_call' ? 'TOOL CALL' : event.event_type === 'chain_call' ? 'AGENT STEP' : 'LLM CALL'}</span><strong>{event.event_type === 'llm_call' ? `${event.name} · ${event.provider ?? 'Model'} · ${event.model ?? ''}` : event.name}</strong></div><time>{new Date(event.started_at).toLocaleTimeString()} · {event.duration_ms} ms · {event.status}</time></div>
              <TracePayloadTabs request={event.request} response={event.response} />
              {event.error_message && <div className="trace-error trace-error-payload">{event.error_message}</div>}
            </div>
          </article>)}
          {turn.assistant && <article className="trace-turn-message trace-turn-response"><span className="eyebrow">CARE DESK RESPONSE</span><p>{turn.assistant.content}</p></article>}
        </div>}
      </article>;
    })}
  </div>;
}

function TracePayloadTabs({ request, response }: { request: unknown; response: unknown }) {
  const [tab, setTab] = useState<'request' | 'response'>('request');
  const value = tab === 'request' ? request : response;
  return <section className="trace-payload-card">
    <div className="trace-payload-tabs" role="tablist" aria-label="Trace payload">
      <button type="button" role="tab" aria-selected={tab === 'request'} className={tab === 'request' ? 'active' : ''} onClick={() => setTab('request')}>Request</button>
      <button type="button" role="tab" aria-selected={tab === 'response'} className={tab === 'response' ? 'active' : ''} onClick={() => setTab('response')}>Response</button>
    </div>
    {value === null || value === undefined ? <p className="trace-no-payload">No {tab.toLowerCase()} payload recorded.</p> : <pre role="tabpanel">{formatJson(value)}</pre>}
  </section>;
}

function formatJson(value: unknown) {
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value, null, 2); } catch { return String(value); }
}
