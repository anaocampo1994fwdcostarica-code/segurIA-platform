# Supabase demo · evidencia B2 (setup administrativo) y B3 (roles y contraseñas)

Fecha: 2026-12-04 · Rama: `Ana` · Entorno: solo demo (ADR 0020). Sin secretos ni verificadores.

## B2 · Setup administrativo

- Verificación administrativa de solo lectura: **22/22 controles aprobados**.

## B3 · Asignación SCRAM y verificación de ambos roles

- Script de asignación: `BEGIN`, `ALTER ROLE`, `ALTER ROLE`, `COMMIT`, código `0`.
- Tras esperar y reintentar, la verificación de roles devolvió `ok=true` y código `0` para ambos.
- `current_user` y `session_user` correctos; base `postgres`; `current_schema` y `search_path` = `seguria`.
- Marcador de proyecto correcto y TLS activo (`ssl=true`) en ambos.
- Ambos roles sin superusuario, createrole, createdb, bypassrls ni inherit.
- Migrador: `CREATE` y `USAGE` en `seguria` y `seguria_meta`; límite 3 conexiones.
- Aplicación: `USAGE` en `seguria`, sin `CREATE`, sin acceso a `seguria_meta`; límite 15 conexiones.
- Ambos sin `CREATE` en `public` y sin privilegios de acceso `anon`/`authenticated`.

## Hipótesis (no confirmada)

El rechazo inicial de login tras `ALTER ROLE` y el éxito tras esperar podrían deberse a una caché de
autenticación del pooler. No se ha demostrado; se documenta un reintento acotado en
`docs/despliegue/supabase-demo.md` (apartado c-bis).
