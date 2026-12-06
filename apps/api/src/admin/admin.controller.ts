import { Body, Controller, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { GuestOs, UserRole } from '@prisma/client';
import { IsEmail, IsEnum, IsInt, IsOptional, IsString, Min, MinLength } from 'class-validator';
import { JwtAuthGuard, Roles, RolesGuard } from '../auth/auth.guards';
import { AdminService } from './admin.service';

class CreateUserDto {
  @IsEmail()
  email!: string;

  @IsString()
  fullName!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;
}

class CreateAssignmentDto {
  @IsString()
  userId!: string;

  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  iconKey?: string;

  @IsEnum(GuestOs)
  guestOs!: GuestOs;

  @IsString()
  proxmoxNode!: string;

  @IsInt()
  @Min(100)
  proxmoxVmid!: number;

  @IsOptional()
  @IsString()
  staticIp?: string;

  @IsOptional()
  @IsInt()
  rdpPort?: number;

  @IsString()
  rdpUsername!: string;

  @IsString()
  rdpPassword!: string;

  @IsOptional()
  @IsString()
  remoteAppProgram?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  autoShutdownMins?: number;
}

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('overview')
  getOverview() {
    return this.adminService.getOverview();
  }

  @Post('users')
  createUser(@Body() dto: CreateUserDto) {
    return this.adminService.createUser(dto);
  }

  @Post('assignments')
  createAssignment(@Body() dto: CreateAssignmentDto) {
    return this.adminService.createAssignment(dto);
  }

  @Post('vms/:node/:vmid/stop')
  forceStopVm(@Param('node') node: string, @Param('vmid', ParseIntPipe) vmid: number) {
    return this.adminService.forceStopVm(node, vmid);
  }
}
