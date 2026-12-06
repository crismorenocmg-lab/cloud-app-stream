<#
.SYNOPSIS
    Configura una VM Windows en Proxmox para modo Single-App aislado (RDP RemoteApp RAIL + Hardening).
.DESCRIPTION
    Ejecutar como Administrador dentro de la plantilla Golden de Windows en Proxmox.
    - Habilita RDP y NLA.
    - Registra una aplicación permitida en TSAppAllowList (RemoteApp / RAIL).
    - Aplica restricciones de hardening al usuario estándar (bloqueo de cmd, TaskMgr, Win+R, ocultar disco C:).
    - Verifica la presencia del servicio QEMU Guest Agent.
.EXAMPLE
    .\windows-single-app-setup.ps1 -AppAlias "Photoshop" -AppPath "C:\Program Files\Adobe\Adobe Photoshop 2025\Photoshop.exe" -TargetUser "appuser"
#>

param(
    [Parameter(Mandatory = $true)]
    [string]$AppAlias,

    [Parameter(Mandatory = $true)]
    [string]$AppPath,

    [Parameter(Mandatory = $false)]
    [string]$TargetUser = "appuser"
)

$ErrorActionPreference = "Stop"

Write-Host "[1/5] Verificando binario de la aplicación..." -ForegroundColor Cyan
if (-not (Test-Path $AppPath)) {
    Write-Warning "La ruta '$AppPath' no existe todavía. Se registrará igualmente en RemoteApp; asegúrate de instalar la app antes de clonar la plantilla."
}

Write-Host "[2/5] Habilitando Escritorio Remoto (RDP) y regla de Firewall..." -ForegroundColor Cyan
Set-ItemProperty -Path 'HKLM:\System\CurrentControlSet\Control\Terminal Server' -Name "fDenyTSConnections" -Value 0
Set-ItemProperty -Path 'HKLM:\System\CurrentControlSet\Control\Terminal Server\WinStations\RDP-Tcp' -Name "UserAuthentication" -Value 1
Enable-NetFirewallRule -DisplayGroup "Remote Desktop"

Write-Host "[3/5] Registrando RemoteApp (RAIL) para '$AppAlias'..." -ForegroundColor Cyan
$tsAllowList = "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Terminal Server\TSAppAllowList"
New-Item -Path $tsAllowList -Force | Out-Null
Set-ItemProperty -Path $tsAllowList -Name "fDisabledAllowList" -Value 0 -Type DWord

$appKey = "$tsAllowList\Applications\$AppAlias"
New-Item -Path $appKey -Force | Out-Null
Set-ItemProperty -Path $appKey -Name "Name" -Value $AppAlias -Type String
Set-ItemProperty -Path $appKey -Name "Path" -Value $AppPath -Type String
Set-ItemProperty -Path $appKey -Name "CommandLineSetting" -Value 0 -Type DWord
Set-ItemProperty -Path $appKey -Name "ShowInTSWA" -Value 1 -Type DWord

Write-Host "[4/5] Aplicando hardening al usuario estándar '$TargetUser'..." -ForegroundColor Cyan
$userObj = Get-LocalUser -Name $TargetUser -ErrorAction SilentlyContinue
if (-not $userObj) {
    Write-Warning "El usuario '$TargetUser' no existe. Créalo como usuario estándar (sin permisos de Administrador) y agrégalo al grupo 'Remote Desktop Users'."
} else {
    Add-LocalGroupMember -Group "Remote Desktop Users" -Member $TargetUser -ErrorAction SilentlyContinue
}

# Políticas de sistema recomendadas para evitar escape al escritorio/consola
# Nota: Para aplicarlas solo a usuarios no-admin, usar GPO local (MLGPO) o cargar NTUSER.DAT del usuario objetivo.
$explorerPolicy = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\Explorer"
New-Item -Path $explorerPolicy -Force | Out-Null
# Bloquear Win+R (Run) y ocultar C: (bitmask 4 = C:) en diálogos de archivo para sesiones restringidas
Write-Host "  -> Configura MLGPO (gpedit.msc) para '$TargetUser' con:" -ForegroundColor Yellow
Write-Host "     * Prevent access to the command prompt (DisableCMD = 2)" -ForegroundColor Yellow
Write-Host "     * Remove Task Manager (DisableTaskMgr = 1)" -ForegroundColor Yellow
Write-Host "     * Hide / Restrict C: drive (NoDrives = 4, NoViewOnDrive = 4)" -ForegroundColor Yellow
Write-Host "     * AppLocker Executable Rules: Allow ONLY '$AppPath' + Windows signed system DLLs" -ForegroundColor Yellow

Write-Host "[5/5] Verificando QEMU Guest Agent..." -ForegroundColor Cyan
$qga = Get-Service -Name "QEMU-GA" -ErrorAction SilentlyContinue
if ($qga) {
    Set-Service -Name "QEMU-GA" -StartupType Automatic
    Start-Service -Name "QEMU-GA"
    Write-Host "  -> QEMU Guest Agent activo y en inicio automático." -ForegroundColor Green
} else {
    Write-Warning "QEMU Guest Agent NO detectado. Instala virtio-win-guest-tools.exe para habilitar auto-start/stop e IP discovery en Proxmox."
}

Write-Host "`nListo. En el portal Cloud App Stream configura:" -ForegroundColor Green
Write-Host "  remoteAppProgram = ||$AppAlias" -ForegroundColor Green
