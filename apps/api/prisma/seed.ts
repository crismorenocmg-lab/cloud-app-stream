import { PrismaClient, GuestOs, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const adminPassword = await bcrypt.hash('Admin123!', 10);
  const userPassword = await bcrypt.hash('User123!', 10);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@cloudapp.local' },
    update: {},
    create: {
      email: 'admin@cloudapp.local',
      fullName: 'Administrador Proxmox',
      passwordHash: adminPassword,
      role: UserRole.ADMIN,
    },
  });

  const designer = await prisma.user.upsert({
    where: { email: 'designer@cloudapp.local' },
    update: {},
    create: {
      email: 'designer@cloudapp.local',
      fullName: 'Usuario Diseño & Render',
      passwordHash: userPassword,
      role: UserRole.USER,
    },
  });

  await prisma.appVmAssignment.upsert({
    where: {
      proxmoxNode_proxmoxVmid_userId: {
        proxmoxNode: 'pve',
        proxmoxVmid: 101,
        userId: designer.id,
      },
    },
    update: {},
    create: {
      name: 'Adobe Photoshop 2025',
      description: 'Edición fotográfica aislada mediante Windows RemoteApp (RAIL)',
      iconKey: 'photoshop',
      guestOs: GuestOs.WINDOWS,
      proxmoxNode: 'pve',
      proxmoxVmid: 101,
      staticIp: '192.168.100.101',
      rdpPort: 3389,
      rdpUsername: 'appuser',
      rdpPassword: 'ChangeMeVmPass!',
      remoteAppProgram: '||Photoshop',
      enableDrive: true,
      autoShutdownMins: 15,
      userId: designer.id,
    },
  });

  await prisma.appVmAssignment.upsert({
    where: {
      proxmoxNode_proxmoxVmid_userId: {
        proxmoxNode: 'pve',
        proxmoxVmid: 102,
        userId: designer.id,
      },
    },
    update: {},
    create: {
      name: 'Blender 4.3 (Linux Kiosk)',
      description: 'Modelado y render 3D aislado sobre VM Linux con xrdp + Openbox Kiosk',
      iconKey: 'blender',
      guestOs: GuestOs.LINUX,
      proxmoxNode: 'pve',
      proxmoxVmid: 102,
      staticIp: '192.168.100.102',
      rdpPort: 3389,
      rdpUsername: 'appuser',
      rdpPassword: 'ChangeMeVmPass!',
      remoteAppProgram: null,
      enableDrive: true,
      autoShutdownMins: 15,
      userId: designer.id,
    },
  });

  console.log('Seed completado:', { admin: admin.email, designer: designer.email });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
