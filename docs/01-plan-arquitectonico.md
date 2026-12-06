# Plan Arquitectónico: Plataforma Web de Streaming de Aplicaciones Aisladas sobre Proxmox VE

## Descripción del Objetivo y Requisitos Validados

El objetivo es diseñar y construir una **plataforma web 100% a medida** conectada a un servidor físico con **Proxmox VE**, donde usuarios con equipos de bajos requisitos puedan iniciar sesión desde cualquier navegador en Internet y ejecutar **únicamente la aplicación asignada** (por ejemplo, Adobe Photoshop/Premiere, Blender, AutoCAD, etc.) sin poder acceder al escritorio, terminal, explorador de archivos del sistema ni a otras aplicaciones de la VM.

### Requisitos Definidos en la Entrevista (`/grill-me`)

| Dimensión | Requisito Confirmado |
| :--- | :--- |
| **Hipervisor** | Proxmox VE en servidor físico con acceso administrativo total. |
| **Hardware actual / futuro** | **Solo CPU actualmente**, con arquitectura preparada para escalar a **GPU dedicada** (PCIe Passthrough / vGPU) en el futuro sin rehacer el portal. |
| **Apps y SO invitados** | **Mixto**: aplicaciones de Windows (ej. suite Adobe) y aplicaciones de Linux según el usuario. |
| **Concurrencia y ciclo de vida** | **1 a 10 usuarios simultáneos**, con **encendido y apagado automático bajo demanda** vía API de Proxmox para optimizar RAM y CPU. |
| **Transferencia de archivos** | Integrada en el navegador (**arrastrar y soltar / disco virtual**) para subir proyectos y descargar renders. |
| **Acceso de red** | Acceso desde **Internet público** con dominio propio y HTTPS (sin requerir VPN al usuario final). |
| **Desarrollo y licencias** | **Desarrollo 100% a medida** del portal web y orquestador. Disposición a comprar licencias solo donde sea estrictamente necesario (SO, Adobe, CALs si aplica), evitando licencias innecesarias de plataformas comerciales de VDI. |

---

## Arquitectura Base Común (Independiente de la Opción Elegida)

Las tres opciones comparten una **arquitectura desacoplada en 4 capas**, lo que permite que el portal web 100% a medida y el orquestador de Proxmox permanezcan intactos incluso si en el futuro migras el motor de streaming o agregas GPUs.

```mermaid
flowchart LR
    U["Usuario (Navegador Web)"] -->|HTTPS / WSS| RP["Reverse Proxy / Cloudflare Tunnel"]
    RP --> FE["Portal Web a Medida (Next.js / React)"]
    RP --> BE["Backend Orquestador (FastAPI / NestJS)"]
    RP --> GW["Motor de Streaming (Guacamole / WebRTC)"]

    BE -->|REST API + Tokens| PVE["Proxmox VE API"]
    BE -->|Estado y Usuarios| DB["PostgreSQL + Redis"]
    BE -->|Token Efímero de Sesión| GW

    PVE -->|Start / Stop / QEMU Agent| VM1["VM Windows (Single App)"]
    PVE -->|Start / Stop / QEMU Agent| VM2["VM / LXC Linux (Single App)"]
    GW -->|RDP RAIL / WebRTC / VNC| VM1
    GW -->|xrdp / Selkies / KasmVNC| VM2
```

### Flujo de Sesión Bajo Demanda (Auto-Start / Auto-Stop)

```mermaid
sequenceDiagram
    actor User as Usuario (Web)
    participant Portal as Portal Web + Backend
    participant Proxmox as Proxmox VE API
    participant Engine as Motor Streaming
    participant VM as VM Asignada

    User->>Portal: 1. Login (Email + Password / MFA)
    Portal->>Portal: 2. Valida credenciales y app/VM asignada
    User->>Portal: 3. Clic en "Abrir [Aplicación]"
    Portal->>Proxmox: 4. Verifica estado VM (stopped -> POST /start)
    Proxmox->>VM: 5. Arranca VM
    Portal->>Proxmox: 6. Polling a QEMU Guest Agent (IP y servicio listo)
    Portal->>Engine: 7. Genera token efímero de sesión (1 solo uso, TTL 60s)
    Portal->>User: 8. Monta canvas de streaming en el navegador
    User->>Engine: 9. Conecta por WSS/WebRTC y usa SOLO su app
    Note over Portal,VM: Tras N minutos sin conexión activa (idle timeout)
    Portal->>Proxmox: 10. Shutdown limpio (ACPI / Guest Agent) para liberar RAM/CPU
```

