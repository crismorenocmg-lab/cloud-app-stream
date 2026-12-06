#!/usr/bin/env bash
# ==============================================================================
# Configura una VM Linux (Debian/Ubuntu) en Proxmox para modo Single-App Kiosk
# sobre xrdp + Openbox bloqueado (sin menú, sin terminal, sin escritorio).
#
# Uso:
#   sudo ./linux-single-app-setup.sh <usuario_kiosk> "<comando_aplicacion>"
# Ejemplo:
#   sudo ./linux-single-app-setup.sh appuser "/usr/bin/blender"
# ==============================================================================
set -euo pipefail

if [[ $# -lt 2 ]]; then
  echo "Uso: sudo $0 <usuario_kiosk> \"<comando_aplicacion>\""
  exit 1
fi

KIOSK_USER="$1"
APP_CMD="$2"

echo "[1/5] Instalando qemu-guest-agent, xrdp y openbox..."
apt-get update -y
DEBIAN_FRONTEND=noninteractive apt-get install -y \
  qemu-guest-agent xrdp openbox xorg dbus-x11 policykit-1

systemctl enable --now qemu-guest-agent
usermod -aG ssl-cert xrdp 2>/dev/null || true
systemctl enable --now xrdp
systemctl restart xrdp

echo "[2/5] Creando usuario sin privilegios '${KIOSK_USER}'..."
if ! id "${KIOSK_USER}" &>/dev/null; then
  useradd -m -s /usr/sbin/nologin "${KIOSK_USER}"
  echo "Asigna contraseña para ${KIOSK_USER} (la misma que registrarás en el portal):"
  passwd "${KIOSK_USER}"
fi

KIOSK_HOME="/home/${KIOSK_USER}"
mkdir -p "${KIOSK_HOME}/workspace" "${KIOSK_HOME}/.config/openbox"

echo "[3/5] Generando configuración Openbox en modo Kiosco estricto..."
cat > "${KIOSK_HOME}/.config/openbox/rc.xml" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<openbox_config xmlns="http://openbox.org/3.4/rc">
  <desktops>
    <number>1</number>
  </desktops>
  <!-- Sin atajos de teclado de sistema (bloquea Alt+F2, Ctrl+Alt+T, etc.) -->
  <keyboard />
  <!-- Sin menú contextual al hacer clic derecho en el fondo -->
  <mouse>
    <context name="Root" />
  </mouse>
  <applications>
    <application class="*">
      <decor>no</decor>
      <position force="yes">
        <x>0</x>
        <y>0</y>
      </position>
      <maximized>yes</maximized>
    </application>
  </applications>
</openbox_config>
EOF

echo "[4/5] Configurando .xsession para lanzar ÚNICAMENTE '${APP_CMD}'..."
cat > "${KIOSK_HOME}/.xsession" <<EOF
#!/usr/bin/env bash
openbox --config-file "${KIOSK_HOME}/.config/openbox/rc.xml" &
OB_PID=\$!
sleep 0.5
# Al cerrar la aplicación, finaliza inmediatamente la sesión XRDP
${APP_CMD}
kill \$OB_PID 2>/dev/null || true
EOF

chmod 755 "${KIOSK_HOME}/.xsession"
chown -R "${KIOSK_USER}:${KIOSK_USER}" "${KIOSK_HOME}"
# Evitar que el usuario modifique su propio .xsession o rc.xml
chown root:root "${KIOSK_HOME}/.xsession" "${KIOSK_HOME}/.config/openbox/rc.xml"
chmod 644 "${KIOSK_HOME}/.config/openbox/rc.xml"
chmod 755 "${KIOSK_HOME}/.xsession"

echo "[5/5] Restringiendo acceso a consolas virtuales y sudo..."
deluser "${KIOSK_USER}" sudo 2>/dev/null || true

echo "Configuración Single-App Linux completada para '${KIOSK_USER}' -> '${APP_CMD}'."
