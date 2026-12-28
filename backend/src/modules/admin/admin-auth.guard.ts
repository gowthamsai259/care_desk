import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/authenticated-request';
import { SessionAuthGuard } from '../auth/session-auth.guard';

@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(private readonly sessionGuard: SessionAuthGuard) {}

  async canActivate(context: ExecutionContext) {
    await this.sessionGuard.canActivate(context);
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (request.user.role !== 'admin') throw new ForbiddenException('Admin access is required.');
    return true;
  }
}
