# ADR 0009 · Almacenamiento de archivos

- Estado: Aceptado (producción pendiente) · Fecha: 2026-11-27 · Responsable: Ana María Ocampo Esquivel

## Contexto

SegurIA guarda PDF de pólizas y documentos privados. Muchos PaaS borran el disco local en cada despliegue.

## Decisión

- Todo acceso a archivos pasa por un **service de almacenamiento** dentro de `document-management`. El resto del código no conoce dónde se guardan.
- **Desarrollo:** almacenamiento privado local, fuera de carpetas públicas y excluido de Git.
- Prefijos: `institutional/{orgId}/`, `users/{userId}/policies/`, `users/{userId}/private/`.
- Descarga solo mediante endpoint autorizado; nunca URLs públicas.
- Nunca almacenar archivos en GitHub.

## Pendiente

- **Producción:** evaluar Supabase Storage con buckets privados y acceso autorizado por el backend. Supabase no sustituye la autenticación ni la autorización del backend. Se documentará en un ADR nuevo.

## Consecuencias

+ Cambiar de almacenamiento solo afecta un service.
− En desarrollo, los archivos dependen del equipo local.
