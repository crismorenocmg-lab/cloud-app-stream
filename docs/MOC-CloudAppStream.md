---
id: moc-cloud-app-stream
title: MOC — Cloud App Stream (Proxmox VE + Single-App Web)
type: project-moc
status: in-progress
tags:
  - proyecto/cloud-app-stream
  - infra/proxmox
  - arquitectura/vdi
  - stack/nextjs
  - stack/nestjs
created: 2026-12-05
---

# MOC — Cloud App Stream

> [!summary] Resumen Ejecutivo
> Plataforma web **100% a medida** (`Next.js` + `NestJS` + `guacd` headless) que permite a usuarios con PCs de bajos requisitos iniciar sesión desde cualquier navegador y usar **únicamente su aplicación asignada** (Windows RemoteApp RAIL o Linux `xrdp` + Openbox Kiosk) corriendo en VMs bajo demanda sobre **Proxmox VE**.

## Notas y Documentación del Proyecto
- [[01-plan-arquitectonico|Plan Arquitectónico (3 Opciones, Stack y Etapas)]]
- [[02-walkthrough-despliegue|Walkthrough Técnico y Guía de Despliegue]]

## Decisiones Arquitectónicas Tomadas (ADR)
- **Opción elegida**: Opción 1 (`guacd` headless embebido con `guacamole-lite` + `guacamole-common-js`).
- **Stack**: 100% TypeScript (`Next.js 15` + `NestJS 11` + `Prisma/PostgreSQL` + `Redis`).
- **Hardware actual / futuro**: CPU-only hoy, preparado para escalar a GPU dedicada (PCIe Passthrough / vGPU) sin rehacer el portal.
- **Ciclo de vida**: Auto-start bajo demanda + polling QEMU Guest Agent + Auto-shutdown tras inactividad.
- **Transferencia de archivos**: Disco virtual RDP (`MisArchivosWeb`) con Drag & Drop directo en el navegador.

## Próximos Pasos en el Servidor Proxmox Destino
- [ ] Subir este repositorio a Git central (GitHub/Gitea privado).
- [ ] Clonar en la VM Linux Control Plane del servidor Proxmox destino.
- [ ] Configurar `.env` con `PROXMOX_MOCK_MODE=false` y `PVEAPIToken`.
- [ ] Ejecutar `scripts/vm-hardening/windows-single-app-setup.ps1` en plantilla Windows y `linux-single-app-setup.sh` en plantilla Linux.
- [ ] Probar flujo completo y escape testing single-app.
