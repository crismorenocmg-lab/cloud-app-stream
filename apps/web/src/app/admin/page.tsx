'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Cpu, PowerOff, Server, Users } from 'lucide-react';
import { api, getStoredUser, getToken } from '@/lib/api';

type AdminOverview = Awaited<ReturnType<typeof api.getAdminOverview>>;

export default function AdminPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [newUser, setNewUser] = useState({
    email: '',
    fullName: '',
    password: '',
    role: 'USER' as 'ADMIN' | 'USER',
  });

  const [newAssign, setNewAssign] = useState({
    userId: '',
    name: '',
    guestOs: 'WINDOWS' as 'WINDOWS' | 'LINUX',
    proxmoxNode: 'pve',
    proxmoxVmid: 103,
    staticIp: '',
    rdpUsername: 'appuser',
    rdpPassword: '',
    remoteAppProgram: '||Photoshop',
  });

  const load = async () => {
    try {
      const overview = await api.getAdminOverview();
      setData(overview);
      if (!newAssign.userId && overview.users[0]) {
        setNewAssign((prev) => ({ ...prev, userId: overview.users[0].id }));
      }
    } catch (err) {
      setError((err as Error).message);
    }
  };

  useEffect(() => {
    const user = getStoredUser();
    if (!getToken() || user?.role !== 'ADMIN') {
      router.replace('/dashboard');
      return;
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.createUser(newUser);
      setNewUser({ email: '', fullName: '', password: '', role: 'USER' });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.createAssignment({
        ...newAssign,
        proxmoxVmid: Number(newAssign.proxmoxVmid),
        staticIp: newAssign.staticIp || undefined,
        remoteAppProgram: newAssign.guestOs === 'WINDOWS' ? newAssign.remoteAppProgram : undefined,
      });
      setNewAssign((prev) => ({ ...prev, name: '', rdpPassword: '' }));
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const memPct = data
    ? Math.round((data.nodeStats.memUsedBytes / Math.max(1, data.nodeStats.memTotalBytes)) * 100)
    : 0;

  return (
    <div className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-white">Panel de Administración Proxmox</h1>
            <p className="text-xs text-slate-400">
              Gestión de usuarios, asignación de VMs single-app y telemetría del servidor físico
            </p>
          </div>
          <button
            onClick={() => router.push('/dashboard')}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Ir al Portal de Usuario
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">
            {error}
          </div>
        )}

        {/* Telemetría Proxmox */}
        {data && (
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Server className="h-4 w-4 text-indigo-400" />
                Nodo Proxmox ({data.nodeStats.node})
              </div>
              <p className="mt-2 text-xl font-bold text-white">
                {data.nodeStats.mockMode ? 'Modo Simulación (Mock)' : 'Conectado en Vivo'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Cpu className="h-4 w-4 text-emerald-400" />
                Uso de CPU / RAM Host
              </div>
              <p className="mt-2 text-xl font-bold text-white">
                {Math.round(data.nodeStats.cpuUsage * 100)}% CPU · {memPct}% RAM
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Users className="h-4 w-4 text-amber-400" />
                Sesiones Activas / Usuarios
              </div>
              <p className="mt-2 text-xl font-bold text-white">
                {data.activeSessions.length} activas · {data.users.length} usuarios
              </p>
            </div>
          </div>
        )}

        {/* Formularios de creación */}
        <div className="grid gap-6 lg:grid-cols-2">
          <form
            onSubmit={handleCreateUser}
            className="space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-5"
          >
            <h2 className="font-semibold text-white">Nuevo Usuario</h2>
            <input
              required
              placeholder="Nombre completo"
              value={newUser.fullName}
              onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            />
            <input
              required
              type="email"
              placeholder="correo@dominio.com"
              value={newUser.email}
              onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                type="password"
                minLength={8}
                placeholder="Contraseña (min 8)"
                value={newUser.password}
                onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
              <select
                value={newUser.role}
                onChange={(e) => setNewUser({ ...newUser, role: e.target.value as 'ADMIN' | 'USER' })}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="USER">Usuario</option>
                <option value="ADMIN">Administrador</option>
              </select>
            </div>
            <button className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white hover:bg-indigo-500">
              Crear Usuario
            </button>
          </form>

          <form
            onSubmit={handleCreateAssignment}
            className="space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-5"
          >
            <h2 className="font-semibold text-white">Asignar VM / App Única</h2>
            <div className="grid grid-cols-2 gap-3">
              <select
                required
                value={newAssign.userId}
                onChange={(e) => setNewAssign({ ...newAssign, userId: e.target.value })}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              >
                {data?.users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.email})
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="Nombre App (ej. Adobe Premiere)"
                value={newAssign.name}
                onChange={(e) => setNewAssign({ ...newAssign, name: e.target.value })}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <select
                value={newAssign.guestOs}
                onChange={(e) =>
                  setNewAssign({ ...newAssign, guestOs: e.target.value as 'WINDOWS' | 'LINUX' })
                }
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="WINDOWS">Windows (RAIL)</option>
                <option value="LINUX">Linux (Kiosk)</option>
              </select>
              <input
                required
                placeholder="Nodo (pve)"
                value={newAssign.proxmoxNode}
                onChange={(e) => setNewAssign({ ...newAssign, proxmoxNode: e.target.value })}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
              <input
                required
                type="number"
                placeholder="VMID (101)"
                value={newAssign.proxmoxVmid}
                onChange={(e) => setNewAssign({ ...newAssign, proxmoxVmid: Number(e.target.value) })}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <input
                required
                placeholder="Usuario RDP VM"
                value={newAssign.rdpUsername}
                onChange={(e) => setNewAssign({ ...newAssign, rdpUsername: e.target.value })}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
              <input
                required
                type="password"
                placeholder="Password RDP VM"
                value={newAssign.rdpPassword}
                onChange={(e) => setNewAssign({ ...newAssign, rdpPassword: e.target.value })}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            {newAssign.guestOs === 'WINDOWS' && (
              <input
                placeholder="RemoteApp RAIL (ej. ||Photoshop)"
                value={newAssign.remoteAppProgram}
                onChange={(e) => setNewAssign({ ...newAssign, remoteAppProgram: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
            )}

            <button className="w-full rounded-lg bg-emerald-600 py-2 text-sm font-medium text-white hover:bg-emerald-500">
              Guardar Asignación
            </button>
          </form>
        </div>

        {/* Tabla de asignaciones */}
        {data && (
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            <h2 className="mb-3 font-semibold text-white">Asignaciones Configuradas</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2">Aplicación</th>
                    <th className="py-2">Usuario</th>
                    <th className="py-2">SO / Modo</th>
                    <th className="py-2">Proxmox VM</th>
                    <th className="py-2 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {data.assignments.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2.5 font-medium text-white">{a.name}</td>
                      <td className="py-2.5 text-slate-300">{a.user.email}</td>
                      <td className="py-2.5 text-slate-400">
                        {a.guestOs} {a.remoteAppProgram ? `(${a.remoteAppProgram})` : '(Openbox)'}
                      </td>
                      <td className="py-2.5 text-slate-300">
                        {a.proxmoxNode} / VM #{a.proxmoxVmid}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          onClick={() => api.forceStopVm(a.proxmoxNode, a.proxmoxVmid)}
                          className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2.5 py-1 text-rose-300 hover:bg-rose-500/25"
                        >
                          <PowerOff className="h-3.5 w-3.5" />
                          Forzar Stop
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
