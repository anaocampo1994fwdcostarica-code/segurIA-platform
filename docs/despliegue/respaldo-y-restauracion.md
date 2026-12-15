# Respaldo y restauración (RNF-14)

- Estado: **parcial** · Fecha de la evidencia: 2026-12-08 · Solo datos sintéticos.
- Probado en local: recuperación integral desde un respaldo cifrado, con arranque de la aplicación
  (§7). Pendiente: custodia fuera del equipo, periodicidad e infraestructura desplegada (§6).

## 1. Componentes necesarios para recuperar el sistema

| Componente | Dónde vive | ¿En los respaldos actuales? |
| ---------- | ---------- | --------------------------- |
| Datos y esquema PostgreSQL | `seguria_manual`, `seguria_dev` | Sí (`pg_dump` formato custom) |
| Roles y permisos de base | Clúster, no la base | No: se recrean (scripts `setup-*.sql`) |
| PDF privados | `%LOCALAPPDATA%\SegurIA\private-storage\<APP_ENV>` | **No** |
| `POLICY_NUMBER_ENCRYPTION_KEY` / `POLICY_NUMBER_HMAC_KEY` | Archivo de entorno local | **No** |
| `JWT_ACCESS_SECRET`, `CSRF_SECRET`, secretos de integraciones | Archivo de entorno local | No (regenerables; cierra sesiones) |
| Clave de cifrado de n8n | `%LOCALAPPDATA%\SegurIA\n8n` | **No** |
| Código y migraciones | GitHub | Sí |

Sin la clave AES, los números de póliza y los resultados y mensajes de IA restaurados **no se pueden
descifrar**. La clave debe custodiarse aparte del respaldo (gestor de contraseñas o similar), nunca
en Git ni en OneDrive.

## 2. Crear un respaldo

Fuera del repositorio y de carpetas sincronizadas. `pg_dump` pide la contraseña del migrador:

```powershell
$destino = "$env:LOCALAPPDATA\SegurIA\backups\$(Get-Date -Format yyyyMMdd-HHmmss)"
New-Item -ItemType Directory -Force $destino | Out-Null
& "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe" -h 127.0.0.1 -U seguria_manual_migrator -Fc `
  -f "$destino\seguria_manual.dump" seguria_manual
Copy-Item "$env:LOCALAPPDATA\SegurIA\private-storage\manual" "$destino\storage" -Recurse
Get-ChildItem $destino -Recurse -File | Get-FileHash | Export-Csv "$destino\sha256.csv" -NoTypeInformation
```

Para que base y archivos sean coherentes, haga ambos pasos con el backend detenido.

### Base de demostración (Supabase)

Antes de cada cambio de esquema en la demo, y con autorización expresa:

```powershell
cd backend
node scripts/protected-backup-demo.js
```

| Elemento | Detalle |
| -------- | ------- |
| Credenciales | Las de `backend/.env.demo.migrations` (ignorado por Git); no se imprimen |
| Conexión | Session pooler con TLS `verify-full` y la CA de `DB_SSL_CA_FILE`; solo lectura (`pg_dump`) |
| Contenido | Esquemas `seguria` y `seguria_meta`, formato custom. **No** incluye roles ni objetos del bucket |
| Respaldo | `%LOCALAPPDATA%\SegurIA\backups\<fecha>-demo-protegido`, cifrado AES-256-GCM |
| Clave | `%LOCALAPPDATA%\SegurIA\keys\<fecha>-demo.dpapi` (solo esta cuenta y equipo) |
| Verificación | Descifra en memoria, compara con el volcado y lee su índice con `pg_restore --list` |

Primer respaldo, 2026-12-14 (antes de migrar de 9 a 58): `20261215044650-demo-protegido`, 38 890 bytes,
SHA-256 `6ffcf0f2…015e`, 10 tablas con datos, descifrado verificado. Se creó con la versión previa de
este script (mismo método). **No se ha probado su restauración.**

## 3. Simulacro de restauración reproducible

`backend/scripts/recovery-drill.js` crea con `initdb` un **clúster desechable** en
`%LOCALAPPDATA%\SegurIA\recovery\<id>` (solo `127.0.0.1`, puerto libre, SCRAM, contraseñas efímeras
en memoria). Nunca se conecta a un servidor existente, así que no puede afectar a `seguria_dev`,
`seguria_manual`, `seguria_test` ni a Supabase.

```powershell
cd backend
node scripts/recovery-drill.js `
  --dump "$env:LOCALAPPDATA\SegurIA\backups\<carpeta>\seguria_manual.dump" `
  --storage "$env:LOCALAPPDATA\SegurIA\private-storage\manual"
