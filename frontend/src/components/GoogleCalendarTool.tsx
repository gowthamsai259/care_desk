import { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, CalendarDays, Check, ExternalLink, LoaderCircle, RefreshCw, ShieldCheck, Unplug } from 'lucide-react';

type Status = { configured: boolean; connected: boolean; calendarId: string | null; tokenExpiresAt: string | null };
type CalendarInfo = { id: string; summary: string; timeZone?: string };
type ToolInfo = { name: string; description: string };

export default function GoogleCalendarTool({ apiBaseUrl, sessionToken }: { apiBaseUrl: string; sessionToken: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [calendars, setCalendars] = useState<CalendarInfo[]>([]);
  const [tools, setTools] = useState<ToolInfo[]>([]);
  const [selectedCalendar, setSelectedCalendar] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const authHeaders = { Authorization: `Bearer ${sessionToken}`, 'Content-Type': 'application/json' };

  const loadStatus = useCallback(async () => {
    const response = await fetch(`${apiBaseUrl}/admin/tools/google-calendar/status`, { headers: authHeaders });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.message || 'Could not load Calendar connection status.');
    setStatus(payload);
    setSelectedCalendar(payload.calendarId ?? '');
  }, [apiBaseUrl, sessionToken]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const callback = params.get('googleCalendar');
    if (callback) {
      setNotice(callback === 'connected' ? 'Google Calendar connected. Test the connection to load calendars and tools.' : 'Google Calendar connection did not complete. Check the OAuth settings and try again.');
      params.delete('googleCalendar');
      const next = `${window.location.pathname}${params.size ? `?${params}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', next);
    }
    loadStatus().catch((e) => setError(e instanceof Error ? e.message : 'Could not load Calendar status.'));
  }, [loadStatus]);

  async function connect() {
    setError(''); setBusy(true);
    try {
      const response = await fetch(`${apiBaseUrl}/admin/tools/google-calendar/connect`, { headers: authHeaders });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.url) throw new Error(payload.message || 'Could not start Google authorization.');
      window.location.assign(payload.url);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not start Google authorization.'); setBusy(false); }
  }

  async function testConnection() {
    setError(''); setNotice(''); setBusy(true);
    try {
      const response = await fetch(`${apiBaseUrl}/admin/tools/google-calendar/test`, { method: 'POST', headers: authHeaders });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Calendar connection test failed.');
      setCalendars(payload.calendars ?? []); setTools(payload.tools ?? []);
      setNotice(`Connected. Found ${payload.calendars?.length ?? 0} calendar(s) and ${payload.tools?.length ?? 0} MCP tools.`);
      await loadStatus();
    } catch (e) { setError(e instanceof Error ? e.message : 'Calendar connection test failed.'); }
    finally { setBusy(false); }
  }

  async function saveCalendar() {
    setError(''); setNotice(''); setBusy(true);
    try {
      const response = await fetch(`${apiBaseUrl}/admin/tools/google-calendar/calendar`, { method: 'PUT', headers: authHeaders, body: JSON.stringify({ calendarId: selectedCalendar }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Could not save the doctor calendar.');
      setNotice('Doctor calendar saved for scheduling.');
      await loadStatus();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save the doctor calendar.'); }
    finally { setBusy(false); }
  }

  async function disconnect() {
    if (!window.confirm('Disconnect Google Calendar from Care Desk?')) return;
    setError(''); setNotice(''); setBusy(true);
    try {
      const response = await fetch(`${apiBaseUrl}/admin/tools/google-calendar/connection`, { method: 'DELETE', headers: authHeaders });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Could not disconnect Google Calendar.');
      setCalendars([]); setTools([]); await loadStatus(); setNotice('Google Calendar disconnected.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not disconnect Google Calendar.'); }
    finally { setBusy(false); }
  }

  return <div className="admin-page">
    <div className="admin-heading"><span className="eyebrow">CONNECTED SERVICES</span><h1>Tools &amp; calendars</h1><p>Connect Google Calendar to Care Desk’s built-in MCP tool.</p></div>
    <section className="panel google-calendar-panel">
      <div className="google-calendar-heading"><span className="google-calendar-icon"><CalendarDays size={19} /></span><div><h2>Google Calendar MCP</h2><p>Protected Care Desk backend endpoint</p></div><span className={`status-pill ${status?.connected ? 'connected' : 'inactive'}`}>{status?.connected ? 'Connected' : 'Not connected'}</span></div>
      <div className="security-callout"><ShieldCheck size={17} /><p><strong>Permission and booking control</strong><br />Care Desk stores Google tokens encrypted on the backend. This setup lists calendars and tools. Appointment changes stay disabled until a patient confirms the booking.</p></div>
      {error && <p className="google-calendar-message error" role="alert">{error}</p>}
      {notice && <p className="google-calendar-message success" role="status"><Check size={15} />{notice}</p>}
      {!status?.connected ? <button className="primary-button" disabled={busy || !status?.configured} onClick={connect}>{busy ? <LoaderCircle className="spin" size={16} /> : <ExternalLink size={15} />}Connect Google Calendar <ArrowUpRight size={15} /></button> : <div className="google-calendar-actions"><button className="primary-button" disabled={busy} onClick={testConnection}>{busy ? <LoaderCircle className="spin" size={16} /> : <RefreshCw size={15} />}Test connection</button><button className="secondary-button" disabled={busy} onClick={disconnect}><Unplug size={15} />Disconnect</button></div>}
      {!status?.configured && <p className="panel-copy">Add GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET to the backend environment to enable connection.</p>}
      {calendars.length > 0 && <div className="google-calendar-picker"><label className="field-label" htmlFor="doctor-calendar">Doctor calendar used for scheduling</label><div className="google-calendar-picker-row"><select id="doctor-calendar" value={selectedCalendar} onChange={(event) => setSelectedCalendar(event.target.value)}>{calendars.map((calendar) => <option key={calendar.id} value={calendar.id}>{calendar.summary}{calendar.timeZone ? ` · ${calendar.timeZone}` : ''}</option>)}</select><button className="primary-button" disabled={busy || !selectedCalendar || selectedCalendar === status?.calendarId} onClick={saveCalendar}>Save calendar <Check size={15} /></button></div></div>}
    </section>
    {tools.length > 0 && <section className="panel google-tool-list"><div className="panel-title"><span><WrenchIcon /></span><h2>Available MCP tools</h2><small>{tools.length} discovered</small></div>{tools.map((tool) => <div className="google-tool-row" key={tool.name}><div><strong>{tool.name}</strong><p>{tool.description || 'No description provided.'}</p></div><span className="status-pill inactive">Available</span></div>)}</section>}
    <p className="google-calendar-docs">MCP request endpoint: <code>/api/admin/tools/google-calendar/mcp</code>. <a href="https://developers.google.com/calendar/api/v3/reference" target="_blank" rel="noreferrer">Google Calendar API reference <ArrowUpRight size={12} /></a></p>
  </div>;
}

function WrenchIcon() { return <CalendarDays size={16} />; }
