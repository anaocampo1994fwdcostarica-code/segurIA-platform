<#
.SYNOPSIS
  Fija en Supabase demo las contrasenas ya guardadas en .env.demo y .env.demo.migrations (sin pegarlas ni regenerarlas).

.DESCRIPTION
  Calcula localmente los verificadores SCRAM-SHA-256 y ejecuta solo ALTER ROLE ... PASSWORD '<verificador>'.
  La contrasena de ADMINISTRADOR la pide psql de forma interactiva (no se usa PGPASSWORD ni el portapapeles).
  El SQL temporal vive en una carpeta nueva bajo %TEMP% con ACL restringida al usuario actual y se elimina
  SIEMPRE en finally (tambien ante errores). No imprime secretos ni verificadores.
  Compatible con Windows PowerShell 5.1 y PowerShell 7.

.PARAMETER ProjectRef   Referencia del proyecto Supabase (20 letras minusculas).
.PARAMETER PoolerHost   Host del session pooler, copiado de Dashboard > Connect (aws-<n>-<region>.pooler.supabase.com).
.PARAMETER CaFile       Ruta absoluta de la CA descargada del Dashboard (fuera de Git y de carpetas sincronizadas en la nube).
.PARAMETER BackendDir   Carpeta backend del repositorio (por defecto, la que contiene scripts\demo-supabase).
.PARAMETER PsqlPath     Ruta de psql (por defecto, el que este en PATH).
.EXAMPLE
  .\Set-DemoRolePasswords.ps1 -ProjectRef <ref> -PoolerHost <host> -CaFile "$env:LOCALAPPDATA\SegurIA\certs\supabase-prod-ca-2021.crt"
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][ValidatePattern('^[a-z]{20}$')][string]$ProjectRef,
  [Parameter(Mandatory = $true)][ValidatePattern('^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$')][string]$PoolerHost,
  [Parameter(Mandatory = $true)][string]$CaFile,
  [string]$BackendDir = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path,
  [string]$PsqlPath = 'psql'
)
$ErrorActionPreference = 'Stop'
$pgVars  = 'PGSSLMODE', 'PGSSLROOTCERT', 'PGHOST', 'PGPORT', 'PGDATABASE', 'PGUSER', 'PGCLIENTENCODING'
$workDir = $null
try {
  if (-not (Test-Path -LiteralPath $CaFile -PathType Leaf)) { throw 'No se encuentra la CA en la ruta indicada.' }
  foreach ($v in $pgVars) { if (Test-Path "Env:$v") { throw "La variable $v ya esta definida en esta sesion; use una terminal limpia." } }

  # Carpeta de trabajo nueva con herencia de ACL desactivada y acceso solo para el usuario actual.
  $workDir = Join-Path ([IO.Path]::GetTempPath()) ('seguria-roles-' + [Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $workDir | Out-Null
  & icacls.exe $workDir /inheritance:r /grant:r "$($env:USERNAME):(OI)(CI)F" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo restringir el acceso a la carpeta temporal.' }
  $sqlFile = Join-Path $workDir 'roles.sql'

  & node (Join-Path $PSScriptRoot 'generar-sql-contrasenas.js') --backend $BackendDir --out $sqlFile
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo generar el SQL de verificadores.' }

  $env:PGCLIENTENCODING = 'UTF8'
  $env:PGSSLMODE = 'verify-full'; $env:PGSSLROOTCERT = $CaFile
  $env:PGHOST = $PoolerHost; $env:PGPORT = '5432'; $env:PGDATABASE = 'postgres'
  $env:PGUSER = "postgres.$ProjectRef"
  & $PsqlPath -X -v ON_ERROR_STOP=1 -f $sqlFile
  $code = $LASTEXITCODE
  "codigo=$code"
  if ($code -ne 0) { throw 'psql termino con error; no se asignaron contrasenas (la transaccion se revierte).' }
}
finally {
  if ($workDir -and (Test-Path -LiteralPath $workDir)) { Remove-Item -LiteralPath $workDir -Recurse -Force -ErrorAction SilentlyContinue }
  foreach ($v in $pgVars) { Remove-Item "Env:$v" -ErrorAction SilentlyContinue }
}
