import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SessionStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProxmoxService } from '../proxmox/proxmox.service';
import { GuacTokenService } from '../streaming/guac-token.service';

@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);
  private readonly bootTimeoutSeconds: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly proxmox: ProxmoxService,
    private readonly guacToken: GuacTokenService,
    private readonly config: ConfigService,
  ) {
    this.bootTimeoutSeconds = Number(this.config.get<string>('VM_BOOT_TIMEOUT_SECONDS') || 120);
  }

  async getUserAppsWithStatus(userId: string) {
    const assignments = await this.prisma.appVmAssignment.findMany({
      where: { userId, isEnabled: true },
      orderBy: { name: 'asc' },
    });

    const results = await Promise.all(
      assignments.map(async (app) => {
        let vmStatus: 'running' | 'stopped' | 'paused' | 'unknown' = 'unknown';
        try {
          const status = await this.proxmox.getVmStatus(app.proxmoxNode, app.proxmoxVmid);
          vmStatus = status.status;
        } catch (err) {
          this.logger.warn(`No se pudo consultar VM ${app.proxmoxVmid}: ${(err as Error).message}`);
        }

        return {
          id: app.id,
          name: app.name,
          description: app.description,
          iconKey: app.iconKey,
          guestOs: app.guestOs,
          proxmoxNode: app.proxmoxNode,
          proxmoxVmid: app.proxmoxVmid,
          enableDrive: app.enableDrive,
          autoShutdownMins: app.autoShutdownMins,
          vmStatus,
        };
      }),
    );

    return results;
  }

  async startSession(userId: string, assignmentId: string, width?: number, height?: number) {
    const assignment = await this.prisma.appVmAssignment.findUnique({
      where: { id: assignmentId },
    });

    if (!assignment || !assignment.isEnabled) {
      throw new NotFoundException('Aplicación asignada no encontrada.');
    }

    if (assignment.userId !== userId) {
      throw new ForbiddenException('No tienes acceso a esta aplicación.');
    }

    const session = await this.prisma.streamSession.create({
      data: {
        userId,
        assignmentId: assignment.id,
        status: SessionStatus.STARTING,
      },
    });

    try {
      await this.proxmox.startVm(assignment.proxmoxNode, assignment.proxmoxVmid);
      const vmIp = await this.proxmox.waitForVmReady(
        assignment.proxmoxNode,
        assignment.proxmoxVmid,
        assignment.staticIp,
        this.bootTimeoutSeconds,
      );

      await this.prisma.streamSession.update({
        where: { id: session.id },
        data: {
          status: SessionStatus.ACTIVE,
          vmIp,
          lastHeartbeat: new Date(),
        },
      });

      const payload = this.guacToken.buildConnectionPayload({
        userId,
        sessionId: session.id,
        vmIp,
        rdpPort: assignment.rdpPort,
        rdpUsername: assignment.rdpUsername,
        rdpPassword: assignment.rdpPassword,
        guestOs: assignment.guestOs,
        remoteAppProgram: assignment.remoteAppProgram,
        remoteAppDir: assignment.remoteAppDir,
        enableDrive: assignment.enableDrive,
        width,
        height,
      });

      const streamToken = this.guacToken.encryptToken(payload);

      await this.prisma.auditLog.create({
        data: {
          action: 'SESSION_STARTED',
          userId,
          details: {
            sessionId: session.id,
            assignmentId: assignment.id,
            vmid: assignment.proxmoxVmid,
            vmIp,
          },
        },
      });

      return {
        sessionId: session.id,
        appName: assignment.name,
        guestOs: assignment.guestOs,
        enableDrive: assignment.enableDrive,
        streamToken,
        wsUrl: this.config.get<string>('NEXT_PUBLIC_GUAC_WS_URL') || 'ws://localhost:8080',
      };
    } catch (err) {
      await this.prisma.streamSession.update({
        where: { id: session.id },
        data: {
          status: SessionStatus.FAILED,
          endedAt: new Date(),
          endReason: (err as Error).message,
        },
      });
      throw err;
    }
  }

  async heartbeat(userId: string, sessionId: string) {
    const session = await this.prisma.streamSession.findUnique({ where: { id: sessionId } });
    if (!session || session.userId !== userId) {
      throw new NotFoundException('Sesión no encontrada.');
    }

    if (session.status !== SessionStatus.ACTIVE) {
      return { ok: false, status: session.status };
    }

    await this.prisma.streamSession.update({
      where: { id: sessionId },
      data: { lastHeartbeat: new Date() },
    });

    return { ok: true, timestamp: new Date().toISOString() };
  }

  async endSession(userId: string, sessionId: string, shutdownVm = true) {
    const session = await this.prisma.streamSession.findUnique({
      where: { id: sessionId },
      include: { assignment: true },
    });

    if (!session || session.userId !== userId) {
      throw new NotFoundException('Sesión no encontrada.');
    }

    await this.prisma.streamSession.update({
      where: { id: sessionId },
      data: {
        status: SessionStatus.ENDED,
        endedAt: new Date(),
        endReason: shutdownVm ? 'USER_STOP_AND_SHUTDOWN' : 'USER_DISCONNECT',
      },
    });

    if (shutdownVm) {
      await this.proxmox.shutdownVm(
        session.assignment.proxmoxNode,
        session.assignment.proxmoxVmid,
        false,
      );
    }

    await this.prisma.auditLog.create({
      data: {
        action: 'SESSION_ENDED',
        userId,
        details: { sessionId, shutdownVm, vmid: session.assignment.proxmoxVmid },
      },
    });

    return { ok: true, shutdownRequested: shutdownVm };
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async reapIdleSessions() {
    const activeSessions = await this.prisma.streamSession.findMany({
      where: { status: SessionStatus.ACTIVE },
      include: { assignment: true },
    });

    const now = Date.now();
    for (const session of activeSessions) {
      const idleMs = now - session.lastHeartbeat.getTime();
      const maxIdleMs = session.assignment.autoShutdownMins * 60 * 1000;

      if (idleMs > maxIdleMs) {
        this.logger.log(
          `Sesión ${session.id} inactiva por ${Math.round(idleMs / 60000)}m. Apagando VM ${session.assignment.proxmoxVmid}...`,
        );

        await this.prisma.streamSession.update({
          where: { id: session.id },
          data: {
            status: SessionStatus.ENDED,
            endedAt: new Date(),
            endReason: 'IDLE_TIMEOUT_AUTO_SHUTDOWN',
          },
        });

        try {
          await this.proxmox.shutdownVm(
            session.assignment.proxmoxNode,
            session.assignment.proxmoxVmid,
            false,
          );
        } catch (err) {
          this.logger.error(
            `Error apagando VM inactiva ${session.assignment.proxmoxVmid}: ${(err as Error).message}`,
          );
        }
      }
    }
  }
}
