import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { IsBoolean, IsEmail, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { AdminAuthGuard } from './admin-auth.guard';
import { DirectoryService } from './directory.service';

class DepartmentDto {
  @IsString() @MinLength(2) @MaxLength(100) name!: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

class DoctorDto {
  @IsUUID() departmentId!: string;
  @IsString() @MinLength(2) @MaxLength(120) fullName!: string;
  @IsString() @MinLength(2) @MaxLength(120) specialty!: string;
  @IsOptional() @IsEmail() @MaxLength(320) email?: string;
  @IsOptional() @IsString() @MaxLength(2000) bio?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

@Controller('admin/directory')
@UseGuards(AdminAuthGuard)
export class DirectoryController {
  constructor(private readonly directory: DirectoryService) {}

  @Get() list() { return this.directory.list(); }
  @Post('departments') createDepartment(@Body() body: DepartmentDto) { return this.directory.saveDepartment(body); }
  @Put('departments/:id') updateDepartment(@Param('id') id: string, @Body() body: DepartmentDto) { return this.directory.saveDepartment({ ...body, id }); }
  @Delete('departments/:id') deleteDepartment(@Param('id') id: string) { return this.directory.deleteDepartment(id); }
  @Post('doctors') createDoctor(@Body() body: DoctorDto) { return this.directory.saveDoctor(body); }
  @Put('doctors/:id') updateDoctor(@Param('id') id: string, @Body() body: DoctorDto) { return this.directory.saveDoctor({ ...body, id }); }
  @Delete('doctors/:id') deleteDoctor(@Param('id') id: string) { return this.directory.deleteDoctor(id); }
}
