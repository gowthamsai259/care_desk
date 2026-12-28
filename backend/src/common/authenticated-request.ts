import type { Request } from 'express';
import type { SessionUser } from '../modules/auth/auth.service';

export interface AuthenticatedRequest extends Request {
  user: SessionUser;
  accessToken: string;
}
