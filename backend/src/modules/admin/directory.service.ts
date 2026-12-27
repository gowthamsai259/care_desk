import { Injectable, InternalServerErrorException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class DirectoryService {
  private databaseClient: SupabaseClient | null = null;

  constructor(private readonly config: ConfigService) {}

  async list() {
    const [departments, doctors] = await Promise.all([
      this.client().from('departments').select('id, name, description, active, created_at, updated_at').order('name'),
      this.client().from('doctors').select('id, department_id, full_name, specialty, email, bio, active, created_at, updated_at').order('full_name'),
    ]);
    if (departments.error || doctors.error) throw new ServiceUnavailableException('Doctor directory storage is not ready. Apply directory.sql and try again.');
    return { departments: departments.data ?? [], doctors: doctors.data ?? [] };
  }

  async patientEmail(userId: string) {
    const { data, error } = await this.client().from('app_users').select('email').eq('id', userId).maybeSingle();
    if (error || !data?.email) throw new InternalServerErrorException('Could not load the signed-in patient email.');
    return data.email as string;
  }

  async saveDepartment(input: { id?: string; name: string; description?: string; active?: boolean }) {
    let existing: { description: string; active: boolean } | null = null;
    if (input.id) {
      const result = await this.client().from('departments').select('description, active').eq('id', input.id).maybeSingle();
      if (result.error) throw new InternalServerErrorException('Could not load the department before saving.');
      if (!result.data) throw new NotFoundException('Department not found.');
      existing = result.data;
    }
    const row = {
      name: input.name.trim(), description: input.description?.trim() ?? existing?.description ?? '',
      active: input.active ?? existing?.active ?? true, updated_at: new Date().toISOString(),
    };
    const query = input.id
      ? this.client().from('departments').update(row).eq('id', input.id)
      : this.client().from('departments').insert(row);
    const { data, error } = await query.select('id, name, description, active, created_at, updated_at').maybeSingle();
    if (error) throw new InternalServerErrorException(error.code === '23505' ? 'A department with this name already exists.' : 'Could not save the department.');
    if (!data) throw new NotFoundException('Department not found.');
    return data;
  }

  async deleteDepartment(id: string) {
    const { error } = await this.client().from('departments').delete().eq('id', id);
    if (error?.code === '23503') throw new InternalServerErrorException('Move or remove this department’s doctors before deleting it.');
    if (error) throw new InternalServerErrorException('Could not delete the department.');
    return { ok: true };
  }

  async saveDoctor(input: { id?: string; departmentId: string; fullName: string; specialty: string; email?: string; bio?: string; active?: boolean }) {
    const row = {
      department_id: input.departmentId,
      full_name: input.fullName.trim(), specialty: input.specialty.trim(),
      email: input.email?.trim().toLowerCase() || null,
      bio: input.bio?.trim() ?? '', active: input.active ?? true, updated_at: new Date().toISOString(),
    };
    const query = input.id
      ? this.client().from('doctors').update(row).eq('id', input.id)
      : this.client().from('doctors').insert(row);
    const { data, error } = await query.select('id, department_id, full_name, specialty, email, bio, active, created_at, updated_at').maybeSingle();
    if (error) throw new InternalServerErrorException('Could not save the doctor. Check the department and calendar details.');
    if (!data) throw new NotFoundException('Doctor not found.');
    return data;
  }

  async deleteDoctor(id: string) {
    const { error } = await this.client().from('doctors').delete().eq('id', id);
    if (error) throw new InternalServerErrorException('Could not delete the doctor.');
    return { ok: true };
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
