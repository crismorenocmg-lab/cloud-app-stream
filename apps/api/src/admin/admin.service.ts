import { Injectable } from '@nestjs/common';
import { GuestOs, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { ProxmoxService } from '../proxmox/proxmox.service';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly proxmox: ProxmoxService,
  ) {}

  async getOverview() {
    const [nodeStats, users, assignments, activeSessions] = await Promise.all([
      this.proxmox.getNodeStats(),
      this.prisma.user.findMany({
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          isActive: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.appVmAssignment.findMany({
        include: {
          user: { select: { id: true, email: true, fullName: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.streamSession.findMany({
        where: { status: { in: ['STARTING', 'ACTIVE'] } },
        include: {
          user: { select: { email: true, fullName: true } },
          assignment: { select: { name: true, proxmoxVmid: true, proxmoxNode: true } },
        },
      }),
    ]);

    return {
      nodeStats,
      users,
      assignments: assignments.map(({ rdpPassword: _hidden, ...safe }) => safe),
      activeSessions,
    };
  }

  async createUser(input: { email: string; fullName: string; password: string; role?: UserRole }) {
    const passwordHash = await bcrypt.hash(input.password, 10);
    return this.prisma.user.create({
      data: {
        email: input.email.toLowerCase(),
        fullName: input.fullName,
        passwordHash,
        role: input.role ?? UserRole.USER,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
      },
    });
  }

  async createAssignment(input: {
    userId: string;
    name: string;
    description?: string;
    iconKey?: string;
    guestOs: GuestOs;
    proxmoxNode: string;
    proxmoxVmid: number;
    staticIp?: string;
    rdpPort?: number;
    rdpUsername: string;
    rdpPassword: string;
    remoteAppProgram?: string;
    autoShutdownMins?: number;
  }) {
    const created = await this.prisma.appVmAssignment.create({
      data: {
        userId: input.userId,
        name: input.name,
        description: input.description,
        iconKey: input.iconKey || 'app',
        guestOs: input.guestOs,
        proxmoxNode: input.proxmoxNode,
        proxmoxVmid: input.proxmoxVmid,
        staticIp: input.staticIp,
        rdpPort: input.rdpPort ?? 3389,
        rdpUsername: input.rdpUsername,
        rdpPassword: input.rdpPassword,
        remoteAppProgram: input.remoteAppProgram || null,
        autoShutdownMins: input.autoShutdownMins ?? 15,
      },
    });
    const { rdpPassword: _hidden, ...safe } = created;
    return safe;
  }

  async forceStopVm(node: string, vmid: number) {
    await this.proxmox.shutdownVm(node, vmid, true);
    return { ok: true, node, vmid };
  }
}
