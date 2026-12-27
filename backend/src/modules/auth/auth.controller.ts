import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/authenticated-request';
import { AuthService } from './auth.service';
import { LoginDto, SignUpDto } from './auth.dto';
import { SessionAuthGuard } from './session-auth.guard';
import { Throttle } from '@nestjs/throttler';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('signup') signUp(@Body() body: SignUpDto) { return this.auth.signUp(body); }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('login') login(@Body() body: LoginDto) { return this.auth.login(body); }

  @UseGuards(SessionAuthGuard)
  @Get('session') getSession(@Req() request: AuthenticatedRequest) { return request.user; }

  @UseGuards(SessionAuthGuard)
  @Post('logout') logout(@Req() request: AuthenticatedRequest) { return this.auth.signOut(request.accessToken); }
}
