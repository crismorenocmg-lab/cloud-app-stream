import { ConfigService } from '@nestjs/config';
import { ProxmoxService } from './proxmox.service';

describe('ProxmoxService (Mock Orchestration)', () => {
  let service: ProxmoxService;

  beforeEach(() => {
    const config = new ConfigService({
      PROXMOX_MOCK_MODE: 'true',
      PROXMOX_NODE: 'pve',
    });
    service = new ProxmoxService(config);
  });

  it('transitions a VM from stopped -> running -> stopped and discovers IP', async () => {
    const initial = await service.getVmStatus('pve', 101);
    expect(initial.status).toBe('stopped');

    await service.startVm('pve', 101);
    const running = await service.getVmStatus('pve', 101);
    expect(running.status).toBe('running');

    const ip = await service.waitForVmReady('pve', 101, null, 5);
    expect(ip).toBe('192.168.100.101');

    await service.shutdownVm('pve', 101, false);
    const stopped = await service.getVmStatus('pve', 101);
    expect(stopped.status).toBe('stopped');
  });

  it('returns node telemetry in mock mode', async () => {
    const stats = await service.getNodeStats('pve');
    expect(stats.node).toBe('pve');
    expect(stats.mockMode).toBe(true);
    expect(stats.memTotalBytes).toBeGreaterThan(0);
  });
});
