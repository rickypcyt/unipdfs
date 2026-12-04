param(
    [string]$Origin = '',      # URL de la web publicada, p. ej. https://pdf2latex.vercel.app
    [switch]$Desinstalar
)

# Registra el protocolo pdf2latex:// para el usuario actual (sin permisos de administrador).
# Al pulsar «Arrancar backend» en la web, el navegador pregunta si abrir la app y se abre una
# terminal con el backend Python (node scripts/run.mjs backend).
$dir   = Split-Path $PSScriptRoot -Parent
$key   = 'HKCU:\Software\Classes\pdf2latex'
$run   = Join-Path $dir 'scripts\run.mjs'

if ($Desinstalar) {
    Remove-Item $key -Recurse -Force -ErrorAction SilentlyContinue
    Write-Host 'Protocolo pdf2latex:// eliminado.'
    return
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Host 'Falta Node.js (https://nodejs.org).'; return }

New-Item -Path "$key\shell\open\command" -Force | Out-Null
Set-ItemProperty -Path $key -Name '(Default)' -Value 'URL:PDF2LATEX backend'
Set-ItemProperty -Path $key -Name 'URL Protocol' -Value ''
# cmd /k deja la ventana abierta con los mensajes del backend; cerrarla lo detiene.
$cmd = "`"$env:SystemRoot\System32\cmd.exe`" /k `"title PDF2LATEX backend & node `"$run`" backend`""
Set-ItemProperty -Path "$key\shell\open\command" -Name '(Default)' -Value $cmd
Write-Host "Protocolo pdf2latex:// registrado -> $cmd"

if ($Origin) {
    # Autoriza a esa web a usar la API local (CORS); se guarda en backend/config.json
    $Origin = $Origin.TrimEnd('/')
    $cfgPath = Join-Path $dir 'backend\config.json'
    # Se edita con Node para escribir UTF-8 sin BOM (Python no lee el BOM de Windows PowerShell)
    $js = "const fs=require('fs'),[p,o]=process.argv.slice(1);let c={};try{c=JSON.parse(fs.readFileSync(p,'utf8'))}catch{}" +
          "c.origins=[...new Set([...(c.origins||[]),o])];fs.writeFileSync(p,JSON.stringify(c,null,1))"
    node -e $js $cfgPath $Origin
    Write-Host "Origen autorizado: $Origin (reinicia el backend si ya estaba en marcha)"
}
