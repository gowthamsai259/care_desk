import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/authenticated-request';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { UpdateProfileDto } from './profile.dto';
import { ProfileService } from './profile.service';

@Controller('users')
@UseGuards(SessionAuthGuard)
export class UsersController {
  constructor(private readonly profiles: ProfileService) {}

  @Get('me')
  getMyProfile(@Req() request: AuthenticatedRequest) {
    return this.profiles.getProfile(request.user.id);
  }

  @Patch('me')
  updateMyProfile(@Req() request: AuthenticatedRequest, @Body() body: UpdateProfileDto) {
    return this.profiles.updateProfile(request.user.id, body);
  }
}