---

## Fundamento de Seguridad: Cómo Garantizar el Aislamiento "Una Sola App"

> [!IMPORTANT]
> Ocultar la barra de tareas no es suficiente. Un usuario en Photoshop o Blender puede abrir el diálogo "Archivo -> Abrir", escribir `cmd.exe` o `C:\Windows\System32` y escapar al sistema si no se aplican controles en capas (*Defense in Depth*).

Para lograr un aislamiento real tanto en Windows como en Linux, todas las opciones deben implementar estas 4 capas en las plantillas de VM:

1. **Capa de Sesión (Shell / RemoteApp)**:
   - **Windows**: Lanzamiento exclusivo vía **RDP RemoteApp (RAIL)** (la app corre sin `explorer.exe` ni escritorio) o **Shell Replacement** (reemplazar `explorer.exe` por el binario de la app en `HKCU\Software\Microsoft\Windows NT\CurrentVersion\Winlogon\Shell`).
   - **Linux**: Sesión gráfica sin entorno de escritorio (sin GNOME/KDE); solo un gestor de ventanas mínimo en modo kiosco (**Openbox** sin menú contextual ni atajos `Alt+F2`/`Ctrl+Alt+T`, o **Cage** en Wayland) que lanza únicamente el binario asignado y cierra la sesión si la app se cierra.
2. **Capa de Políticas del SO (Hardening)**:
   - **Windows**: GPO local + **AppLocker / WDAC** (lista blanca estricta: solo puede ejecutarse la app asignada y sus procesos hijos firmados; bloqueo de `cmd.exe`, `powershell.exe`, `regedit`, `taskmgr`, Panel de Control, `Win+R`).
   - **Linux**: Usuario sin privilegios (`no sudo`), `AppArmor` o `Firejail`/bubblewrap restringiendo lectura/escritura exclusivamente a `/home/user/workspace`.
3. **Capa de Red de la VM**:
   - VLAN aislada en Proxmox (`vmbr1` sin acceso a la red de administración de Proxmox ni entre VMs).
   - Firewall de Proxmox por VM: bloqueo de salida a Internet si la app no lo requiere (o whitelist exclusiva a servidores de licencias como `*.adobe.io` si usa Creative Cloud).
