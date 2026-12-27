import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { Injectable, ConflictException, InternalServerErrorException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { LoginDto, SignUpDto } from './auth.dto';

export type SessionUser = { id: string; email: string; full_name: string; role: 'patient' | 'admin' };

function deriveKey(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, (error, key) => error ? reject(error) : resolve(key));
  });
}

@Injectable()
export class AuthService {
  private databaseClient: SupabaseClient | null = null;

  constructor(private readonly config: ConfigService) {}

  async signUp(input: SignUpDto) {
    const salt = randomBytes(16);
    const derived = await deriveKey(input.password, salt);
    const passwordHash = `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
    const { data, error } = await this.client().from('app_users')
      .insert({ email: input.email, full_name: input.full_name.trim(), password_hash: passwordHash })
      .select('id, email, full_name')
      .single();

    if (error?.code === '23505') throw new ConflictException('An account with this email already exists.');
    if (error || !data) throw new InternalServerErrorException('Could not create the account. Apply schema.sql and try again.');
    return { id: data.id, email: data.email, full_name: data.full_name };
  }

  async login(input: LoginDto) {
    const { data, error } = await this.client().from('app_users')
      .select('id, email, full_name, password_hash')
      .eq('email', input.email)
      .maybeSingle();
    if (error) throw new InternalServerErrorException('Could not check the account.');
    if (!data || !(await this.verifyPassword(input.password, data.password_hash))) {
      throw new UnauthorizedException('Email or password is incorrect.');
    }

    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const role = input.role === 'admin' ? 'admin' : 'patient';
    const { error: sessionError } = await this.client().from('app_sessions').insert({
      token_hash: tokenHash,
      user_id: data.id,
      role,
      expires_at: expiresAt,
    });
    if (sessionError) throw new InternalServerErrorException('Could not start the session. Apply schema.sql and try again.');

    return {
      accessToken: token,
      expiresAt,
      user: { id: data.id, email: data.email, full_name: data.full_name, role } satisfies SessionUser,
    };
  }

  async verifySession(token: string): Promise<SessionUser> {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const { data: session, error: sessionError } = await this.client().from('app_sessions')
      .select('user_id, role')
      .eq('token_hash', tokenHash)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();
    if (sessionError) throw new InternalServerErrorException('Could not check the session.');
    if (!session) throw new UnauthorizedException('Your session has expired. Please sign in again.');

    const { data: user, error } = await this.client().from('app_users')
      .select('id, email, full_name')
      .eq('id', session.user_id)
      .single();
    if (error || !user) throw new UnauthorizedException('Your account is unavailable. Please sign in again.');
    return { ...user, role: session.role === 'admin' ? 'admin' : 'patient' };
  }

  async signOut(token: string) {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const { error } = await this.client().from('app_sessions').delete().eq('token_hash', tokenHash);
    if (error) throw new InternalServerErrorException('Could not end the session.');
    return { ok: true };
  }

  private async verifyPassword(password: string, stored: string) {
    const [algorithm, saltHex, hashHex] = stored.split('$');
    if (algorithm !== 'scrypt' || !saltHex || !hashHex) return false;
    const expected = Buffer.from(hashHex, 'hex');
    const actual = await deriveKey(password, Buffer.from(saltHex, 'hex'));
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }

  private client() {
    if (this.databaseClient) return this.databaseClient;
    const url = this.config.get<string>('SUPABASE_URL');
    const serviceRoleKey = this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !serviceRoleKey) throw new ServiceUnavailableException('Supabase database access is not configured.');
    this.databaseClient = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    return this.databaseClient;
  }
}
