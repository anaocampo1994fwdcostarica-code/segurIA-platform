# CLAUDE.md · SegurIA

La evidencia de calidad y auditoría de la tarea 0.7 se conserva en
`docs/auditoria/`; los resultados de npm audit deben conservar su procedencia.

Instrucciones específicas para Claude Code en este proyecto. Complementan (no reemplazan) las instrucciones globales del usuario.

## Leer antes de trabajar

- `README.md`: presentación, alcance, roles, reglas de IA y del dominio, metodología.
- `AGENTS.md`: reglas comunes y restricciones.
- `docs/arquitectura/08-arquitectura.md`: arquitectura aprobada.
- `docs/arquitectura/09-decisiones-arquitectonicas.md` y `docs/adr/`: decisiones.
- `docs/arquitectura/10-plan-implementacion.md`: plan, estados y política de dependencias.
- `docs/fwd/01`–`07`: patrones técnicos del curso, según la capa en la que se trabaje.

## Stack definitivo

- Backend: Node.js LTS, Express 5, **JavaScript CommonJS**, Sequelize + **PostgreSQL**, Zod, JWT, bcrypt (12), Swagger, Jest, Supertest.
- Frontend: React + **TypeScript** + Vite, React Router, Context API, Recharts, PDF.js, Jest + Testing Library.
- Integraciones: DeepSeek (único proveedor, `fetch` nativo), Resend (`fetch` nativo), n8n (3 workflows).

## Reglas no negociables

0. **Gobernanza de privacidad:** privacidad y seguridad por diseño y por defecto; desarrollo, pruebas, CI y demostraciones académicas usan exclusivamente datos sintéticos. Los datos reales requieren validaciones jurídica, técnica, contractual y operativa verificables.

1. **Privacidad:** clasificaciones `institutional_document`, `individual_policy`, `personal_private`; `AccessContext` obligatorio; recurso ajeno → `404`.
2. **IA:** solo mediante `deepseek.service.js`; prompts versionados; Zod; validación de citas; nunca aprueba, garantiza, diagnostica ni calcula montos. Los agentes usan el motor compartido (ADR 0032): herramientas de solo lectura, límites y memoria aislada por titular. Los ocho agentes son motores internos activados por eventos de negocio (ADR 0034); M05 (`/asegurado/agentes`) es el catálogo de orientación de los ocho agentes y se presenta al asegurado (ADR 0038), sin dar acceso a datos de otra persona; ninguna lectura (GET), recarga o navegación llama al proveedor.
3. **Correo:** solo `notifications.service` envía con Resend.
4. **Datos:** solo sintéticos; secretos solo en `.env`.
5. **Dependencias:** una por una, con paquete, versión, propósito, compatibilidad y comando, esperando autorización.

6. **Consentimiento y datos sensibles:** aceptar términos no equivale a autorización general; consentimiento, revocación, acceso, rectificación, supresión, exportación, conservación y eliminación deben documentarse y validarse antes de implementarse.
7. **Continuidad:** registrar decisiones y contradicciones en ADR; conservar la procedencia de auditorías y coordinar el estado entre Claude Code y Codex.

## Flujo de trabajo

- Cada comando de staging debe comprobarse; ante cualquier fallo se detienen commit y push. Antes de confirmar se revisa `git diff --cached` y solo se publican estados coherentes y funcionales.

- Ramas `feature/*` o `fix/*` desde `develop`, con pull request (`docs/gobernanza/flujo-git.md`). `Ana` se conserva; `main` solo por PR. Sin merge sin autorización.
- La política de Git (antes y después de cada tarea, commits y push) está en `AGENTS.md` § "Política de Git" y es obligatoria.
- Commit y push a la rama de trabajo están autorizados al completar una tarea aprobada y verificada. Esa autorización **no** cubre instalar dependencias, tocar `main`, agregar funcionalidades ni acciones destructivas.
- Antes de cada tarea: leer documentación, revisar código, explicar el objetivo, proponer el plan y los archivos, esperar aprobación.
- Después: explicar en español, ejecutar pruebas, reportar errores y limitaciones, mostrar archivos modificados, proponer commit.
- La responsable está aprendiendo Full Stack: explicar cada paso, archivo, comando y decisión en español.
- Entorno: Windows con PowerShell. `psql` está en el PATH del usuario; si una terminal no lo encuentra: `C:\Program Files\PostgreSQL\17\bin\psql.exe`.
- Base de datos: nunca leer ni mostrar `backend/.env` ni `backend/.env.migrations`; nunca pedir contraseñas en el chat (ADR 0014).

## Fuera del alcance

Los 12 temas complementarios de investigación de FWD, MCP, RAG avanzado, embeddings, agentes en ejecución permanente (demonios, temporizadores propios o bucles sin evento; la memoria persistente del ADR 0032 y los motores internos activados por eventos de negocio, con ejecución posterior a la respuesta, persistente, acotada y recuperable del ADR 0034 sí están autorizados), múltiples proveedores de IA, pagos, venta, cotización, intermediación y microservicios.

## Credenciales

- Aplicar la sección "Protección de archivos de credenciales" de `AGENTS.md`: excluir los `.env` reales de toda búsqueda general, leer solo plantillas `*.example` y transmitir esta regla a los subagentes.
