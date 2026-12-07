# ADR 0021 — Implementación inicial de pólizas y documentos (M02/M09)

- Estado: Aceptado con límites
- Fecha: 2026-12-07
- Alcance: persistencia, acceso y presentación inicial de pólizas y documentos con datos sintéticos.

## Decisión

- Los originales PDF se guardan fuera del repositorio y de las carpetas públicas. El backend genera una clave aleatoria, valida firma y tipo PDF, aplica el límite de 15 MiB, calcula SHA-256 y vuelve a comprobar integridad al descargar. Las rutas físicas nunca se exponen.
- El almacenamiento local se separa por `APP_ENV` y solo está habilitado para `development`, `manual` y `test`. Demo y producción responden con servicio no disponible para cargas mientras no exista un adaptador privado, persistente y respaldado.
- PDF.js se carga mediante importación ESM dinámica desde el backend CommonJS. Se limita a 200 páginas y 1 000 000 de caracteres; no se persiste el texto extraído. No se implementa OCR. Un PDF sin texto queda en `needs_review` y no se permite publicar sus condiciones ni confirmar la versión de una póliza.
- Los números de póliza se normalizan y cifran con AES-256-GCM; búsquedas de duplicados usan HMAC-SHA-256 con una clave separada. Ambas claves son obligatorias juntas al iniciar operaciones con pólizas y se configuran fuera de Git.
- La propiedad se deriva del `AccessContext` del usuario autenticado. Asegurados solo acceden a sus propias pólizas y documentos; gestores solo a documentos institucionales y productos de su organización activa. Los administradores de plataforma no obtienen acceso a contenido privado.
- Versiones originales y documentos son inmutables en la API. Una corrección o reemplazo crea otra versión; no se exponen operaciones para editar o borrar evidencia.

## Límites y trabajo pendiente

- La extracción de texto es una señal de lectura, no una interpretación ni aprobación de cobertura. No se integran IA, OCR, workflows, correo, reclamaciones ni asesoría.
- El almacenamiento local no es apropiado para despliegue PaaS efímero ni ofrece respaldo remoto. Demo y producción permanecen sin carga habilitada hasta resolver almacenamiento duradero, cifrado en reposo, retención, borrado y recuperación.
- La pérdida de `POLICY_NUMBER_ENCRYPTION_KEY` impide recuperar los números; la pérdida o rotación no coordinada de `POLICY_NUMBER_HMAC_KEY` impide detectar duplicados existentes. Se requiere un procedimiento de respaldo y rotación antes de despliegue.
- El alcance no valida documentos jurídicamente, no garantiza que un PDF sea benigno y no sustituye un antivirus o servicio de sanitización.

## Validación

Las migraciones nuevas se probaron en `seguria_test` con rollback y reaplicación. Se aplicaron con los runners oficiales únicamente en `seguria_dev` y `seguria_manual`. Las pruebas dirigidas y sus límites constan en `docs/auditoria/calidad/2026-12-fase-2-m02-m09.md`.
