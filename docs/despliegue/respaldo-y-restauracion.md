# Respaldo y restauración (RNF-14)

- Estado: **parcial** · Fecha de la evidencia: 2026-12-08 · Solo datos sintéticos.
- Probado: restauración de PostgreSQL local, actualización al esquema vigente y consistencia de los
  PDF privados. **No** probado: recuperación integral de la aplicación (§6).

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

- No se arrancó la aplicación contra la base restaurada ni se hizo una prueba funcional de extremo a
  extremo.
- Los respaldos existentes no incluyen los PDF: se verificó la consistencia con los archivos
  **actuales**, no su recuperación desde un respaldo.
- Las claves no están incluidas y no se verificó el descifrado.
- No había una suma de verificación tomada al crear los respaldos: la integridad se infiere de la
  lectura y restauración completas.
- Respaldos manuales, en el mismo equipo, sin cifrado ni periodicidad (RNF-06 pide respaldo diario en
  producción) y sin copia fuera del equipo.
- Supabase no se respaldó ni restauró.
- RNF-14 exige «restauración probada antes de publicación»: habrá que repetirla en la infraestructura
  desplegada.
