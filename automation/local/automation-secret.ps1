# Configura AUTOMATION_HMAC_SECRET sin mostrarlo: ni en pantalla, ni en argumentos, ni en logs.
#   -Action encryption-key : crea la clave de cifrado de n8n en %LOCALAPPDATA% (una sola vez).
#   -Action generate : crea 32 bytes con el generador criptografico y los escribe en el .env local.
#   -Action import   : carga ese mismo valor en n8n como credencial cifrada "SegurIA HMAC".
# Lo ejecuta la responsable. Compatible con Windows PowerShell 5.1.
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('encryption-key', 'generate', 'import')]
  [string]$Action,
  [string]$EnvFile,
  [switch]$Rotate
)

$ErrorActionPreference = 'Stop'
# En Windows PowerShell 5.1, $PSScriptRoot esta vacio al evaluar los valores por defecto.
if (-not $EnvFile) { $EnvFile = Join-Path $PSScriptRoot '..\..\backend\.env.manual' }

function New-RandomSecret {
  $bytes = New-Object byte[] 32
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  $value = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
  [Array]::Clear($bytes, 0, $bytes.Length)
  return $value
}

if ($Action -eq 'encryption-key') {
  $directory = Join-Path $env:LOCALAPPDATA 'SegurIA\n8n'
  $keyFile = Join-Path $directory 'encryption-key'
  # Nunca se reemplaza: sin la clave anterior las credenciales guardadas quedan ilegibles.
  if (Test-Path -LiteralPath $keyFile) { Write-Output 'La clave de cifrado de n8n ya existe. No se cambia.'; return }
  New-Item -ItemType Directory -Force -Path $directory | Out-Null
  [IO.File]::WriteAllText($keyFile, (New-RandomSecret), (New-Object System.Text.UTF8Encoding($false)))
  Write-Output 'Clave de cifrado de n8n creada fuera de OneDrive. Guarde una copia en un lugar seguro.'
  return
}

$name = 'AUTOMATION_HMAC_SECRET'
if (-not (Test-Path -LiteralPath $EnvFile)) { throw 'No existe el archivo de entorno indicado.' }
$path = (Resolve-Path -LiteralPath $EnvFile).Path
# UTF-8 estricto: ante bytes no validos falla en lugar de danar el archivo.
$utf8 = New-Object System.Text.UTF8Encoding($false, $true)
$content = [IO.File]::ReadAllText($path, $utf8)
$pattern = "(?m)^$name=([^`r`n]*)"
$found = [regex]::Matches($content, $pattern)
if ($found.Count -gt 1) { throw "$name aparece mas de una vez: deje una sola linea." }
$match = [regex]::Match($content, $pattern)
$current = if ($match.Success) { $match.Groups[1].Value.Trim() } else { '' }

if ($Action -eq 'generate') {
  if ($current -and -not $Rotate) {
    Write-Output "$name ya esta configurado. No se cambia (use -Rotate para reemplazarlo)."
    return
  }
  $secret = New-RandomSecret
  if ($match.Success) {
    $content = ([regex]$pattern).Replace($content, "$name=$secret", 1)
  } else {
    $newline = if ($content.Contains("`r`n")) { "`r`n" } else { "`n" }
    if ($content -and -not $content.EndsWith("`n")) { $content += $newline }
    $content += "$name=$secret$newline"
  }
  # Reemplazo atomico: una interrupcion no deja el archivo truncado. El temporal esta ignorado por git.
  $temporary = "$path.tmp"
  try {
    [IO.File]::WriteAllText($temporary, $content, $utf8)
    [IO.File]::Replace($temporary, $path, [NullString]::Value)
  } finally {
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Force }
  }
  $secret = $null
  Write-Output "$name configurado. Reinicie el backend; si usa n8n, ejecute -Action import."
  return
}

if (-not $current) { throw "$name no esta configurado: ejecute primero -Action generate." }
# Debe coincidir con lo que lee el backend: sin comillas ni comentarios en la linea.
if ($current -cnotmatch '^[A-Za-z0-9_-]{43,128}$') { throw "$name no tiene el formato esperado." }
$json = ConvertTo-Json -Compress -Depth 4 -InputObject @(
  @{ id = 'seguriaHmac'; name = 'SegurIA HMAC'; type = 'crypto'; data = @{ hmacSecret = $current } }
)
$compose = Join-Path $PSScriptRoot 'docker-compose.yml'
# El valor viaja por la entrada estandar; el archivo temporal vive solo dentro del contenedor.
# tr elimina el BOM que PowerShell antepone al canalizar (el JSON es solo ASCII).
$shell = 'umask 077; trap ''rm -f /tmp/cred.json'' EXIT HUP INT TERM; tr -d ''\357\273\277'' > /tmp/cred.json; n8n import:credentials --input=/tmp/cred.json'
$json | docker compose -f $compose exec -T n8n sh -c $shell
$exit = $LASTEXITCODE
$json = $null
$current = $null
if ($exit -ne 0) { throw 'n8n no pudo importar la credencial.' }
Write-Output 'Credencial "SegurIA HMAC" importada en n8n.'
