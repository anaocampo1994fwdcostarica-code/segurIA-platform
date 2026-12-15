   # AGENTS.md

Reglas comunes para cualquier asistente de programación que trabaje en este repositorio.

## Contexto

SegurIA es una plataforma web para que asegurados en Costa Rica comprendan y den seguimiento a sus seguros (médico, automóvil, vida, viaje y hogar), con apoyo de IA. Proyecto final Full Stack de FWD Costa Rica, 2026. Responsable: Ana María Ocampo Esquivel.

## Documentos de referencia (orden de autoridad)

1. Requisitos oficiales de FWD y anteproyecto de SegurIA (`docs/anteproyecto/`).
2. Documentos técnicos de FWD (`docs/fwd/01`–`07`). **No se modifican.**
3. Arquitectura y plan de SegurIA (`docs/arquitectura/08`–`10`) y ADR (`docs/adr/`).
4. `README.md`, este archivo y `CLAUDE.md`.

Si un documento no está disponible, se informa antes de asumir su contenido. Si hay contradicción, se consulta antes de implementar.

## Reglas

- Seguir la arquitectura de `docs/arquitectura/08-arquitectura.md`: monolito modular, módulos por dominio, capas routes → middlewares → controllers → services → models.
- Un módulo solo usa el `*.service.js` público de otro módulo.
- Toda funcionalidad incluye sus pruebas.
- Commits convencionales (`feat`, `fix`, `docs`, `refactor`, `test`, `chore`).
- Una funcionalidad a la vez, con aprobación previa.

## Restricciones

- Aplicar privacidad por diseño y por defecto: durante desarrollo, pruebas, CI y demostraciones académicas usar exclusivamente datos sintéticos.
- El tratamiento de datos reales requiere validación jurídica, técnica, contractual y operativa verificable. La aceptación de términos no autoriza por sí sola el tratamiento general de datos sensibles.
- El uso de IA o proveedores externos requiere condiciones jurídicas, contractuales y técnicas verificables, minimización y trazabilidad.
- Consultar selectivamente las fuentes del proyecto según la tarea; no asumir contenido no revisado. Registrar decisiones en ADR y detenerse ante contradicciones relevantes.
- Proteger documentos privados, secretos y referencias locales; no leer ni versionar secretos, `.env`, datos reales ni referencias excluidas.
- Mantener continuidad entre Claude Code y Codex mediante evidencia documental, estado de Git y decisiones registradas.

- No agregar dependencias sin seguir la política de `docs/arquitectura/10-plan-implementacion.md` §6.
- Solo datos sintéticos. Nunca datos personales reales.
- No registrar datos personales, tokens ni contraseñas en logs.
- No crear endpoints que expongan `individual_policy` o `personal_private` a gestores o administradores.
- No llamar a DeepSeek fuera de `deepseek.service.js`; no enviar correos fuera de `notifications.service`.
- Los agentes de IA son motores internos activados por eventos de negocio mediante la cola persistente de `insurance-intelligence/orchestration/` (ADR 0034). M05 (`/asegurado/agentes`) es el catálogo de orientación de los ocho agentes y se presenta al asegurado (ADR 0038), sin dar acceso a datos de otra persona; ninguna lectura (GET) ni recarga llama al proveedor y no hay demonios ni temporizadores propios.
- No guardar secretos en el código, en `platform_settings` ni en GitHub.
- No borrar migraciones, datos ni archivos sin autorización.
- No incorporar funcionalidades fuera del anteproyecto ni los 12 temas complementarios de investigación de FWD.
- No versionar `docs/fwd/`, `docs/anteproyecto/`, `docs/marca/` ni `docs/mockups/` (referencia local). Única excepción autorizada: `docs/anteproyecto/SegurIA_Anteproyecto_Multirramo_version_abreviada.pdf` (`docs/gobernanza/anteproyecto-version-abreviada.md`). Nunca usar `git add -f` para evadir el `.gitignore`.

## Política de Git

Flujo `main` / `develop` / `feature/*` / `fix/*` (C05, `docs/gobernanza/flujo-git.md`). `main` solo se actualiza mediante pull request autorizado; `Ana` se conserva.

### Antes de comenzar una tarea

1. Verificar el repositorio.
2. Verificar la rama activa y, para un cambio nuevo, crear `feature/*` o `fix/*` desde `develop`.
3. Ejecutar `git status`.
4. Ejecutar `git fetch origin`.
5. Revisar si hay cambios nuevos en `origin/main` o `origin/Ana`.
6. Sincronizar solo cuando sea necesario y seguro, con el árbol de trabajo limpio.
7. Ante conflictos, cambios ajenos a la tarea o divergencias inesperadas: **detenerse e informar**.

No ejecutar `git pull origin main` automáticamente después de cada commit.

### Al finalizar una tarea

Regla de integridad: comprobar el resultado de cada comando de staging; si falla,
detener commit y push. Revisar `git diff --cached` antes de confirmar y no publicar
estados intermedios que rompan frontend o backend.

1. Ejecutar las pruebas y verificaciones correspondientes.
2. Revisar `git status` y `git diff`.
3. Verificar que no haya secretos, credenciales, documentos privados ni datos personales reales.
4. Preparar con `git add` solo los archivos de la tarea. `git add .` solo si se comprobó que todo lo detectado pertenece a la tarea y puede versionarse.
5. Revisar `git diff --cached`.
6. Crear un commit convencional, corto y en español.
7. Ejecutar `git push origin <rama de trabajo>`, verificar que fue exitoso y abrir el PR hacia `develop`.
8. Informar hash, mensaje y estado final de Git.

### Convenciones de commits

`feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `style`, `ci`, `perf`, `build`. Mensajes cortos, descriptivos y en español.

### Prohibido

- Commits vacíos, commits por archivo individual o de funcionalidades incompletas sin verificar.
- Force push, reset destructivo, reescritura de historial, resolución automática de conflictos.
- Merge o cambios en `main` sin autorización.

## Objetivo actual

Ver el estado en `docs/arquitectura/10-plan-implementacion.md`.

La tarea 0.7 incluye pruebas frontend, cobertura, auditoría de dependencias y
actualización de ADR/gobernanza. La auditoría npm requiere conectividad al
registry y no debe sustituirse por resultados históricos.

## Protección de archivos de credenciales

- Toda búsqueda general (grep, rg, Select-String, Glob, listados recursivos con contenido) realizada por asistentes o subagentes debe excluir explícitamente los archivos `.env` reales: `**/.env`, `**/.env.*` y cualquier archivo de credenciales, salvo las plantillas `*.example`.
- Las plantillas `.env*.example` pueden leerse.
- Los archivos reales de credenciales (`.env`, `.env.manual*`, `.env.test*`, `.env.migrations`, `.env.demo`, `.env.demo.migrations`, certificados y claves) solo se abren cuando sea estrictamente necesario y esté autorizado, sin imprimir sus valores (por ejemplo, comprobando solo si una variable existe o cumple un formato).
- Al delegar en subagentes, incluir esta restricción en sus instrucciones.
