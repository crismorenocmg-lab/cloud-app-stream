import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProxmoxModule } from './proxmox/proxmox.module';
import { SessionsModule } from './sessions/sessions.module';
import { StreamingModule } from './streaming/streaming.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['../../.env', '.env'] }),
    ScheduleModule.forRoot(),
    PrismaModule,
    ProxmoxModule,
    StreamingModule,
    AuthModule,
    SessionsModule,
    AdminModule,
  ],
})
export class AppModule {}
