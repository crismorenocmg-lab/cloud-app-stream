'use client';

import React, { useEffect, useRef, useState } from 'react';
import Guacamole from 'guacamole-common-js';
import {
  Download,
  FolderUp,
  Maximize2,
  Power,
  Upload,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { api, StartedSession } from '@/lib/api';

interface Props {
  session: StartedSession;
  onExit: () => void;
}

const GUAC_STATES: Record<number, string> = {
  0: 'Inactivo',
  1: 'Conectando...',
  2: 'Esperando VM...',
  3: 'Conectado',
  4: 'Desconectando...',
  5: 'Desconectado',
};

export function AppStreamViewer({ session, onExit }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const clientRef = useRef<InstanceType<typeof Guacamole.Client> | null>(null);
  const [connState, setConnState] = useState<number>(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showFiles, setShowFiles] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [downloads, setDownloads] = useState<Array<{ name: string; url: string }>>([]);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const tunnel = new Guacamole.WebSocketTunnel(session.wsUrl);
    const client = new Guacamole.Client(tunnel);
    clientRef.current = client;

    const display = client.getDisplay();
    const displayEl = display.getElement();
    container.innerHTML = '';
    container.appendChild(displayEl);

    const fitDisplayToContainer = () => {
      if (!container) return;
      const dw = display.getWidth();
      const dh = display.getHeight();
      if (!dw || !dh) return;
      const scale = Math.min(container.clientWidth / dw, container.clientHeight / dh);
      display.scale(scale);
    };

    display.onresize = fitDisplayToContainer;

    client.onstatechange = (state) => {
      setConnState(state);
    };

    client.onerror = (status) => {
      setErrorMsg(`Error de conexión (${status.code}): ${status.message || 'Verifica que guacd y la VM estén accesibles.'}`);
    };

    // Descarga automática de archivos guardados en el disco virtual de la VM
    client.onfile = (stream, mimetype, filename) => {
      const reader = new Guacamole.BlobReader(stream, mimetype);
      reader.onend = () => {
        const blob = reader.getBlob();
        const url = URL.createObjectURL(blob);
        setDownloads((prev) => [{ name: filename, url }, ...prev]);
        setShowFiles(true);
      };
    };

    const mouse = new Guacamole.Mouse(displayEl);
    mouse.onmousedown = mouse.onmouseup = mouse.onmousemove = (mouseState) => {
      const scale = display.getScale() || 1;
      mouseState.x = Math.round(mouseState.x / scale);
      mouseState.y = Math.round(mouseState.y / scale);
      client.sendMouseState(mouseState);
    };

    const keyboard = new Guacamole.Keyboard(document);
    keyboard.onkeydown = (keysym) => {
      client.sendKeyEvent(1, keysym);
      return false;
    };
    keyboard.onkeyup = (keysym) => {
      client.sendKeyEvent(0, keysym);
    };

    const handleResize = () => {
      if (!container) return;
      client.sendSize(container.clientWidth, container.clientHeight);
      fitDisplayToContainer();
    };
    window.addEventListener('resize', handleResize);

    client.connect(`token=${encodeURIComponent(session.streamToken)}`);

    // Heartbeat cada 60s para mantener la VM viva mientras el usuario trabaja
    const heartbeatTimer = setInterval(() => {
      api.heartbeat(session.sessionId).catch(() => {});
    }, 60_000);

    return () => {
      clearInterval(heartbeatTimer);
      window.removeEventListener('resize', handleResize);
      keyboard.onkeydown = null;
      keyboard.onkeyup = null;
      client.disconnect();
    };
  }, [session]);

  const uploadFileToVm = async (file: File) => {
    const client = clientRef.current;
    if (!client) return;

    setUploading(file.name);
    try {
      const stream = client.createFileStream(file.type || 'application/octet-stream', file.name);
      const writer = new Guacamole.ArrayBufferWriter(stream);
      const buffer = await file.arrayBuffer();
      const chunkSize = 4096;
      for (let offset = 0; offset < buffer.byteLength; offset += chunkSize) {
        writer.sendData(buffer.slice(offset, offset + chunkSize));
      }
      writer.sendEnd();
    } finally {
      setTimeout(() => setUploading(null), 800);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!session.enableDrive) return;
    const files = Array.from(e.dataTransfer.files);
    for (const file of files) {
      await uploadFileToVm(file);
    }
  };

  const handleCloseSession = async (shutdownVm: boolean) => {
    setClosing(true);
    try {
      clientRef.current?.disconnect();
      await api.endSession(session.sessionId, shutdownVm);
    } finally {
      setClosing(false);
      onExit();
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      {/* Barra superior minimalista de control de sesión */}
      <header className="flex items-center justify-between border-b border-slate-800 bg-slate-950/95 px-4 py-2 text-sm">
        <div className="flex items-center gap-3">
          <span className="font-semibold text-white">{session.appName}</span>
          <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
            {session.guestOs === 'WINDOWS' ? 'Windows RemoteApp' : 'Linux Kiosk'}
          </span>
          <span className="flex items-center gap-1.5 text-xs text-slate-400">
            {connState === 3 ? (
              <Wifi className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-amber-400" />
            )}
            {GUAC_STATES[connState] ?? 'Estado desconocido'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {session.enableDrive && (
            <button
              onClick={() => setShowFiles((v) => !v)}
              className="flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <FolderUp className="h-3.5 w-3.5 text-indigo-400" />
              Archivos ({downloads.length})
            </button>
          )}
          <button
            onClick={toggleFullscreen}
            className="rounded-md border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:bg-slate-800"
            title="Pantalla completa"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
          <button
            disabled={closing}
            onClick={() => handleCloseSession(true)}
            className="flex items-center gap-1.5 rounded-md bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-50"
          >
            <Power className="h-3.5 w-3.5" />
            {closing ? 'Apagando...' : 'Cerrar y Apagar VM'}
          </button>
        </div>
      </header>

      {/* Área de streaming de la aplicación aislada */}
      <div className="relative flex-1 overflow-hidden">
        <div ref={containerRef} className="flex h-full w-full items-center justify-center cursor-default" />

        {errorMsg && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 p-6">
            <div className="max-w-md rounded-xl border border-rose-500/30 bg-slate-900 p-6 text-center">
              <p className="mb-2 text-base font-semibold text-rose-400">Sesión interrumpida</p>
              <p className="mb-4 text-sm text-slate-300">{errorMsg}</p>
              <button
                onClick={() => handleCloseSession(false)}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
              >
                Volver al Dashboard
              </button>
            </div>
          </div>
        )}

        {/* Drawer lateral de Transferencia Drag & Drop */}
        {showFiles && (
          <aside className="absolute right-0 top-0 bottom-0 w-80 border-l border-slate-800 bg-slate-950/95 p-4 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-semibold text-white">Transferencia de Archivos</h3>
              <button onClick={() => setShowFiles(false)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="mb-4 flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-700 bg-slate-900/60 p-5 text-center hover:border-indigo-500">
              <Upload className="mb-2 h-6 w-6 text-indigo-400" />
              <span className="text-xs font-medium text-slate-200">
                {uploading ? `Subiendo ${uploading}...` : 'Arrastra archivos aquí o haz clic'}
              </span>
              <span className="mt-1 text-[11px] text-slate-400">
                Aparecerán en la unidad &quot;MisArchivosWeb&quot; dentro de tu app
              </span>
              <input
                type="file"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) uploadFileToVm(file);
                }}
              />
            </label>

            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Listos para descargar
              </h4>
              {downloads.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Guarda tus renders en la carpeta &quot;Download&quot; del disco virtual para bajarlos aquí.
                </p>
              ) : (
                <ul className="space-y-2">
                  {downloads.map((d, idx) => (
                    <li
                      key={`${d.name}-${idx}`}
                      className="flex items-center justify-between rounded-md bg-slate-900 px-3 py-2 text-xs"
                    >
                      <span className="truncate pr-2 text-slate-200">{d.name}</span>
                      <a
                        href={d.url}
                        download={d.name}
                        className="flex items-center gap-1 text-indigo-400 hover:text-indigo-300"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Bajar
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
