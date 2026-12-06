import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface ProxmoxVmStatus {
  vmid: number;
  node: string;
  status: 'running' | 'stopped' | 'paused' | 'unknown';
  cpu: number;
  mem: number;
  maxmem: number;
  uptime: number;
}

export interface ProxmoxNodeStats {
  node: string;
  cpuUsage: number;
  memUsedBytes: number;
  memTotalBytes: number;
  uptimeSeconds: number;
  mockMode: boolean;
}

@Injectable()
export class ProxmoxService {
  private readonly logger = new Logger(ProxmoxService.name);
  private readonly host: string;
  private readonly defaultNode: string;
  private readonly tokenId: string;
  private readonly tokenSecret: string;
  private readonly mockMode: boolean;
  private readonly mockStates = new Map<string, 'running' | 'stopped'>();

  constructor(private readonly config: ConfigService) {
    this.host = (this.config.get<string>('PROXMOX_HOST') || 'https://127.0.0.1:8006').replace(/\/$/, '');
    this.defaultNode = this.config.get<string>('PROXMOX_NODE') || 'pve';
    this.tokenId = this.config.get<string>('PROXMOX_TOKEN_ID') || '';
    this.tokenSecret = this.config.get<string>('PROXMOX_TOKEN_SECRET') || '';
    this.mockMode = (this.config.get<string>('PROXMOX_MOCK_MODE') || 'true').toLowerCase() === 'true';

    const verifyTls = (this.config.get<string>('PROXMOX_VERIFY_TLS') || 'false').toLowerCase() === 'true';
    if (!verifyTls && !this.mockMode) {
      process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
    }
  }

  private async request<T>(method: 'GET' | 'POST', path: string): Promise<T> {
    const url = `${this.host}/api2/json${path}`;
    const response = await fetch(url, {
      method,
      headers: {
        Authorization: `PVEAPIToken=${this.tokenId}=${this.tokenSecret}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Proxmox API ${method} ${path} failed (${response.status}): ${body}`);
    }

    const json = (await response.json()) as { data: T };
    return json.data;
  }

  async getVmStatus(node: string, vmid: number): Promise<ProxmoxVmStatus> {
    const key = `${node}:${vmid}`;
    if (this.mockMode) {
      const state = this.mockStates.get(key) ?? 'stopped';
      return {
        vmid,
        node,
        status: state,
        cpu: state === 'running' ? 0.14 : 0,
        mem: state === 'running' ? 2_147_483_648 : 0,
        maxmem: 8_589_934_592,
        uptime: state === 'running' ? 420 : 0,
      };
    }

    const data = await this.request<{
      status: 'running' | 'stopped' | 'paused';
      cpu?: number;
      mem?: number;
      maxmem?: number;
      uptime?: number;
    }>('GET', `/nodes/${node}/qemu/${vmid}/status/current`);

    return {
      vmid,
      node,
      status: data.status ?? 'unknown',
      cpu: data.cpu ?? 0,
      mem: data.mem ?? 0,
      maxmem: data.maxmem ?? 0,
      uptime: data.uptime ?? 0,
    };
  }

  async startVm(node: string, vmid: number): Promise<void> {
    const key = `${node}:${vmid}`;
    if (this.mockMode) {
      this.logger.log(`[MOCK] Iniciando VM ${vmid} en nodo ${node}`);
      this.mockStates.set(key, 'running');
      return;
    }

    const current = await this.getVmStatus(node, vmid);
    if (current.status === 'running') {
      return;
    }
    this.logger.log(`Iniciando VM ${vmid} en nodo ${node}...`);
    await this.request('POST', `/nodes/${node}/qemu/${vmid}/status/start`);
  }

  async shutdownVm(node: string, vmid: number, force = false): Promise<void> {
    const key = `${node}:${vmid}`;
    if (this.mockMode) {
      this.logger.log(`[MOCK] Apagando VM ${vmid} en nodo ${node} (force=${force})`);
      this.mockStates.set(key, 'stopped');
      return;
    }

    const action = force ? 'stop' : 'shutdown';
    this.logger.log(`Enviando ${action} a VM ${vmid} en nodo ${node}...`);
    await this.request('POST', `/nodes/${node}/qemu/${vmid}/status/${action}`);
  }

  async getVmIpViaGuestAgent(node: string, vmid: number): Promise<string | null> {
    if (this.mockMode) {
      return `192.168.100.${vmid % 250 || 10}`;
    }

    try {
      const data = await this.request<{
        result?: Array<{
          name: string;
          'ip-addresses'?: Array<{ 'ip-address': string; 'ip-address-type': string }>;
        }>;
      }>('GET', `/nodes/${node}/qemu/${vmid}/agent/network-get-interfaces`);

      const interfaces = data.result ?? [];
      for (const iface of interfaces) {
        if (iface.name === 'lo' || iface.name.toLowerCase().includes('loopback')) {
          continue;
        }
        const ipv4 = iface['ip-addresses']?.find(
          (ip) => ip['ip-address-type'] === 'ipv4' && !ip['ip-address'].startsWith('127.'),
        );
        if (ipv4) {
          return ipv4['ip-address'];
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  async waitForVmReady(
    node: string,
    vmid: number,
    fallbackStaticIp?: string | null,
    timeoutSeconds = 120,
  ): Promise<string> {
    const deadline = Date.now() + timeoutSeconds * 1000;

    while (Date.now() < deadline) {
      const status = await this.getVmStatus(node, vmid);
      if (status.status === 'running') {
        const agentIp = await this.getVmIpViaGuestAgent(node, vmid);
        if (agentIp) {
          return agentIp;
        }
        if (fallbackStaticIp) {
          return fallbackStaticIp;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, this.mockMode ? 150 : 2500));
    }

    throw new Error(`Tiempo de espera agotado (${timeoutSeconds}s) esperando a que la VM ${vmid} esté lista.`);
  }

  async getNodeStats(node?: string): Promise<ProxmoxNodeStats> {
    const targetNode = node || this.defaultNode;
    if (this.mockMode) {
      return {
        node: targetNode,
        cpuUsage: 0.18,
        memUsedBytes: 12_884_901_888,
        memTotalBytes: 68_719_476_736,
        uptimeSeconds: 184_320,
        mockMode: true,
      };
    }

    const data = await this.request<{
      cpu?: number;
      memory?: { used: number; total: number };
      uptime?: number;
    }>('GET', `/nodes/${targetNode}/status`);

    return {
      node: targetNode,
      cpuUsage: data.cpu ?? 0,
      memUsedBytes: data.memory?.used ?? 0,
      memTotalBytes: data.memory?.total ?? 0,
      uptimeSeconds: data.uptime ?? 0,
      mockMode: false,
    };
  }
}
