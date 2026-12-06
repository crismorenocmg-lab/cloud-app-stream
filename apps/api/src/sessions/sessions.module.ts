import { Module } from '@nestjs/common';
import { ProxmoxModule } from '../proxmox/proxmox.module';
import { StreamingModule } from '../streaming/streaming.module';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';

@Module({
  imports: [ProxmoxModule, StreamingModule],
  controllers: [SessionsController],
  providers: [SessionsService],
})
export class SessionsModule {}
