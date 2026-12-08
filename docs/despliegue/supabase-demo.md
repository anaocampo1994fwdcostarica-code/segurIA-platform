# Procedimiento · Proyecto Supabase de demostración (ADR 0020)

> Cada paso remoto requiere autorización expresa de la responsable. **Nunca** pegue en el chat ni en
> GitHub contraseñas, cadenas de conexión completas ni el contenido de `.env*`. El project ref y el
> host del pooler **no** son secretos y sí pueden compartirse.

## Estado

### Hecho por la responsable (Dashboard)

- Organización `SegurIA`, proyecto `seguria-platform`, plan **Free**, instancia **Nano**.
- Región **West US (Oregon) — us-west-2**.
- **PostgreSQL 17.12**, comprobado con `SELECT version();`.
- **Data API desactivada**; **Enforce SSL** activado; sin GitHub conectado; sin migraciones.
- CA descargada y guardada **fuera de Git y de OneDrive** en
  `%LOCALAPPDATA%\SegurIA\certs\supabase-prod-ca-2021.crt`
  (CN=Supabase Root 2021 CA, autofirmada, válida 2021-04-28 → 2031-04-26, RSA;
  SHA-256 del archivo `700723581420DD1AC98FD7E9AC529F0EF210EADCAF87FC868A3AD7D114C2F3B7`).
  El validador PEM del backend la acepta (comprobación local, sin red).

### Preparado en el repo (probado solo localmente, sin conexión)

- `setup-demo-supabase.sql` (falla con código ≠ 0 si falta o es inválido `project_ref`) y
  `verify-demo-supabase.sql` (solo lectura; privilegios por defecto, efectivos y membresías).
- Validación demo de `env.js` y del runner de migraciones: TLS `verify-full` con CA, contraseñas
  remotas de alta entropía (app ≠ migrador), `TRUST_PROXY` sin `true`.
- Plantillas `backend/.env.demo.example` y `backend/.env.demo.migrations.example`.

### Pendiente de validación remota

- Que la CA valide el certificado del **session pooler** (`servername` = host del pooler) y la
  comprobación TLS real del tramo cliente → pooler.
- Que Supavisor (session mode) aplique `ALTER ROLE … SET search_path` y que `session_user` llegue sin el sufijo `.<ref>`.
- Que `GRANT`/`REVOKE seguria_demo_migrator TO/FROM postgres` funcionen en PG17 de Supabase
  (y qué membresía implícita del creador queda; ver paso d).
- Rewrites Vercel → Render (cookies, `Origin`, CSRF) y valor definitivo de `TRUST_PROXY` (hoy `false`).
- Roles y esquemas: hechos (B2/B3), ver `docs/auditoria/base-de-datos/2026-12-04-supabase-demo-b2-b3.md`.
- Migraciones remotas: **aplicadas (9/9)** el 2026-12-04; ver `docs/auditoria/base-de-datos/2026-12-04-supabase-demo-migraciones.md`.
  El runner precarga `demo-migration-preload.js` para que sequelize-cli no emita `CREATE SCHEMA` (exigiría `CREATE` sobre la base; ADR 0020, enmienda 2026-12-04). Los esquemas deben existir (setup administrativo) y el migrador necesita `USAGE`+`CREATE` en ellos.

## a) Anotar los datos de conexión (Dashboard)

Dashboard → botón **Connect** → selector **Session pooler**. Anotar localmente (bloc de notas, no chat):

| Dato        | Valor                                                                           |
| ----------- | ------------------------------------------------------------------------------- |
| Project ref | 20 letras minúsculas (también en Settings → General → Project ID)               |
| Host        | `aws-<n>-us-west-2.pooler.supabase.com` (copiar exacto; el `<n>` varía)         |
| Puerto      | `5432`                                                                          |
| Base        | `postgres`                                                                      |
| Usuarios    | admin `postgres.<ref>`; `seguria_demo_app.<ref>`; `seguria_demo_migrator.<ref>` |

## b) Abrir la sesión de administración con psql (PowerShell)

