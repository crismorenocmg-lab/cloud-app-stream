# Walkthrough: Cloud App Stream (Opción 1 — Proxmox VE + `guacd` Headless)

Se ha implementado la arquitectura completa de la **Opción 1** en [cloud-app-stream](file:///z:/projects/cloud-app-stream/README.md) usando **100% TypeScript (`Next.js` + `NestJS`)** con integración a la API de Proxmox VE, túnel headless `guacamole-lite` / `guacd`, aislamiento *single-app* y transferencia de archivos *drag-and-drop* en el navegador.

---

## Componentes Implementados

### 1. Infraestructura y Hardening de VMs
- **Stack Docker**: [docker-compose.yml](file:///z:/projects/cloud-app-stream/infra/docker-compose.yml) (PostgreSQL 16, Redis 7, `guacd` headless expuesto solo en `127.0.0.1:4822` y Caddy 2 con TLS automático en [Caddyfile](file:///z:/projects/cloud-app-stream/infra/Caddyfile)).
- **Variables de entorno**: [.env.example](file:///z:/projects/cloud-app-stream/.env.example) con modo simulación (`PROXMOX_MOCK_MODE=true`) para pruebas locales y configuración real de `PVEAPIToken` para Proxmox.
- **Hardening Windows Single-App (RemoteApp RAIL)**: [windows-single-app-setup.ps1](file:///z:/projects/cloud-app-stream/scripts/vm-hardening/windows-single-app-setup.ps1) habilita RDP/NLA, registra el binario en `TSAppAllowList`, verifica QEMU Guest Agent y documenta las políticas MLGPO/AppLocker.
- **Hardening Linux Single-App (`xrdp` + Openbox Kiosk)**: [linux-single-app-setup.sh](file:///z:/projects/cloud-app-stream/scripts/vm-hardening/linux-single-app-setup.sh) instala `qemu-guest-agent`, `xrdp` y `openbox` sin menú contextual ni atajos de sistema, lanzando únicamente el binario asignado.

### 2. Backend Orquestador (`apps/api` — NestJS + Prisma)
- **Modelo de Datos**: [schema.prisma](file:///z:/projects/cloud-app-stream/apps/api/prisma/schema.prisma) (`User`, `AppVmAssignment`, `StreamSession`, `AuditLog`) y semilla inicial en [seed.ts](file:///z:/projects/cloud-app-stream/apps/api/prisma/seed.ts).
- **Orquestador Proxmox VE**: [proxmox.service.ts](file:///z:/projects/cloud-app-stream/apps/api/src/proxmox/proxmox.service.ts) con `startVm`, `shutdownVm`, `getVmStatus`, `getVmIpViaGuestAgent`, `waitForVmReady` y telemetría `getNodeStats`.
- **Motor Streaming Headless**: [guac-token.service.ts](file:///z:/projects/cloud-app-stream/apps/api/src/streaming/guac-token.service.ts) (cifrado AES-256-CBC de tokens efímeros con `remote-app` RAIL para Windows y disco virtual `MisArchivosWeb` aislado por usuario) y [guac-tunnel.service.ts](file:///z:/projects/cloud-app-stream/apps/api/src/streaming/guac-tunnel.service.ts) (`guacamole-lite`).
- **Ciclo de Vida y Auto-Apagado**: [sessions.service.ts](file:///z:/projects/cloud-app-stream/apps/api/src/sessions/sessions.service.ts) enciende la VM bajo demanda, recibe `heartbeat` cada 60s y ejecuta un cron (`reapIdleSessions`) que apaga VMs inactivas automáticamente.
- **Autenticación y Administración**: [auth.service.ts](file:///z:/projects/cloud-app-stream/apps/api/src/auth/auth.service.ts) (JWT + bcrypt + auditoría) y [admin.service.ts](file:///z:/projects/cloud-app-stream/apps/api/src/admin/admin.service.ts) (gestión de usuarios, asignaciones y `forceStopVm`).

### 3. Portal Web 100% a Medida (`apps/web` — Next.js 15 + Tailwind)
- **Login**: [page.tsx](file:///z:/projects/cloud-app-stream/apps/web/src/app/page.tsx)
- **Dashboard de Usuario**: [dashboard/page.tsx](file:///z:/projects/cloud-app-stream/apps/web/src/app/dashboard/page.tsx) muestra exclusivamente las aplicaciones asignadas al usuario con su estado en vivo en Proxmox.
- **Visor Single-App Embebido**: [AppStreamViewer.tsx](file:///z:/projects/cloud-app-stream/apps/web/src/components/AppStreamViewer.tsx) integra `guacamole-common-js` a pantalla completa, barra minimalista colapsable, drawer de **subida Drag & Drop y descarga directa de renders** (`createFileStream` / `onfile`), heartbeat automático y botón de apagado limpio de VM.
- **Panel Admin**: [admin/page.tsx](file:///z:/projects/cloud-app-stream/apps/web/src/app/admin/page.tsx) con telemetría CPU/RAM del nodo Proxmox, creación de usuarios/asignaciones y apagado forzado de VMs.

---

## Resultados de Verificación

> [!NOTE]
> Al intentar ejecutar `npm install` directamente sobre la unidad mapeada de red `z:\`, npm arrojó errores de escritura SMB (`TAR_ENTRY_ERROR EBADF`). La verificación completa de dependencias, Prisma, tests unitarios y compilación de producción se ejecutó en una copia local en SSD y pasó al 100%.

| Verificación | Comando | Resultado |
| :--- | :--- | :--- |
| **Prisma Client** | `npm --workspace=apps/api run prisma:generate` | ✔ Generado correctamente (v6.19.3) |
| **Tests Unitarios API** | `npm run test:api` | ✔ **2/2 suites, 5/5 tests pasados** ([proxmox.service.spec.ts](file:///z:/projects/cloud-app-stream/apps/api/src/proxmox/proxmox.service.spec.ts), [guac-token.service.spec.ts](file:///z:/projects/cloud-app-stream/apps/api/src/streaming/guac-token.service.spec.ts)) |
| **Build Producción API** | `npm --workspace=apps/api run build` | ✔ `nest build` completado sin errores |
| **Build Producción Web** | `npm --workspace=apps/web run build` | ✔ `next build` + TypeScript + ESLint sin errores (rutas `/`, `/dashboard`, `/admin`) |

---

## Próximos Pasos para Desplegar en tu Servidor Proxmox

1. **Clonar/Copiar a tu VM Control Plane en Linux** (recomendado ejecutar `npm install` en disco local de la VM Linux, no sobre SMB).
2. **Configurar `.env`** a partir de [.env.example](file:///z:/projects/cloud-app-stream/.env.example):
   - Cambiar `PROXMOX_MOCK_MODE=false`, `PROXMOX_HOST`, `PROXMOX_NODE`, `PROXMOX_TOKEN_ID` y `PROXMOX_TOKEN_SECRET`.
   - Generar claves seguras de 32 caracteres para `JWT_SECRET` y `GUAC_CRYPT_KEY`.
3. **Levantar infraestructura y BD**:
   ```bash
   docker compose -f infra/docker-compose.yml up -d
   npm install
   npm --workspace=apps/api run prisma:generate
   npm --workspace=apps/api run prisma:push
   npm --workspace=apps/api run prisma:seed
   ```
4. **Preparar tus plantillas VM en Proxmox**:
   - En Windows: ejecutar [windows-single-app-setup.ps1](file:///z:/projects/cloud-app-stream/scripts/vm-hardening/windows-single-app-setup.ps1) como Administrador.
   - En Linux: ejecutar [linux-single-app-setup.sh](file:///z:/projects/cloud-app-stream/scripts/vm-hardening/linux-single-app-setup.sh) con `sudo`.
5. **Exponer a Internet con HTTPS**: activar el perfil `production` de Caddy (`docker compose -f infra/docker-compose.yml --profile production up -d`) o apuntar un **Cloudflare Tunnel** hacia `http://localhost:3000`, `http://localhost:4000/api` y `ws://localhost:8080`.
