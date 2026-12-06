import { Module } from '@nestjs/common';
import { ProxmoxModule } from '../proxmox/proxmox.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

@Module({
  imports: [ProxmoxModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