Desde la carpeta `backend\` del repositorio. Las variables viven **solo en esta ventana**; psql pide la
contraseña de `postgres` de forma interactiva (no usar `PGPASSWORD` ni archivos de contraseñas).

```powershell
$psql = "C:\Program Files\PostgreSQL\17\bin\psql.exe"
$env:PGSSLMODE     = "verify-full"
$env:PGSSLROOTCERT = "$env:LOCALAPPDATA\SegurIA\certs\supabase-prod-ca-2021.crt"
$env:PGHOST        = "aws-<n>-us-west-2.pooler.supabase.com"   # copiado de Connect
$env:PGPORT        = "5432"
$env:PGDATABASE    = "postgres"
$env:PGUSER        = "postgres.<ref>"
```

Al terminar **todo** el procedimiento (o si se interrumpe):

```powershell
Remove-Item Env:PGSSLMODE, Env:PGSSLROOTCERT, Env:PGHOST, Env:PGPORT, Env:PGDATABASE, Env:PGUSER -ErrorAction SilentlyContinue
```

## c) Ejecutar el setup y asignar contraseñas

1. Setup (sin `--single-transaction`: el script tiene su propio `BEGIN/COMMIT`; ver la cabecera del SQL):

   ```powershell
   & $psql -v ON_ERROR_STOP=1 -v project_ref=<ref> -f src/database/setup/setup-demo-supabase.sql
   ```

   Si falta o es inválido `project_ref`, termina con error y código distinto de cero sin cambiar nada.
   Comprobar `$LASTEXITCODE` (debe ser `0`).

2. Generar la contraseña de **un** rol (32 bytes CSPRNG → Base64URL sin relleno, 43 caracteres) y
   copiarla al portapapeles **sin imprimirla**:

   ```powershell
   $b = [byte[]]::new(32)
   $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($b); $rng.Dispose()
   [Convert]::ToBase64String($b).TrimEnd('=').Replace('+','-').Replace('/','_') | Set-Clipboard
   [Array]::Clear($b, 0, $b.Length); Remove-Variable b, rng
   ```

   (Se usa `Create().GetBytes()` porque `RandomNumberGenerator::Fill` no existe en Windows PowerShell 5.1,
   el predeterminado de Windows; esta forma funciona también en PowerShell 7.)

   Es exactamente el formato que exige el backend en demo (32-128 caracteres `A-Z a-z 0-9 _ -`,
   aspecto aleatorio, distinta entre app y migrador).

3. Abrir psql interactivo (`& $psql`) y, en él:

   ```text
   \password seguria_demo_app
   ```

   Pegar dos veces (no se muestra). Guardar el mismo valor en el gestor de contraseñas.

4. Volver a PowerShell (o en otra ventana) y **generar otra** con el comando del punto 2; en psql:

   ```text
   \password seguria_demo_migrator
   ```

   Pegar, guardar en el gestor y salir con `\q`.

5. Vaciar el portapapeles: `Set-Clipboard -Value $null`.

## c-bis) Credenciales y asignación SCRAM reproducibles (scripts del repositorio)

Desde un clon limpio, con Node (el del proyecto), PowerShell 5.1+ y `psql` 17 en el PATH. Los scripts viven en
`backend/scripts/demo-supabase/`; no contienen secretos, rutas personales ni identificadores del proyecto (todo se
pasa por parámetros). Variables usadas abajo: `<ref>` (20 letras), `<host>` (host del session pooler, copiado de
Connect) y `<ca>` (ruta absoluta de la CA, fuera de Git y de carpetas sincronizadas en la nube).

1. **Crear `.env.demo` y `.env.demo.migrations`** (ignorados por Git; contraseñas y secretos CSPRNG; no imprime
   secretos ni sobrescribe archivos existentes):

   ```powershell
   node scripts/demo-supabase/crear-env-demo.js --backend . --project-ref <ref> --pooler-host <host> --ca-file <ca>
   git check-ignore .env.demo .env.demo.migrations
   ```

2. **Asignar las contraseñas a los roles** (tras el setup SQL del apartado c.1; **no repetir** si ya se hizo). Calcula
   localmente los verificadores SCRAM-SHA-256 (PBKDF2-HMAC-SHA256, 4096 iteraciones, sal aleatoria de 16 bytes, como
   `\password`) y envía solo `ALTER ROLE ... PASSWORD '<verificador>'`; psql pide la contraseña de administrador de
   forma interactiva (sin `PGPASSWORD`, sin portapapeles):

   ```powershell
   .\scripts\demo-supabase\Set-DemoRolePasswords.ps1 -ProjectRef <ref> -PoolerHost <host> -CaFile <ca>
   ```

   Salida esperada de psql: `BEGIN`, `ALTER ROLE`, `ALTER ROLE`, `COMMIT` y `codigo=0`.

3. **Archivos temporales sensibles:** el SQL se escribe en una carpeta nueva de `%TEMP%` con ACL restringida al
   usuario actual (herencia desactivada) y se elimina siempre en `finally`, junto con las variables `PG*`, incluso si
   psql falla. El script se niega a ejecutarse si ya hay variables `PG*` heredadas. Nunca copiar ese SQL al repositorio,
   a OneDrive ni al chat.

4. **Verificar ambos roles (solo lectura, TLS `verify-full`)** con reintento acotado ante un posible retraso de
   autenticación (máximo 5 intentos por rol, 20 s entre ellos; configurable con `--attempts` y `--delay-ms`, nunca
   más de 5):

   ```powershell
   node scripts/demo-supabase/verificar-roles.js --backend .
   ```

   Esperado: `ok: true` en `migrator` y `app`, `create_database: false` en ambos y la app sin acceso a
   `seguria_meta`. Si sigue fallando, detenerse: no regenerar contraseñas ni relajar TLS. Una posible caché de
   autenticación del pooler es una **hipótesis**, no una causa confirmada.

## Dependencias de migraciones: contrato y actualizaciones

El runner demo precarga `src/config/demo-migration-preload.js`, que depende de un detalle interno de
`sequelize-cli`: `getMigrator` llama a `sequelize.createSchema()` (→ `CREATE SCHEMA IF NOT EXISTS`, que exige `CREATE`
sobre la base). Versiones soportadas y fijadas: **Sequelize 6.37.8, sequelize-cli 6.6.5, Umzug 2.3.0**. Antes de actualizar
cualquiera de ellas hay que ejecutar `npx jest tests/unit/demo-migration-contract.test.js` (CLI real con `pg` simulado) y,
si cambia el contrato, adaptar el preload y revalidar contra el entorno demo con `db:demo:migrate:status`.

## d) Verificar (solo lectura)

```powershell
& $psql -v ON_ERROR_STOP=1 -v project_ref=<ref> -f src/database/setup/verify-demo-supabase.sql
```

`project_ref` es obligatorio (el ref **esperado**, contra el que se compara el marcador): sin él el
script termina con error antes de abrir la transacción. Si se ejecuta con `\i` dentro de una sesión
interactiva, definirlo antes con `\set project_ref <ref>`; `psql` no sustituye variables dentro de
bloques `$$ … $$`, y por eso el script solo las usa en SQL plano.

- **Consulta 1:** todas las filas con `ok = t` (privilegios por defecto del migrador en `seguria`:
  tablas solo `SELECT/INSERT/UPDATE/DELETE` para la app; secuencias solo `USAGE/SELECT`; funciones sin
  `EXECUTE` a `PUBLIC`; app sin `CREATE` en `seguria` ni acceso a `seguria_meta`; `anon`,
  `authenticated`, `service_role` y `PUBLIC` sin acceso a los esquemas propios; app no miembro del migrador).
- **Consulta 2 (membresías de `postgres` en el migrador):** 0 filas, o 1 fila con
  `diagnostico = implícita del creador (PG16+): aceptable` (ADMIN sin INHERIT ni SET, que PostgreSQL
  16+ concede automáticamente a quien crea el rol). Si aparece `REVISAR`, detenerse y consultar.
- Anotar solo `t`/`f` y el diagnóstico; no copiar más salida.

## e) Archivos locales del backend (siguiente intervención, no ejecutar aún)

1. Copiar las plantillas y editarlas **en el editor local** (nunca por chat):

   ```powershell
   Copy-Item .env.demo.migrations.example .env.demo.migrations
   Copy-Item .env.demo.example .env.demo
   ```

   Completar `SUPABASE_PROJECT_REF`, `DB_HOST`, usuarios `<rol>.<ref>`, `DB_SSL_CA_FILE` (ruta absoluta
   real de la CA) y pegar cada contraseña desde el gestor. `.env.demo.migrations` lleva solo
   `DB_MIGRATOR_*`; `.env.demo` solo `DB_APP_*` (más `JWT_ACCESS_SECRET`/`CSRF_SECRET`, generados aparte).

2. Comprobar que Git los ignora (cada uno debe imprimir su ruta):

   ```powershell
   git check-ignore .env.demo.migrations .env.demo
   ```

3. **Siguiente intervención autorizada** (no forma parte de este paso), desde una terminal sin
   variables `PG*`/`DB_*` heredadas: `npm run db:demo:migrate:status`. El runner valida archivo, TLS,
   contraseña e identidad (`current_schema()=seguria`, marcador `seguria:demo:<ref>`) antes de llamar a
   sequelize-cli. `db:demo:migrate` y `db:demo:migrate:undo -- --confirm=<ref>` requieren autorización aparte.

## f) Migrar y arrancar de forma controlada (validado)

```powershell
npm run db:demo:migrate:status   # identidad + estado; esperado antes: 9 'down'
npm run db:demo:migrate          # esperado: 9 'migrated'
```

Arranque local de prueba contra Supabase (solo loopback, puerto aparte; detener al terminar):
`$env:HOST='127.0.0.1'; $env:PORT='3100'; node --env-file=.env.demo src/index.js` y comprobar
`/api/health` (200) y `/api/ready` (200, `database: ok`). Limpiar `HOST`/`PORT` después. Si el puerto queda
abierto: `Get-NetTCPConnection -LocalPort 3100` y `Stop-Process`.

## g) Actualización pendiente a las migraciones actuales (preparada, **no ejecutada**)

La demo tiene aplicadas las **9** primeras migraciones; el repositorio contiene **28**. Aplicar las
19 restantes requiere autorización expresa. Orden:

1. Comprobar que no haya membresías de usuarios que no sean gestores (la migración
   `20261211000002` se detiene sin borrar nada si las hay).
2. `npm run db:demo:migrate:status` y después `npm run db:demo:migrate`.
3. Desplegar **a la vez** el código que usa `user_roles` (R109): un backend anterior no sabe asignar
   roles contra el esquema nuevo.
4. Ejecutar `verify-demo-supabase.sql` (apartado d): las consultas 1 y 3 deben mostrar `ok = t`.
   La consulta 4 es informativa (`TEMPORARY` heredado de `PUBLIC`).

**Cuentas administradoras (R107):** la aplicación no puede crearlas. Se crean como el resto (rol
`insured`) y las asciende quien posee las tablas, en una sesión controlada del migrador. Antes de
ascender, confirmar el `id` y la fecha de alta de la cuenta:

```sql
UPDATE seguria.user_roles SET role_code = 'platform_admin', updated_at = now()
 WHERE user_id = (SELECT id FROM seguria.users WHERE email = '<correo sintético>');
```

## Limitaciones conocidas (cierre 2.0.2)

- Datos: el entorno demo usa **exclusivamente datos sintéticos**; no se ejecutaron seeders.
- `migrate:undo` remoto **no se ha ejecutado** (solo probado con pruebas unitarias).
- `TRUST_PROXY` (hoy `false`) y los rewrites Vercel → Render quedan para la fase de despliegue.
- La app conserva `USAGE` residual sobre `public` (sin `CREATE`, sin tablas): permiso gestionado por Supabase, aceptado sin modificarlo.
- Retraso de autenticación del pooler tras `ALTER ROLE`: hipótesis, no causa confirmada.

## Servidor demo (tarea posterior, no autorizada)

Variables según `backend/.env.demo.example`, en el panel de Render (CA en `DB_SSL_CA_PEM` con `\n`
literales). `TRUST_PROXY` permanece `false` hasta medir la topología real; `true` se rechaza siempre.
