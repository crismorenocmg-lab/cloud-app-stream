'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Cpu,
  HardDrive,
  Layers,
  Loader2,
  LogOut,
  MonitorPlay,
  RefreshCw,
  Shield,
} from 'lucide-react';
import {
  api,
  AssignedApp,
  AuthUser,
  clearAuth,
  getStoredUser,
  getToken,
  StartedSession,
} from '@/lib/api';
import { AppStreamViewer } from '@/components/AppStreamViewer';

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [apps, setApps] = useState<AssignedApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<StartedSession | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadApps = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getMyApps();
      setApps(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!getToken()) {
      router.replace('/');
      return;
    }
    setUser(getStoredUser());
    loadApps();
  }, [router]);

  const handleLaunch = async (app: AssignedApp) => {
    setLaunchingId(app.id);
    setError(null);
    try {
      const started = await api.startSession(
        app.id,
        Math.max(1024, window.innerWidth),
        Math.max(768, window.innerHeight - 48),
      );
      setActiveSession(started);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLaunchingId(null);
    }
  };

  const handleLogout = () => {
    clearAuth();
    router.replace('/');
  };

  if (activeSession) {
    return (
      <AppStreamViewer
        session={activeSession}
        onExit={() => {
          setActiveSession(null);
          loadApps();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/70 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600/20 ring-1 ring-indigo-500/40">
              <Layers className="h-5 w-5 text-indigo-400" />
            </div>
            <div>
              <h1 className="text-base font-bold text-white">CloudApp Studio</h1>
              <p className="text-xs text-slate-400">{user?.fullName || user?.email}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {user?.role === 'ADMIN' && (
              <button
                onClick={() => router.push('/admin')}
                className="flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-300 hover:bg-indigo-500/20"
              >
                <Shield className="h-3.5 w-3.5" />
                Panel Admin
              </button>
            )}
            <button
              onClick={loadApps}
              className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800"
              title="Actualizar estado de VMs"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              Salir
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        <div className="mb-6">
          <h2 className="text-xl font-semibold text-white">Tus Aplicaciones Asignadas</h2>
          <p className="mt-1 text-sm text-slate-400">
            Cada aplicación arranca su máquina virtual bajo demanda en Proxmox y se apaga
            automáticamente al finalizar para optimizar recursos.
          </p>
        </div>

        {error && (
          <div className="mb-6 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20 text-slate-400">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            Consultando estado en Proxmox VE...
          </div>
        ) : apps.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-12 text-center">
            <p className="text-slate-300">No tienes aplicaciones asignadas todavía.</p>
            <p className="mt-1 text-xs text-slate-500">
              Solicita al administrador que asigne una VM a tu cuenta.
            </p>
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {apps.map((app) => {
              const isLaunching = launchingId === app.id;
              const isRunning = app.vmStatus === 'running';
              return (
                <div
                  key={app.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-6 transition hover:border-indigo-500/50"
                >
                  <div>
                    <div className="mb-4 flex items-start justify-between">
                      <span className="rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-indigo-300">
                        {app.guestOs === 'WINDOWS' ? 'Windows RemoteApp' : 'Linux Kiosk'}
                      </span>
                      <span
                        className={`flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          isRunning
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isRunning ? 'bg-emerald-400' : 'bg-slate-500'
                          }`}
                        />
                        {isRunning ? 'Encendida' : 'En reposo'}
                      </span>
                    </div>

                    <h3 className="text-lg font-semibold text-white">{app.name}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                      {app.description || 'Entorno aislado de una sola aplicación.'}
                    </p>

                    <div className="mt-4 flex flex-wrap gap-3 text-[11px] text-slate-400">
                      <span className="flex items-center gap-1">
                        <Cpu className="h-3.5 w-3.5 text-slate-500" />
                        VM #{app.proxmoxVmid} ({app.proxmoxNode})
                      </span>
                      {app.enableDrive && (
                        <span className="flex items-center gap-1">
                          <HardDrive className="h-3.5 w-3.5 text-slate-500" />
                          Drag &amp; Drop activo
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    disabled={launchingId !== null}
                    onClick={() => handleLaunch(app)}
                    className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {isLaunching ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Iniciando VM en Proxmox...
                      </>
                    ) : (
                      <>
                        <MonitorPlay className="h-4 w-4" />
                        Abrir Aplicación
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
