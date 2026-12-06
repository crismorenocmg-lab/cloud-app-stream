# Cloud App Stream (Proxmox VE + guacd Headless)

Plataforma web **100% a medida** para streaming de aplicaciones aisladas (una sola aplicación por sesión) alojadas en VMs de **Proxmox VE**, diseñada bajo la **Opción 1** del plan arquitectónico:

- **Frontend (`apps/web`)**: Next.js 15 + React + TypeScript + Tailwind CSS + visor embebido `guacamole-common-js` con barra de transferencia drag-and-drop y panel de administración.
- **Backend Orquestador (`apps/api`)**: NestJS + TypeScript + Prisma (PostgreSQL) + cliente Proxmox VE API (auto-start, polling QEMU Guest Agent, auto-shutdown por inactividad) + túnel WebSocket `guacamole-lite` con tokens AES-256 efímeros.
- **Infraestructura (`infra/`)**: Docker Compose con PostgreSQL 16, Redis 7, `guacd` (headless, solo red interna) y Caddy (HTTPS automático).
- **Hardening de VMs (`scripts/vm-hardening/`)**: Scripts para configurar Windows RemoteApp (RAIL) y Linux `xrdp + Openbox Kiosk`.

## Inicio Rápido (Desarrollo Local)

1. Copia `.env.example` a `.env` y ajusta las variables (`PROXMOX_MOCK_MODE=true` permite probar todo el flujo localmente sin servidor Proxmox).
2. Levanta la infraestructura base:
   ```bash
   docker compose -f infra/docker-compose.yml up -d
   ```
3. Instala dependencias y prepara la base de datos:
   ```bash
   npm install
   npm --workspace=apps/api run prisma:generate
   npm --workspace=apps/api run prisma:push
   npm --workspace=apps/api run prisma:seed
   ```
4. Ejecuta backend y frontend:
   ```bash
   npm run dev:api
   npm run dev:web
   ```
   - Portal Web: `http://localhost:3000`
   - API REST: `http://localhost:4000/api`
   - Túnel WebSocket Streaming: `ws://localhost:8080`
   - Credenciales semilla: `admin@cloudapp.local` / `Admin123!` y `designer@cloudapp.local` / `User123!`
