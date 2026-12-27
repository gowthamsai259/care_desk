import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UsersController } from './users.controller';
import { ProfileService } from './profile.service';

@Module({ imports: [AuthModule], controllers: [UsersController], providers: [ProfileService] })
export class UsersModule {}
