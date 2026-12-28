import { Injectable, InternalServerErrorException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import type { UpdateProfileDto } from './profile.dto';

@Injectable()
export class ProfileService {
  constructor(private readonly config: ConfigService) {}

  async getProfile(userId: string) {
    const { data, error } = await this.client()
      .from('app_users')
      .select('id, email, full_name, phone_number, timezone, created_at, updated_at')
      .eq('id', userId)
      .single();
    if (error || !data) throw new InternalServerErrorException('Could not load the profile. Apply schema.sql and try again.');
    return data;
  }

  async updateProfile(userId: string, update: UpdateProfileDto) {
    const { data, error } = await this.client()
      .from('app_users')
      .update(update)
      .eq('id', userId)
      .select('id, email, full_name, phone_number, timezone, created_at, updated_at')
      .single();

    if (error || !data) throw new InternalServerErrorException('Could not update the profile.');
    return data;
  }

  private client() {
    const url = this.config.get<string>('SUPABASE_URL');
    const serviceRoleKey = this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !serviceRoleKey) throw new ServiceUnavailableException('Supabase database access is not configured.');
    return createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
}
