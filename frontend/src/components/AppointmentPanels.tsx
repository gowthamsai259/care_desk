import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Clock3, Stethoscope, X } from 'lucide-react';

export type AppointmentSlot = { start: string; end: string; label: string };
export type DoctorAvailability = { id: string; name: string; specialty: string; department: string; slots: AppointmentSlot[] };
export type AppointmentAvailability = { date: string; timeZone: string; doctors: DoctorAvailability[]; error?: string };
export type AppointmentChoice = { doctor: DoctorAvailability; slot: AppointmentSlot };

function todayInIndia() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${value('year')}-${value('month')}-${value('day')}`;
}

export function bookableDates() {
  const first = todayInIndia();
  const [year, month, day] = first.split('-').map(Number);
  return Array.from({ length: 7 }, (_, index) => new Date(Date.UTC(year, month - 1, day + index)).toISOString().slice(0, 10));
}

function dateLabel(date: string) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${date}T12:00:00+05:30`));
}

export function AppointmentPicker({ availability, apiBaseUrl, token, onChoose }: { availability: AppointmentAvailability; apiBaseUrl: string; token: string; onChoose: (choice: AppointmentChoice) => void }) {
  const [activeDoctor, setActiveDoctor] = useState<string | null>(null);
  const [date, setDate] = useState(availability.date);
  const [visibleAvailability, setVisibleAvailability] = useState(availability);
  const [loading, setLoading] = useState(false);
  const dates = useMemo(() => bookableDates(), []);
  const doctorsWithSlots = visibleAvailability.doctors.filter((doctor) => doctor.slots.length > 0);
  useEffect(() => {
    if (date === availability.date) { setVisibleAvailability(availability); return; }
    let alive = true;
    setLoading(true);
    fetch(`${apiBaseUrl}/appointments/availability?date=${encodeURIComponent(date)}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => { const value = await response.json(); if (!response.ok) throw new Error('Could not load appointments for this date.'); return value as AppointmentAvailability; })
      .then((value) => { if (alive) setVisibleAvailability(value); })
      .catch(() => { if (alive) setVisibleAvailability({ date, timeZone: 'Asia/Kolkata', doctors: [], error: 'Calendar availability is temporarily unavailable.' }); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [availability, apiBaseUrl, date, token]);
  useEffect(() => setActiveDoctor(doctorsWithSlots[0]?.id ?? null), [visibleAvailability.date, visibleAvailability.doctors.length]);
  return <section className="chat-appointment-picker" aria-label="Available doctor appointments">
    <div className="appointment-picker-heading"><CalendarDays size={16} /><div><strong>Choose a doctor and time</strong><small>Available appointments · India time</small></div></div>
    <label className="appointment-picker-date">Appointment date<select value={date} onChange={(event) => setDate(event.target.value)}>{dates.map((item) => <option key={item} value={item}>{dateLabel(item)}</option>)}</select></label>
    {loading ? <p className="appointment-empty">Checking available times…</p> : visibleAvailability.error ? <p className="appointment-inline-error">Calendar availability is temporarily unavailable. Please try again shortly.</p> : doctorsWithSlots.length === 0 ? <p className="appointment-empty">No appointments are open on this date. Try another day in the next week.</p> : <>
      <div className="appointment-doctor-list">{doctorsWithSlots.map((doctor) => <button key={doctor.id} className={activeDoctor === doctor.id ? 'selected' : ''} onMouseEnter={() => setActiveDoctor(doctor.id)} onFocus={() => setActiveDoctor(doctor.id)} onClick={() => setActiveDoctor(doctor.id)}><span className="appointment-doctor-avatar"><Stethoscope size={15} /></span><span><strong>{doctor.name}</strong><small>{doctor.specialty} · {doctor.department}</small></span><b>{doctor.slots.length} open</b></button>)}</div>
      {doctorsWithSlots.filter((doctor) => doctor.id === activeDoctor).map((doctor) => <div className="appointment-slot-grid" key={doctor.id} aria-label={`Available times for ${doctor.name}`}>{doctor.slots.map((slot) => <button key={slot.start} onClick={() => onChoose({ doctor, slot })}><Clock3 size={13} />{slot.label}</button>)}</div>)}
    </>}
    <p className="appointment-hours">One-hour appointments · 9:00 AM–9:00 PM · next 7 days</p>
  </section>;
}

export function AppointmentSidebar({ open, apiBaseUrl, token, refreshKey, doctorIds, onChoose, onClose }: { open: boolean; apiBaseUrl: string; token: string; refreshKey: number; doctorIds: string[]; onChoose: (choice: AppointmentChoice) => void; onClose: () => void }) {
  const dates = useMemo(() => bookableDates(), [refreshKey]);
  const [date, setDate] = useState(dates[0]);
  const [data, setData] = useState<AppointmentAvailability | null>(null);
  const dataRef = useRef<AppointmentAvailability | null>(null);
  const dataScope = useRef('');
  const [activeDoctor, setActiveDoctor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pollKey, setPollKey] = useState(0);
  useEffect(() => { if (!dates.includes(date)) setDate(dates[0]); }, [dates, date]);
  useEffect(() => {
    if (!open) return;
    const interval = window.setInterval(() => setPollKey((key) => key + 1), 30_000);
    return () => window.clearInterval(interval);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const scope = `${date}|${[...doctorIds].sort().join(',')}`;
    if (!token) { dataRef.current = null; dataScope.current = ''; setData(null); return; }
    let alive = true;
    if (!dataRef.current || dataScope.current !== scope) {
      dataRef.current = null;
      dataScope.current = '';
      setData(null);
      setLoading(true);
    }
    const doctorQuery = doctorIds.length ? `&doctorIds=${encodeURIComponent(doctorIds.join(','))}` : '';
    fetch(`${apiBaseUrl}/appointments/availability?date=${encodeURIComponent(date)}${doctorQuery}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => { const value = await response.json(); if (!response.ok) throw new Error(value.message ?? 'Availability could not be loaded.'); return value as AppointmentAvailability; })
      .then((value) => { if (alive) { dataRef.current = value; dataScope.current = scope; setData(value); } })
      .catch((error) => { if (alive) { const failed = { date, timeZone: 'Asia/Kolkata', doctors: [], error: error instanceof Error ? error.message : 'Availability could not be loaded.' }; dataRef.current = failed; dataScope.current = scope; setData(failed); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [apiBaseUrl, token, date, refreshKey, open, pollKey, doctorIds]);
  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open, onClose]);
  useEffect(() => { if (data) setActiveDoctor(data.doctors.find((doctor) => doctor.slots.length > 0)?.id ?? null); }, [data]);
  if (!open) return null;
  const doctors = (data?.doctors ?? []).filter((doctor) => doctor.slots.length > 0);
  return <aside className="appointment-sidebar appointment-chat-panel" aria-label="Available doctors and appointments">
    <header><span className="appointment-sidebar-icon"><Stethoscope size={17} /></span><div><h2>Available doctors</h2><p>Choose a doctor and a time</p></div><button className="appointment-drawer-close" onClick={onClose} aria-label="Close appointment list"><X size={18} /></button></header>
    <label className="appointment-date-label">Choose a date<select value={date} onChange={(event) => setDate(event.target.value)}>{dates.map((item) => <option key={item} value={item}>{dateLabel(item)}</option>)}</select></label>
    {!token ? <p className="appointment-sidebar-note">Sign in to see doctors and available times.</p> : loading ? <p className="appointment-sidebar-note">Checking open slots…</p> : data?.error ? <p className="appointment-sidebar-error">Calendar availability is temporarily unavailable.</p> : doctors.length === 0 ? <p className="appointment-sidebar-note">There are no open appointments for this date. Try another day in the next seven days.</p> : <div className="appointment-sidebar-doctors">{doctors.map((doctor) => <section key={doctor.id} className={`appointment-sidebar-doctor ${activeDoctor === doctor.id ? 'expanded' : ''}`} onMouseEnter={() => setActiveDoctor(doctor.id)}>
      <button className="appointment-sidebar-doctor-button" onFocus={() => setActiveDoctor(doctor.id)} onClick={() => setActiveDoctor(activeDoctor === doctor.id ? null : doctor.id)}><span className="appointment-doctor-avatar"><Stethoscope size={14} /></span><span><strong>{doctor.name}</strong><small>{doctor.specialty}</small></span><b>{doctor.slots.length}</b></button>
      {activeDoctor === doctor.id && <><div className="appointment-sidebar-department">{doctor.department}</div>{doctor.slots.length ? <div className="appointment-sidebar-slots">{doctor.slots.map((slot) => <button key={slot.start} onClick={() => onChoose({ doctor, slot })}>{slot.label.replace(' – ', '–')}</button>)}</div> : <p className="appointment-no-slots">No open times for this date.</p>}</>}
    </section>)}</div>}
    <footer><Clock3 size={13} /> 9 AM–9 PM · one-hour visits · next 7 days</footer>
  </aside>;
}