```

Pasos: integridad (`pg_restore --list`, SHA-256) → roles y base `seguria_recovery` con marcador
`seguria:recovery:<id>` → restauración en una sola transacción → filas por tabla contra el propio
respaldo, restricciones, índices e historial de migraciones → migraciones pendientes con el rol
migrador → relaciones y mínimo privilegio con el rol de la aplicación → copia temporal de los PDF y
comparación de SHA-256 → detener y borrar el clúster. Código de salida 0 solo si todo pasa.

Los roles conservan los nombres del origen para restaurar sus permisos tal cual; existen únicamente
dentro del clúster desechable.

### Verificar el descifrado (opcional, solo quien custodia la clave)

Añadir `--key-env-file .env.manual`. Informa cuántos campos cifrados se descifran, sin imprimir
claves ni contenido. **No se ha ejecutado**: no se accedió a secretos en esta validación.

## 4. Resultados (2026-12-08)

Respaldos `20261208-002859-pre-20261211`.

| Comprobación | `seguria_manual` | `seguria_dev` |
| ------------ | ---------------- | ------------- |
| SHA-256 (inicio) | `b1376f2a…93ad` | `22d6d0d7…af76` |
| Filas restauradas / diferencias | 447 / 0 | 35 / 0 |
| Tablas en `public` · restricciones · claves foráneas | 39 · 222 · 63 | 39 · 222 · 63 |
| Restricciones sin validar · índices inválidos | 0 · 0 | 0 · 0 |
| Migraciones restauradas → actualizadas | 25 → 28 | 25 → 28 |
| Usuarios sin rol coherente | 0 de 13 | sin usuarios |
| Auditoría, catálogo de roles, ascenso a administrador e historial protegidos | Sí | Sí |
| PDF registrados / íntegros | 4 / 4 | no evaluado |
| Campos cifrados presentes (descifrado no verificado) | 6 pólizas, 20 análisis, 10 mensajes | 0 |
| Limpieza (servidor detenido y carpeta borrada) | Sí | Sí |

### Tiempos observados (segundos, equipo de desarrollo)

| Paso | `seguria_manual` | `seguria_dev` |
| ---- | ---------------- | ------------- |
| Crear el clúster | 8,6 | 8,6 |
| Restaurar | 0,7 | 0,5 |
| Verificar | 0,2 | 0,1 |
| Migrar a la versión actual | 0,9 | 0,9 |

Con unos 200 KB de respaldo; no son extrapolables a producción ni constituyen un RTO.

## 5. Eliminación segura

El script detiene el servidor y solo borra una carpeta hija directa del área de recuperación que
contenga su marcador. Si no logra detenerlo, no borra y muestra la ruta para revisión manual. Si el
proceso se interrumpe a la fuerza (cierre de la ventana), compruebe
`%LOCALAPPDATA%\SegurIA\recovery`, detenga con `pg_ctl stop -D <id>\pgdata` y borre esa carpeta.
El borrado es lógico: no se sobrescribe el disco (los datos son sintéticos).

## 6. Limitaciones (por qué RNF-14 no está completo)

- Las claves están protegidas con DPAPI **de la misma cuenta y equipo**: si se pierde el equipo o el
  perfil de Windows, no se recuperan. Falta una copia fuera del equipo protegida con una frase que
  custodie la responsable (por ejemplo, en un gestor de contraseñas).
- Respaldo manual, en el mismo equipo, sin periodicidad (RNF-06 pide respaldo diario en producción).
- Del entorno n8n se respalda solo la clave, no su volumen de datos (cuenta y credenciales).
- Los secretos regenerables (JWT, CSRF, integraciones) no se respaldan.
- Supabase (demo) se respaldó el 2026-12-14; su restauración no se ha probado.
- RNF-14 exige «restauración probada antes de publicación»: habrá que repetirla en la infraestructura
  desplegada.

## 7. Recuperación integral (2026-12-08)

```powershell
cd backend
# 1. Con el backend manual detenido. Cifra base y PDF; las claves van protegidas a otra carpeta.
node scripts/protected-backup.js
# 2. Recupera claves, descifra en un área temporal, restaura, arranca la aplicación y limpia.
node scripts/recovery-drill.js --package <carpeta -protegido> --keys <archivo .dpapi> --app-check
```

| Elemento | Detalle |
| -------- | ------- |
| Cifrado | AES-256-GCM por archivo, con nombre autenticado y suma SHA-256; sin volcado en claro en disco al crearlo |
| Claves | Clave de datos, claves AES y HMAC de pólizas y clave de n8n en `%LOCALAPPDATA%\SegurIA\keys`, separadas del respaldo; acceso solo para la cuenta propietaria |
| Respaldo probado | `20261208145837-protegido` · volcado SHA-256 `0fb6eed7…611c` |
| Restauración | 631 filas sin diferencias; 41 tablas, 231 restricciones, 66 claves foráneas, 23 disparadores; 28/28 migraciones |
| Archivos | 8/8 PDF íntegros |
| Descifrado | 7/7 números de póliza, 30/30 resultados de IA, 14/14 mensajes |
| Aplicación | Arrancó sobre la copia; 5/5 sesiones; 6/6 PDF descargados por la API; 4/4 pólizas descifradas con HMAC coincidente; auditoría accesible |
| Clave de n8n | Recuperada; comparada byte a byte con el original en el primer paquete. No se arrancó n8n con ella |
| Limpieza | Servidores detenidos y carpetas temporales borradas |

Tiempos (s): claves y descifrado 0,4 · crear clúster 8,3 · restaurar 0,9 · verificar 0,2 · migrar 0,9 ·
arrancar y probar la aplicación 4,3 · **total 21,4**. Con unos 250 KB; no es un RTO de producción.

La aplicación solo descarga los archivos de las cinco cuentas con contraseña disponible; el resto se
verificó por suma contra la base.

## 8. Medidas de seguridad ejecutadas (2026-12-08)

Aprobadas por la responsable. Solo datos sintéticos.

| Medida | Resultado |
| ------ | --------- |
| Volcados sin cifrar | Eliminados los seis; quedan solo paquetes `-protegido` |
| Respaldo cifrado de desarrollo | Creado y restaurado (`20261208150843-dev-protegido`) |
| Paquete del entorno manual | Restaurado con éxito (§7) |
| Carpeta de la clave de n8n | Acceso solo para la cuenta propietaria y SYSTEM; n8n reinició correctamente (R115 resuelto) |
| Documentos privados, registros y área de recuperación | Retirada la lectura del grupo `CodexSandboxUsers`; ver §9 |
| Entorno manual | IA simulada y correo deshabilitado |

**Pendiente, por lo que RNF-14 sigue parcial:** copia externa de claves y respaldos (la realizará la
responsable), respaldo periódico y recuperación probada en la infraestructura desplegada.

## 9. Permisos de las carpetas locales (2026-12-08)

Bajo `%LOCALAPPDATA%\SegurIA`: `private-storage`, `logs` y `recovery`.

- **Antes:** heredados; `CodexSandboxUsers` con lectura y ejecución; SYSTEM, Administradores y la
  cuenta propietaria con control total.
- **Después:** sin herencia; solo SYSTEM, Administradores y la cuenta propietaria.
- **Dependencias comprobadas:** backend, Vite y Docker se ejecutan con la cuenta propietaria; todos
  los archivos eran suyos y el grupo no podía escribir. Escritura, lectura y borrado de un archivo de
  sondeo correctos en las tres carpetas; no se leyó ningún documento ni registro.
- **Reversión:** `icacls "<carpeta>" /inheritance:e /T`. Copia de las listas anteriores en
  `%LOCALAPPDATA%\SegurIA\tools\acl-20261208`.
- Sin cambios: `certs`, `scripts`, `sql`, el repositorio y los permisos globales de Windows.
