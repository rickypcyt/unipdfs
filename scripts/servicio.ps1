param([ValidateSet('start','stop','status','toggle')][string]$accion = 'toggle')

# Servicio en segundo plano: ejecuta "scripts/run.mjs start" (backend Python + interfaz Next.js) sin ventanas.
$dir     = Split-Path $PSScriptRoot -Parent
$portApi = 8000
$portWeb = 3100
$log     = Join-Path $dir 'backend\servicio.log'

function Get-Listener([int]$port) {
    # El socket que escucha no siempre sale con State=Listen en Windows 11: se filtra por conexion sin remoto y PID real
    Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue |
        Where-Object { $_.RemotePort -eq 0 -and $_.OwningProcess -ne 0 } | Select-Object -First 1
}

function Wait-Listener([int]$port, [int]$segundos) {
    for ($i = 0; $i -lt ($segundos * 2) -and -not (Get-Listener $port); $i++) { Start-Sleep -Milliseconds 500 }
    [bool](Get-Listener $port)
}

function Running { (Get-Listener $portApi) -or (Get-Listener $portWeb) }

function Start-Servicio {
    if (Running) { Write-Host "Ya esta corriendo en http://localhost:$portWeb"; return }
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Host 'Falta Node.js (https://nodejs.org).'; return }
    if (-not (Test-Path (Join-Path $dir 'node_modules'))) { Write-Host 'Faltan dependencias: ejecuta "bun install" (o "npm install") una vez.'; return }
    Start-Process -FilePath 'node' -ArgumentList @('scripts/run.mjs', 'start') -WorkingDirectory $dir -WindowStyle Hidden `
        -RedirectStandardOutput $log -RedirectStandardError "$log.err"
    # La primera vez compila la interfaz y descarga Tectonic: puede tardar unos minutos
    if ((Wait-Listener $portWeb 300) -and (Wait-Listener $portApi 30)) { Write-Host "Corriendo en segundo plano: http://localhost:$portWeb" }
    else { Write-Host "No arranco. Revisa $log y $log.err" }
}

function Stop-Puerto([int]$port) {
    $l = Get-Listener $port
    if ($l) { Stop-Process -Id $l.OwningProcess -Force }
    [bool]$l
}

function Stop-Servicio {
    $w = Stop-Puerto $portWeb
    Start-Sleep -Milliseconds 500
    $a = Stop-Puerto $portApi
    if ($a -or $w) { Write-Host 'Detenido.' } else { Write-Host 'No estaba corriendo.' }
}

switch ($accion) {
    'start'  { Start-Servicio }
    'stop'   { Stop-Servicio }
    'status' { if (Running) { Write-Host "CORRIENDO en http://localhost:$portWeb" } else { Write-Host 'DETENIDO' } }
    'toggle' { if (Running) { Stop-Servicio } else { Start-Servicio; if (Running) { Start-Process "http://localhost:$portWeb" } } }
}
