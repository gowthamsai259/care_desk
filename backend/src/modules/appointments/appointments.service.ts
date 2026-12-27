import { ConflictException, Injectable, InternalServerErrorException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DirectoryService } from '../admin/directory.service';
import { TraceService } from '../admin/trace.service';
import { GoogleCalendarService } from '../tools/google-calendar.service';

const timeZone = 'Asia/Kolkata';
type Doctor = { id: string; department_id: string; full_name: string; specialty: string; email: string | null; active: boolean };
type CalendarBusyEvent = { start?: string; end?: string; doctorId?: string | null };
export type AppointmentSlot = { start: string; end: string; label: string };
export type DoctorAvailability = { id: string; name: string; specialty: string; department: string; slots: AppointmentSlot[] };
export type AppointmentAvailability = { date: string; timeZone: string; doctors: DoctorAvailability[]; error?: string };

@Injectable()
export class AppointmentsService {
  private databaseClient: SupabaseClient | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly directory: DirectoryService,
    private readonly calendar: GoogleCalendarService,
    private readonly traces: TraceService,
  ) {}

  async doctors() {
    const directory = await this.directory.list() as { departments: Array<{ id: string; name: string; active: boolean }>; doctors: Doctor[] };
    const departments = new Map(directory.departments.filter((item) => item.active).map((item) => [item.id, item.name]));
    return directory.doctors.filter((doctor) => doctor.active && departments.has(doctor.department_id)).map((doctor) => ({
      id: doctor.id, name: doctor.full_name, specialty: doctor.specialty, department: departments.get(doctor.department_id) ?? 'Department',
    }));
  }

  async availability(requestedDate?: string, doctorIds?: string[]): Promise<AppointmentAvailability> {
    const date = requestedDate?.trim() || this.today();
    this.assertDate(date);
    const firstBookableDate = this.today();
    const lastBookableDate = this.addDays(firstBookableDate, 6);
    if (date < firstBookableDate || date > lastBookableDate) {
      throw new ConflictException(`Choose a date within the next 7 days (${firstBookableDate} to ${lastBookableDate}).`);
    }
    const allDoctors = await this.doctors();
    const selectedIds = doctorIds ? new Set(doctorIds) : null;
    const doctorList = selectedIds ? allDoctors.filter((doctor) => selectedIds.has(doctor.id)) : allDoctors;
    const [year, month, day] = date.split('-').map(Number);
    const timeMin = this.localSlotStart(date, 9).toISOString();
    const timeMax = this.localSlotStart(date, 21).toISOString();
    let events: CalendarBusyEvent[];
    try {
      events = await this.calendar.callTool('list_events_in_range', { calendarId: 'primary', timeMin, timeMax }) as CalendarBusyEvent[];
    } catch (error) {
      return { date, timeZone, doctors: doctorList.map((doctor) => ({ ...doctor, slots: [] })), error: error instanceof Error ? error.message : 'Could not read the shared clinic calendar.' };
    }

    const now = Date.now();
    const doctors = doctorList.map((doctor) => {
      const slots: AppointmentSlot[] = [];
      for (let hour = 9; hour < 21; hour += 1) {
        const start = this.localSlotStart(date, hour);
        const end = this.localSlotStart(date, hour + 1);
        if (start.getTime() <= now) continue;
        const occupied = events.some((event) => {
          if (!event.start || !event.end) return false;
          if (event.doctorId && event.doctorId !== doctor.id) return false;
          return Date.parse(event.start) < end.getTime() && Date.parse(event.end) > start.getTime();
        });
        if (!occupied) slots.push({ start: start.toISOString(), end: end.toISOString(), label: `${this.hourLabel(hour)} – ${this.hourLabel(hour + 1)}` });
      }
      return { ...doctor, slots };
    });
    return { date, timeZone, doctors };
  }

  async latestForConversation(userId: string, conversationId: string) {
    const { data, error } = await this.client().from('patient_appointments')
      .select('doctor_id, starts_at, ends_at, status')
      .eq('user_id', userId).eq('conversation_id', conversationId)
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (error) throw new ServiceUnavailableException('Could not check this conversation’s appointment status.');
    if (!data) return null;
    const doctor = (await this.doctors()).find((item) => item.id === data.doctor_id);
    return {
      status: data.status as 'pending' | 'confirmed' | 'failed' | 'cancelled',
      doctor: doctor?.name ?? 'your selected doctor',
      specialty: doctor?.specialty ?? '',
      startDateTime: data.starts_at as string,
      endDateTime: data.ends_at as string,
    };
  }

  async book(userId: string, input: { conversationId: string; doctorId: string; startDateTime: string; endDateTime: string; confirmed: boolean }) {
    if (!input.confirmed) throw new ConflictException('Confirm the doctor and appointment time before booking.');
    const start = new Date(input.startDateTime);
    const end = new Date(input.endDateTime);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) throw new ConflictException('Choose a valid appointment time.');
    const local = this.localParts(start);
    const localEnd = this.localParts(end);
    if (local.minute !== 0 || local.hour < 9 || local.hour > 20 || end.getTime() - start.getTime() !== 60 * 60_000
      || localEnd.date !== local.date || localEnd.hour !== local.hour + 1 || localEnd.minute !== 0) {
      throw new ConflictException('Appointments are available in one-hour slots from 9:00 AM to 9:00 PM India time.');
    }
    const availability = await this.availability(local.date);
    if (availability.error) throw new ServiceUnavailableException('Could not check the shared calendar. ' + availability.error);
    const doctor = availability.doctors.find((item) => item.id === input.doctorId);
    if (!doctor) throw new NotFoundException('This doctor is not active in the directory.');
    if (!doctor.slots.some((slot) => slot.start === start.toISOString() && slot.end === end.toISOString())) {
      throw new ConflictException('That slot has just been taken. Choose another available time.');
    }

    const db = this.client();
    const { data: conversation, error: conversationError } = await db.from('conversations').select('id').eq('id', input.conversationId).eq('user_id', userId).maybeSingle();
    if (conversationError || !conversation) throw new NotFoundException('Chat conversation not found.');
    const { data: patient, error: patientError } = await db.from('app_users').select('email').eq('id', userId).maybeSingle();
    if (patientError || !patient?.email) throw new InternalServerErrorException('Could not load the patient email for the booking.');
    const { data: pending, error: insertError } = await db.from('patient_appointments').insert({
      user_id: userId, conversation_id: input.conversationId, doctor_id: doctor.id,
      starts_at: start.toISOString(), ends_at: end.toISOString(), status: 'pending',
    }).select('id').single();
    if (insertError?.code === '23505') throw new ConflictException('That doctor’s slot is already being booked. Choose another time.');
    if (insertError || !pending) throw new ServiceUnavailableException('Appointment storage is not ready. Apply appointments.sql and try again.');

    const finalAvailability = await this.availability(local.date);
    if (finalAvailability.error || !finalAvailability.doctors.find((item) => item.id === doctor.id)?.slots.some((slot) => slot.start === start.toISOString() && slot.end === end.toISOString())) {
      await db.from('patient_appointments').update({ status: 'failed', updated_at: new Date().toISOString() }).eq('id', pending.id);
      if (finalAvailability.error) throw new ServiceUnavailableException('Could not recheck the shared calendar. Please try again.');
      throw new ConflictException('That slot has just been taken. Choose another available time.');
    }

    const startedAt = new Date().toISOString();
    const started = Date.now();
    const request = { doctorId: doctor.id, startDateTime: start.toISOString(), endDateTime: end.toISOString(), calendarId: 'primary', patientConfirmed: true };
    try {
      const event = await this.calendar.callTool('create_event', {
        ...request,
        summary: `Care appointment with Dr. ${doctor.name}`,
        description: 'Appointment scheduled through Care Desk.',
        timeZone,
        attendeeEmail: patient.email,
      }) as { id?: string; htmlLink?: string };
      if (!event.id) throw new Error('Google Calendar did not return a booking ID.');
      const { error: updateError } = await db.from('patient_appointments').update({ calendar_event_id: event.id, status: 'confirmed', updated_at: new Date().toISOString() }).eq('id', pending.id);
      if (updateError) throw new Error('The calendar event was created, but the appointment record could not be updated.');
      await this.traces.record({ userId, conversationId: input.conversationId, eventType: 'tool_call', name: 'google_calendar.create_event', status: 'success', request, response: { appointmentId: pending.id, calendarEventId: event.id }, startedAt, durationMs: Date.now() - started });
      return { id: pending.id, doctor: doctor.name, specialty: doctor.specialty, department: doctor.department, startDateTime: start.toISOString(), endDateTime: end.toISOString(), status: 'confirmed' as const, calendarLink: event.htmlLink };
    } catch (error) {
      await db.from('patient_appointments').update({ status: 'failed', updated_at: new Date().toISOString() }).eq('id', pending.id);
      const message = error instanceof Error ? error.message : 'Google Calendar booking failed.';
      await this.traces.record({ userId, conversationId: input.conversationId, eventType: 'tool_call', name: 'google_calendar.create_event', status: 'failed', request, error: message, startedAt, durationMs: Date.now() - started });
      throw new ServiceUnavailableException('Could not finish booking on the shared calendar. Please try again or contact the clinic.');
    }
  }

  private localSlotStart(date: string, hour: number) {
    const [year, month, day] = date.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day, hour - 5, -30));
  }

  private today() {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
    return `${part('year')}-${part('month')}-${part('day')}`;
  }

  private addDays(date: string, days: number) {
    const [year, month, day] = date.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
  }

  private assertDate(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new ConflictException('Choose a date in YYYY-MM-DD format.');
    const [year, month, day] = value.split('-').map(Number);
    if (new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) !== value) throw new ConflictException('Choose a valid calendar date.');
  }

  private localParts(date: Date) {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
    const part = (type: string) => Number(parts.find((item) => item.type === type)?.value ?? 0);
    return { date: `${part('year')}-${String(part('month')).padStart(2, '0')}-${String(part('day')).padStart(2, '0')}`, hour: part('hour'), minute: part('minute') };
  }

  private hourLabel(hour: number) {
    const normalized = hour % 24;
    const suffix = normalized < 12 ? 'AM' : 'PM';
    const display = normalized % 12 || 12;
    return `${display}:00 ${suffix}`;
  }

  private client() {
    if (this.databaseClient) return this.databaseClient;
    const url = this.config.get<string>('SUPABASE_URL');
    const key = this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) throw new ServiceUnavailableException('Supabase database access is not configured.');
    this.databaseClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    return this.databaseClient;
  }
}