4. **Capa de Almacenamiento (Sandbox de Archivos)**:
   - El usuario solo tiene permisos de lectura/escritura en una carpeta dedicada (`Z:\MisProyectos` o disco virtual redireccionado del navegador), ocultando unidades del sistema (`C:\`) mediante política de Windows (`NoViewOnDrive` / `NoDrives`).

---

## Stack Tecnológico Recomendado para el Desarrollo 100% a Medida

Este stack sirve como base común para las 3 opciones (solo cambia la capa de *Motor de Streaming*):

| Capa | Tecnología Recomendada | Alternativa Válida | Justificación |
| :--- | :--- | :--- | :--- |
| **Frontend (Portal Web)** | **Next.js (React + TypeScript) + Tailwind CSS** | Vue 3 / Nuxt 3 | Ecosistema maduro, excelente manejo de WebSockets/WebRTC y UI moderna para panel usuario + panel admin. |
| **Backend & Orquestador** | **FastAPI (Python)** o **NestJS (Node.js/TS)** | Go (Fiber/Gin) | FastAPI destaca por `proxmoxer` (SDK maduro para Proxmox) y async nativo; NestJS destaca si quieres unificar todo en TypeScript y usar `guacamole-lite` directamente. |
| **Base de Datos y Colas** | **PostgreSQL + Redis** | SQLite (solo MVP muy pequeño) | PostgreSQL para usuarios, VMs, asignaciones y auditoría; Redis para estados de sesión, heartbeats de inactividad y tokens efímeros. |
| **Autenticación** | **Auth propio con JWT + Refresh + MFA (TOTP)** o **Keycloak** | Authentik | Control total en desarrollo a medida; MFA es crítico al exponer acceso a VMs en Internet público. |
| **Proxy / Acceso Público** | **Caddy o Nginx Proxy Manager + Cloudflare (DNS/WAF)** | Cloudflare Tunnel (`cloudflared`) | TLS automático, soporte sólido de WebSockets largos y protección DDoS. *(Nota: WebRTC puro en Opción 2 requiere puertos UDP o TURN, no pasa por Cloudflare Tunnel gratuito).* |
| **Infraestructura Proxmox** | **Proxmox VE API + QEMU Guest Agent + Cloud-Init / Sysprep** | Terraform + Ansible | Permite clonar plantillas, arrancar/apagar VMs, consultar IP real y monitorear CPU/RAM en tiempo real desde tu portal. |

---

## Análisis de las 3 Opciones de Arquitectura

### Opción 1 (Recomendada): Portal a Medida + Motor `guacd` Headless (Apache Guacamole Embebido) + Windows RemoteApp (RAIL) & Linux xrdp Kiosk

En esta arquitectura **NO usas la interfaz web de Guacamole**. Solo despliegas el demonio en C `guacd` (que traduce RDP/VNC a un protocolo HTML5 optimizado) y lo conectas directamente a tu propio frontend React/Next.js usando el SDK oficial `guacamole-common-js` y un túnel WebSocket en tu backend (`guacamole-lite` en Node.js o puente Python).

- **Cómo funciona en Windows**: Usa **RDP RemoteApp (RAIL)** (habilitable en Windows Pro mediante RemoteApp Tool/registro o oficialmente en Windows Server). El usuario ve **únicamente la ventana de Adobe/app** flotando a pantalla completa en su navegador, sin escritorio ni barra de tareas.
- **Cómo funciona en Linux**: VM o contenedor con **xrdp + Openbox Kiosk** lanzando solo la app asignada.
- **Transferencia de archivos**: **Nativa en el protocolo** (`enable-drive: true` en RDP). El usuario arrastra un archivo al navegador, sube a una carpeta virtual (`G:\` o `Guacamole Drive`) dentro de la app, renderiza allí y al guardar o pulsar descargar lo baja directo desde el navegador.
- **Rendimiento CPU-only**: Excelente. RDP transmite comandos gráficos y regiones modificadas (no codifica video completo 60fps todo el tiempo), por lo que consume muy poca CPU en el servidor hoy y funciona fluido incluso en conexiones de Internet lentas.
- **Escalamiento futuro a GPU**: Al añadir GPU a Proxmox (passthrough o vGPU), Windows/Linux aceleran el render de Adobe/Blender internamente y RDP puede activar codificación H.264/AVC444 por hardware.

#### Etapas de Implementación — Opción 1

1. **Etapa 1: Infraestructura Base Proxmox y Red Segura**
   - Crear bridge/VLAN aislada (`vmbr1`) con DHCP/DNS interno y reglas de Firewall Proxmox (aislamiento entre VMs y bloqueo hacia la LAN de administración).
   - Crear usuario/API Token dedicado en Proxmox con permisos mínimos (`VM.Audit`, `VM.PowerMgmt`, `VM.Monitor`).
   - Desplegar una VM de servicios ("Control Plane") con Docker/Compose para tu stack web y `guacd`.
2. **Etapa 2: Plantillas Golden (Windows y Linux) con Hardening Single-App**
   - **Plantilla Windows**: Instalar `qemu-guest-agent`, habilitar RDP, configurar RemoteApp (RAIL) y crear script de hardening (AppLocker whitelist, bloqueo de `cmd`/`powershell`/`taskmgr`, ocultar disco `C:\`).
   - **Plantilla Linux**: Instalar `qemu-guest-agent`, `xrdp`, `openbox` (configuración vacía sin menú/atajos) y script `.xsession` que ejecuta únicamente la app objetivo + `AppArmor`.
   - Configurar plantillas clonables en Proxmox para aprovisionar nuevas VMs en minutos.
3. **Etapa 3: Motor de Streaming Headless (`guacd`) y Transferencia de Archivos**
   - Desplegar `guacd` en red interna (nunca expuesto a Internet).
   - Implementar el puente WebSocket autenticado en tu backend (usando tokens cifrados generados dinámicamente con la IP obtenida del QEMU Guest Agent y el parámetro `remote-app: "||AppName"`).
   - Habilitar `enable-drive` con cuota por usuario (ej. 10–50 GB) y limpieza controlada al cerrar sesión.
4. **Etapa 4: Backend Orquestador Proxmox y Gestión de Usuarios**
   - Modelo de datos en PostgreSQL: `users`, `apps`, `vms`, `user_vm_assignments`, `sessions`, `audit_logs`.
   - Orquestador de ciclo de vida: endpoint `POST /sessions/start` que enciende la VM vía Proxmox API, espera a que el QEMU Guest Agent responda y el puerto 3389 esté listo, y emite el token de conexión.
   - Worker en segundo plano (Celery/BullMQ + Redis): detecta desconexiones y tras *X* minutos de inactividad envía `ACPI shutdown` a la VM.
5. **Etapa 5: Frontend Portal Web 100% a Medida**
   - Pantalla de Login (con MFA opcional) y Dashboard de usuario mostrando **solo sus apps asignadas** con estado en vivo (*Apagada / Iniciando... / Lista*).
   - Vista de ejecución de app a pantalla completa con barra superior minimalista colapsable: botón de **Subir/Descargar archivos**, estado de red, pantalla completa y botón **Cerrar y apagar sesión**.
   - Panel de Administración: asignar VMs/apps a usuarios, ver consumo CPU/RAM de Proxmox en vivo, forzar apagado y revisar logs de acceso.
6. **Etapa 6: Exposición Pública HTTPS, Hardening y Pruebas de Escape**
   - Configurar dominio + Reverse Proxy (Caddy/Nginx) o **Cloudflare Tunnel** (100% compatible porque todo el tráfico de `guacd` es HTTPS/WSS puro).
   - Pruebas de seguridad ("escape testing"): intentar abrir consola, navegar a `C:\`, usar `Ctrl+Shift+Esc`, `Win+R` desde diálogos de la app.
   - *(Futuro)*: Añadir GPU a Proxmox -> configurar PCIe Passthrough -> activar aceleración CUDA/OpenCL dentro de la VM sin tocar el portal.

---

### Opción 2: Portal a Medida + Streaming WebRTC de Baja Latencia (Selkies-GStreamer / Sunshine + Moonlight-Web / KasmVNC)

Esta opción prioriza **fluidez de video y audio en tiempo real (30–60 FPS)** sobre WebRTC/WebSockets de baja latencia, ideal si los usuarios van a hacer **edición de video intensiva (Premiere/DaVinci/After Effects)** o **modelado 3D interactivo (Blender)** donde RDP tradicional puede sentirse menos fluido en reproducción de timeline.

- **Cómo funciona en Linux**: **Selkies-GStreamer** (WebRTC nativo) o **KasmVNC** corriendo en la VM/contenedor con un gestor de ventanas kiosco de 1 sola app.
- **Cómo funciona en Windows**: **Sunshine** (host open-source de streaming) + cliente web WebRTC (o **Selkies-GStreamer** para Windows / **Parsec-like WebRTC**) + **Shell Replacement / Kiosk Mode** en Windows para que solo se cargue la aplicación.
- **Transferencia de archivos**: Selkies y KasmVNC incluyen panel de subida/descarga en navegador; para Windows con Sunshine, se requiere un **micro-agente propio de archivos** (o carpeta SMB/WebDAV integrada en una barra lateral de tu portal web) para drag-and-drop.
- **Rendimiento CPU-only**: **Alto consumo de CPU**. Codificar video H.264/VP8 en tiempo real por software (x264) para 5–10 usuarios simultáneos más la app de Adobe/render puede saturar rápidamente la CPU del servidor hasta que se instale una GPU.
- **Red Pública**: WebRTC requiere abrir puertos UDP y desplegar un servidor **Coturn (STUN/TURN)** propio para usuarios detrás de NAT estrictos/redes corporativas (no funciona bien solo detrás de Cloudflare Tunnel gratuito).

#### Etapas de Implementación — Opción 2

1. **Etapa 1: Infraestructura Proxmox + Red con Soporte WebRTC (STUN/TURN)**
   - Configurar VLAN aislada en Proxmox y reservar IP pública / puertos UDP para **Coturn** (servidor STUN/TURN necesario para WebRTC sobre Internet).
   - Configurar API Token de Proxmox y VM de Control Plane.
2. **Etapa 2: Plantillas VM con Agentes de Streaming WebRTC y Modo Kiosco**
   - **Linux**: Instalar Xorg dummy/Xvfb + Openbox Kiosk + **Selkies-GStreamer** (o KasmVNC) configurado para arrancar en modo single-app.
   - **Windows**: Instalar Virtual Display Driver (IDD, necesario al no tener monitor físico ni GPU) + **Shell Replacement** (reemplazar `explorer.exe` por wrapper de la app) + agente de streaming WebRTC + AppLocker.
3. **Etapa 3: Capa de Transferencia de Archivos Propia**
   - Como Sunshine/WebRTC puro en Windows no tiene disco virtual RDP nativo, implementar un **servicio de archivos integrado en el portal** (ej. SFTP/WebDAV/SMB montado en `Z:\` de la VM y expuesto vía API REST en tu frontend con barra drag-and-drop).
4. **Etapa 4: Backend Orquestador Proxmox + Señalización WebRTC**
   - Desarrollar el orquestador (encendido/apagado automático bajo demanda vía Proxmox API + QEMU Guest Agent).
   - Implementar el servidor de señalización WebRTC (intercambio SDP/ICE autenticado con JWT) para que el navegador se conecte solo a la VM asignada.
5. **Etapa 5: Frontend Portal Web a Medida con Reproductor WebRTC**
   - Construir Login, Dashboard de apps, panel Admin y el visor WebRTC embebido con controles de bitrate adaptativo, audio bidireccional, teclado/ratón y drawer lateral para subir/descargar archivos.
6. **Etapa 6: Optimización de Codecs y Migración a GPU**
   - Ajustar presets de codificación por software (`ultrafast` / límite de FPS a 24–30 mientras sea CPU-only).
   - *(Futuro)*: Al añadir GPU NVIDIA/AMD, cambiar el pipeline de Selkies/Sunshine a `NVENC`/`VAAPI` para obtener 60 FPS con <5% de uso de CPU en codificación.

---

### Opción 3: Arquitectura Híbrida Empresarial (Portal a Medida + Windows Server RDS Multi-Sesión + Linux VMs/LXC + `guacd`)

Si en lugar de mantener 10 VMs completas de Windows (que consumen ~4–8 GB de RAM cada una solo en el SO) prefieres **alta densidad, licenciamiento 100% oficial de Microsoft para RemoteApp y menor mantenimiento de Windows**, esta opción usa **Windows Server con Remote Desktop Services (RDS)** para apps Windows y contenedores/VMs Linux para apps Linux, todo oculto detrás de tu portal web 100% a medida.

- **Cómo funciona en Windows**: 1 o 2 VMs de **Windows Server 2022/2025** con rol **RDS Session Host + RemoteApp oficial**. Múltiples usuarios se conectan simultáneamente a la misma VM potente, cada uno en su sesión aislada viendo **solo su app asignada** (nativamente soportado y licenciado por Microsoft con **RDS User CALs**).
- **Cómo funciona en Linux**: VMs o contenedores LXC ligeros en Proxmox bajo demanda (con `xrdp` o `KasmVNC`).
- **Orquestación inteligente**: Si no hay usuarios Windows conectados, el orquestador apaga la VM de Windows Server automáticamente; si entran 1 a 10 usuarios, todos comparten los recursos de la VM potente (ideal cuando un usuario está editando y otro renderizando).
- **Transferencia de archivos**: Nativa vía RDP Drive Redirection en `guacd` embebido en tu portal web, más aislamiento por carpeta de perfil de usuario (`FSLogix` o cuotas NTFS por usuario).
- **Licenciamiento**: Requiere comprar licencia de **Windows Server Standard** + **RDS User CALs** (paquete de 5 o 10 usuarios) + licencias de Adobe (Creative Cloud for Teams / Named User).

#### Etapas de Implementación — Opción 3

1. **Etapa 1: Infraestructura Proxmox y Directorio de Identidad**
   - Configurar red aislada en Proxmox y API Token.
   - Desplegar un controlador de dominio ligero (**Samba AD DC** en LXC o Windows Server AD) requerido por Microsoft RDS para autenticar usuarios y aplicar GPOs centralizadas.
2. **Etapa 2: Configuración de Windows Server RDS (RemoteApp Oficial)**
   - Crear VM potente de Windows Server en Proxmox, instalar roles **RDS Session Host** y **RD Licensing** (cargar RDS CALs).
   - Publicar cada aplicación como **RemoteApp Collection** con permisos por grupo de usuario (ej. grupo `App-Photoshop`, grupo `App-Premiere`).
   - Aplicar GPOs de hardening (AppLocker, ocultar unidades, cuotas de disco por usuario, timeout de sesión inactiva).
3. **Etapa 3: Plantillas Linux Ligeras (LXC / VMs) para Apps Linux**
   - Configurar contenedores LXC o VMs Linux con `xrdp` + Openbox Kiosk para las aplicaciones de Linux, gestionados bajo demanda por el orquestador.
4. **Etapa 4: Backend Orquestador + Motor `guacd` Embebido**
   - Backend a medida (FastAPI/NestJS) conectado a Proxmox API, AD/LDAP (o mapeo de usuarios del portal a cuentas AD) y `guacd`.
   - Lógica de auto-encendido: al conectarse el primer usuario Windows enciende la VM RDS; al desconectarse el último (tras idle timeout) la apaga. Para Linux, enciende/apaga la VM individual.
5. **Etapa 5: Frontend Portal Web 100% a Medida**
   - Portal unificado: el usuario no sabe si su app corre en Windows RDS o en Linux Proxmox; solo hace clic en el ícono de su app, trabaja a pantalla completa y arrastra archivos para subir/descargar.
   - Panel Admin con gestión de usuarios, asignación de apps, métricas de Proxmox y auditoría.
6. **Etapa 6: Seguridad Pública y Escalamiento a GPU (DDA / vGPU)**
   - Exponer vía Reverse Proxy + HTTPS / Cloudflare Tunnel.
   - *(Futuro)*: Al añadir una GPU dedicada a Proxmox, asignarla mediante PCIe Passthrough a la VM de Windows Server RDS para que **todos los usuarios concurrentes de RDS compartan la aceleración de esa única GPU** (una gran ventaja sobre 1 GPU por VM).

---

## Tabla Comparativa de las 3 Opciones

| Criterio | Opción 1: `guacd` Embebido + VMs Individuales (RAIL/xrdp) | Opción 2: WebRTC (Selkies / Sunshine) + VMs | Opción 3: Híbrida Windows Server RDS + Linux + `guacd` |
| :--- | :--- | :--- | :--- |
| **Aislamiento "1 sola app"** | Muy alto (RemoteApp RAIL + AppLocker + Openbox) | Medio-Alto (requiere Shell Replacement custom en Windows) | Máximo (RemoteApp oficial de Microsoft + GPO + AD) |
| **Rendimiento CPU-only (Hoy)** | **Excelente** (bajo overhead de red y CPU) | Regular (codificar video por CPU compite con el render) | **Excelente** (comparte RAM/CPU entre usuarios en 1 VM) |
| **Rendimiento futuro con GPU** | Muy bueno (1 GPU por VM o vGPU + RDP H.264) | **Excelente** (60 FPS WebRTC con NVENC/VAAPI) | **Muy bueno** (1 sola GPU compartida entre todos los usuarios RDS) |
| **Transferencia Drag & Drop** | Nativa en navegador (RDP Virtual Drive) | Nativa en Linux; requiere agente propio en Windows | Nativa en navegador (RDP Virtual Drive) |
| **Consumo de RAM en Proxmox (10 usuarios)** | Alto (~40–80 GB si hay 10 VMs Windows simultáneas) | Alto (~40–80 GB si hay 10 VMs simultáneas) | **Bajo-Medio** (~24–48 GB total compartiendo SO Windows) |
| **Complejidad de desarrollo** | **Media** (ideal para equipo pequeño/individual) | Alta (WebRTC, TURN, IDD Windows, agente archivos) | Media-Alta (requiere configurar AD + RDS Licensing) |
| **Acceso Internet (sin VPN)** | **Muy fácil** (HTTPS/WSS puro, compatible Cloudflare Tunnel) | Complejo (requiere puertos UDP + servidor Coturn) | **Muy fácil** (HTTPS/WSS puro, compatible Cloudflare Tunnel) |
| **Costo de licencias** | Licencias Windows Pro por VM + apps (ej. Adobe) | Licencias Windows Pro por VM + apps (ej. Adobe) | Windows Server + RDS User CALs + apps (ej. Adobe) |

---

## Recomendación Final

> [!TIP]
> **Recomendación Principal: Comenzar con la Opción 1 (o saltar directo a la Opción 3 si prevés >5 usuarios simultáneos de Windows/Adobe).**

1. **Por qué la Opción 1 es el mejor punto de partida hoy**:
   - Funciona **excelente sin GPU** (tu hardware actual en Proxmox).
   - Resuelve de fábrica el aislamiento real de **una sola aplicación** (RemoteApp RAIL en Windows, Openbox Kiosk en Linux) y la **transferencia drag-and-drop en el navegador**.
   - Se expone a Internet de forma ultra limpia (solo HTTPS/WSS detrás de Cloudflare Tunnel o Caddy, sin pelearte con NAT/UDP/TURN).
   - Te permite concentrar el esfuerzo de desarrollo 100% a medida en el **portal web, la experiencia de usuario y el orquestador de Proxmox**.
2. **Cuándo elegir la Opción 3 desde el día 1**:
   - Si tu servidor Proxmox tiene RAM limitada (ej. 32–64 GB) y esperas varios usuarios de Adobe al mismo tiempo, o si planeas comprar **1 sola GPU** en el futuro y quieres que varios usuarios Windows la compartan sin pagar licencias NVIDIA vGPU empresariales.
3. **Cuándo elegir (o evolucionar hacia) la Opción 2**:
   - Cuando ya tengas **GPUs dedicadas** en el servidor y necesites reproducción de video/audio a 60 FPS con latencia ultra baja (edición de video profesional en tiempo real o 3D interactivo). Gracias a que el portal web y el orquestador Proxmox están desacoplados, podrás añadir un "motor WebRTC" como segundo proveedor de streaming sin reescribir el portal.

---

## Plan de Verificación (Al Ejecutar la Opción Elegida)

### Pruebas Automatizadas
- **API Orquestador**: Tests de integración contra Proxmox API (mock y staging) verificando transiciones `stopped -> starting -> running -> idle -> stopped`.
- **Seguridad y Tokens**: Verificar que un token de sesión de streaming expira tras su uso único (TTL 60s) y que el Usuario A nunca puede conectarse a la VM del Usuario B (HTTP 403).

### Verificación Manual
1. **Prueba de Escape (Single-App Isolation)**: Iniciar sesión como usuario final en la app asignada e intentar:
   - Presionar `Win`, `Win+R`, `Ctrl+Shift+Esc`, `Alt+Tab`, `Alt+F4`.
   - Desde `Archivo -> Abrir`, intentar navegar a `C:\Windows\System32` o ejecutar `cmd.exe` / `powershell.exe` / `/bin/bash`.
   - Confirmar que todas las vías están bloqueadas y que al cerrar la aplicación la sesión finaliza limpiamente.
2. **Prueba de Transferencia y Render**: Arrastrar un archivo de proyecto desde el PC cliente al navegador, abrirlo en la app, exportarlo/renderizarlo y descargarlo de vuelta al PC cliente.
3. **Prueba de Auto-Start / Auto-Stop**: Con la VM apagada en Proxmox, iniciar sesión desde el portal web, medir el tiempo hasta ver la app lista, cerrar la pestaña y verificar en Proxmox que la VM se apaga automáticamente tras el tiempo de inactividad configurado.
4. **Prueba desde Internet Público**: Acceder desde una red externa (ej. datos móviles / PC externo sin VPN) verificando HTTPS válido, latencia aceptable y estabilidad de WebSockets.

---

## Decisiones Pendientes para Iniciar Ejecución

> [!IMPORTANT]
> Antes de pasar a crear el repositorio y comenzar la Etapa 1, confírmame:
> 1. **¿Cuál de las 3 opciones deseas adoptar** (Opción 1, Opción 2 u Opción 3)?
> 2. **Stack de Backend preferido** para el desarrollo a medida: **TypeScript (Next.js + NestJS)** o **Python + TS (Next.js + FastAPI)**.
> 3. **Specs aproximadas de tu servidor Proxmox** (CPU, RAM, almacenamiento) para dimensionar las plantillas de VM y límites de concurrencia.
