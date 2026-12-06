const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: 'ADMIN' | 'USER';
}

export interface AssignedApp {
  id: string;
  name: string;
  description: string | null;
  iconKey: string;
  guestOs: 'WINDOWS' | 'LINUX';
  proxmoxNode: string;
  proxmoxVmid: number;
  enableDrive: boolean;
  autoShutdownMins: number;
  vmStatus: 'running' | 'stopped' | 'paused' | 'unknown';
}

export interface StartedSession {
  sessionId: string;
  appName: string;
  guestOs: 'WINDOWS' | 'LINUX';
  enableDrive: boolean;
  streamToken: string;
  wsUrl: string;
}

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('cloudapp_token');
}

export function getStoredUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem('cloudapp_user');
  return raw ? (JSON.parse(raw) as AuthUser) : null;
}

export function saveAuth(token: string, user: AuthUser) {
  localStorage.setItem('cloudapp_token', token);
  localStorage.setItem('cloudapp_user', JSON.stringify(user));
}

export function clearAuth() {
  localStorage.removeItem('cloudapp_token');
  localStorage.removeItem('cloudapp_user');
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(Array.isArray(err.message) ? err.message.join(', ') : err.message || 'Error de servidor');
  }

  return (await res.json()) as T;
}

export const api = {
  login: (email: string, password: string) =>
    apiFetch<{ accessToken: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  getMyApps: () => apiFetch<AssignedApp[]>('/sessions/my-apps'),

  startSession: (assignmentId: string, width: number, height: number) =>
    apiFetch<StartedSession>(`/sessions/start/${assignmentId}`, {
      method: 'POST',
      body: JSON.stringify({ width, height }),
    }),

  heartbeat: (sessionId: string) =>
    apiFetch<{ ok: boolean }>(`/sessions/${sessionId}/heartbeat`, { method: 'POST' }),

  endSession: (sessionId: string, shutdownVm = true) =>
    apiFetch<{ ok: boolean }>(`/sessions/${sessionId}/end`, {
      method: 'POST',
      body: JSON.stringify({ shutdownVm }),
    }),

  getAdminOverview: () =>
    apiFetch<{
      nodeStats: {
        node: string;
        cpuUsage: number;
        memUsedBytes: number;
        memTotalBytes: number;
        uptimeSeconds: number;
        mockMode: boolean;
      };
      users: Array<{ id: string; email: string; fullName: string; role: string; isActive: boolean }>;
      assignments: Array<{
        id: string;
        name: string;
        guestOs: string;
        proxmoxNode: string;
        proxmoxVmid: number;
        remoteAppProgram: string | null;
        user: { email: string; fullName: string };
      }>;
      activeSessions: Array<{
        id: string;
        status: string;
        vmIp: string | null;
        user: { email: string; fullName: string };
        assignment: { name: string; proxmoxVmid: number; proxmoxNode: string };
      }>;
    }>('/admin/overview'),

  createUser: (payload: { email: string; fullName: string; password: string; role: 'ADMIN' | 'USER' }) =>
    apiFetch('/admin/users', { method: 'POST', body: JSON.stringify(payload) }),

  createAssignment: (payload: {
    userId: string;
    name: string;
    description?: string;
    guestOs: 'WINDOWS' | 'LINUX';
    proxmoxNode: string;
    proxmoxVmid: number;
    staticIp?: string;
    rdpUsername: string;
    rdpPassword: string;
    remoteAppProgram?: string;
    autoShutdownMins?: number;
  }) => apiFetch('/admin/assignments', { method: 'POST', body: JSON.stringify(payload) }),

  forceStopVm: (node: string, vmid: number) =>
    apiFetch(`/admin/vms/${node}/${vmid}/stop`, { method: 'POST' }),
};
