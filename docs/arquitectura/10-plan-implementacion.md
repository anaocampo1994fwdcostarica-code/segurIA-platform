# 10 · Plan de implementación

> Plan incremental de SegurIA. Arquitectura: `08-arquitectura.md`. Decisiones: `09-decisiones-arquitectonicas.md`.
>
> Responsable: Ana María Ocampo Esquivel · FWD Costa Rica · 2026

---

## 1. Supuestos y estado de validación

- Fechas de entrega de FWD: **3 de diciembre de 2026** y **9 de diciembre de 2026**.
- **El cronograma es PROVISIONAL.** Los documentos oficiales del proyecto final y del plan de producción **no están en el repositorio**, por lo que no se ha asignado qué entregable corresponde a cada fecha.
- Rama de trabajo: `Ana`. No se trabaja en `main`.
- Solo datos sintéticos.

## 2. Estados de una funcionalidad

| Estado              | Significado                                                                                                |
| ------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Implementada**    | Funciona de punta a punta con datos sintéticos, con autorización, pruebas en verde y documentación OpenAPI |
| **Parcial**         | Parte del flujo funciona; se indica exactamente qué falta                                                  |
| **Pendiente**       | No iniciada                                                                                                |
| **Mejora opcional** | No forma parte del alcance obligatorio                                                                     |

Una pantalla estática, datos simulados sin funcionalidad o una ruta vacía **no** cuentan como módulo implementado.

**Nunca** se sacrifican seguridad, privacidad ni requisitos obligatorios para cumplir una fecha.

## 3. Fase 0 · Cimientos

| Tarea | Contenido                                                                                                                                                            | Estado                                                                                                                                                                   |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0.1   | Estructura de carpetas (47)                                                                                                                                          | Implementada                                                                                                                                                             |
| 0.2   | Documentación base: 08–10, ADR 0001–0013, gobernanza, `AGENTS.md`, `CLAUDE.md`                                                                                       | Implementada                                                                                                                                                             |
| 0.3   | Validación documental, `.gitignore`, política de Git, primer commit                                                                                                  | Implementada. Documentos oficiales (FWD 01–07, anteproyecto, plan de producción, marca, mockups) **pendientes** de incorporar como referencia local                      |
| 0.4   | Backend mínimo: `package.json`, `app.js` / `index.js`, `config/env.js`, `AppError`, middlewares base, `/api/health`                                                  | Implementada (verificación manual; sin pruebas automatizadas aún)                                                                                                        |
| 0.5   | PostgreSQL: base `seguria_dev`, usuarios separados (ADR 0014), migración `organizations` reversible, seeder sintético, `/api/ready`                                  | Implementada en desarrollo local (verificación manual; sin pruebas automatizadas aún)                                                                                    |
| 0.6   | Frontend mínimo: Vite + React + TypeScript 6.0.3 (ADR 0015), `config.ts`, `api.ts`, proxy de desarrollo, rutas por rol **bloqueadas**, página técnica de diagnóstico | Implementada (verificación manual y en navegador; sin pruebas automatizadas aún). `AuthContext` pendiente hasta la autenticación. La página de diagnóstico **no** es M01 |
| 0.7   | Calidad: Jest, Testing Library, Supertest, ESLint, Prettier, `tsc --noEmit`, cobertura y auditoría de dependencias                                                   | Implementada; auditoría npm registrada y riesgos moderados conservados. **Requisito:** base independiente `seguria_test`; las pruebas nunca usan `seguria_dev`           |
| 0.8   | Swagger por módulo y GitHub Actions (lint, test, audit, tsc)                                                                                                         | Implementada; CI, Swagger UI, contrato OpenAPI, pruebas y auditorías registradas                                                                                         |

Criterios de aceptación de la fase 0:

- `/api/health` responde 200 con la base de datos disponible y 503 sin ella.
- `db:migrate` y `db:migrate:undo` funcionan.
- `npm test`, `npm run lint` y `tsc --noEmit` en verde, local y en CI.
- `.env` ignorado; `.env.example` sin valores.

## 4. Bloques funcionales (cronograma provisional)

| Bloque | Fechas tentativas | Contenido                                                                                                                        | Demostración esperada                                                           |
| ------ | ----------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 1      | 27–29 nov         | Fase 0 + identity-access + organizations + pruebas de aislamiento                                                                | Login con 3 roles; un gestor no ve datos de otra organización ni datos privados |
| 2      | 30 nov–3 dic      | document-management + insurance-policies + PolicyReader + WF1 + notificaciones por correo + Dashboard inicial                    | Subir póliza sintética → extraer → revisar y confirmar → correo                 |
| 3      | 4–6 dic           | knowledge + CoverageAI / ExclusionAI / SeguroChat · claims-tracking + ClaimAssistant + DocumentCheck + WF2                       | Preguntas con citas verificables; seguimiento de un reembolso                   |
| 4      | 7–9 dic           | insurance-finance + CostAdvisor / FinancialInsights + WF3 · assistance · Business · administración · endurecimiento · despliegue | Hito previsto: alcance funcional integrado y preparado para despliegue. No es evidencia de despliegue; el estado local y los pendientes se registran abajo. |

Este cronograma es exigente. Si el tiempo no alcanza, se informa con honestidad el estado de cada módulo (implementado, parcial o pendiente) en lugar de presentar pantallas sin funcionalidad.

## 5. Obligatorio frente a opcional

| Obligatorio                                                                                                                                          | Mejora opcional                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 12 módulos base del anteproyecto, organización de implementación M01–M16, 3 roles, 5 ramos, 8 agentes, 3 workflows, DeepSeek, Resend                  | Supabase Storage en producción (alternativa en evaluación) |
| Entorno de staging (doc FWD 07)                                                                                                                      | —                                                          |
| Aislamiento institucional y privacidad documental; Ley 8968                                                                                          | Streaming de respuestas en SeguroChat                      |
| Checklists de los docs FWD 01–07 (capas, Zod, AppError, JWT y refresh, helmet, CORS, rate limit, migraciones, Jest, ESLint, CI, health check, HTTPS) | Docker Compose, Husky                                      |
| Governance Pack y ADR 0001–0003                                                                                                                      | Funciones avanzadas del visor PDF                          |
| Solo datos sintéticos                                                                                                                                | —                                                          |

**Staging es obligatorio.** El doc FWD 07 (§2 y checklist §12) establece que lo que llega a producción ya pasó por staging, con la misma configuración y versiones. Se requiere una base de datos por entorno (desarrollo, staging, producción) y datos de staging sintéticos o anonimizados.

## 6. Política de dependencias

Ninguna dependencia se instala sin seguir estos pasos:

1. Indicar paquete y versión.
2. Explicar su propósito.
3. Verificar compatibilidad (Node.js LTS, Express 5, CommonJS o TypeScript según el caso).
4. Presentar el comando.
5. Esperar autorización.

No se instalan todas a la vez. No se agregan SDK de DeepSeek ni de Resend si `fetch` nativo cubre la necesidad.

### Backend (aprobadas conceptualmente)

| Paquete                                 | Propósito                                                   |
| --------------------------------------- | ----------------------------------------------------------- |
| express (v5)                            | API REST                                                    |
| sequelize, pg, pg-hstore                | ORM con PostgreSQL                                          |
| sequelize-cli (dev)                     | Migraciones y seeders                                       |
| zod                                     | Validación de entradas, entorno y salidas de IA             |
| jsonwebtoken                            | JWT                                                         |
| bcrypt                                  | Hash de contraseñas (factor 12)                             |
| helmet, cors, express-rate-limit        | Seguridad perimetral                                        |
| cookie-parser                           | Leer la cookie del refresh token                            |
| Librería CSRF (por seleccionar)         | Protección CSRF probada                                     |
| multer                                  | Carga de PDF con límites                                    |
| pdfjs-dist                              | Extracción de texto (compatibilidad CommonJS por verificar) |
| swagger-ui-express                      | Documentación de la API                                     |
| dotenv, morgan (dev), nodemon (dev)     | Entorno, logs, recarga                                      |
| jest, supertest, eslint, prettier (dev) | Calidad y pruebas                                           |

### Frontend (aprobadas conceptualmente)

| Paquete                                                                                                                                                                                                              | Propósito                               |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| react, react-dom, react-router-dom                                                                                                                                                                                   | Interfaz y rutas                        |
| typescript, vite, @vitejs/plugin-react                                                                                                                                                                               | Tipado y build                          |
| recharts                                                                                                                                                                                                             | Gráficos (Dashboard, Finance, Business) |
| pdfjs-dist                                                                                                                                                                                                           | Visualización de PDF                    |
| jest, jest-environment-jsdom, @testing-library/react, @testing-library/jest-dom, @testing-library/user-event, babel-jest, @babel/preset-env, @babel/preset-react, @babel/preset-typescript, identity-obj-proxy (dev) | Pruebas                                 |

## 7. Definition of Done

### Ampliación pública posterior a la tarea 1.3

La experiencia pública incorpora hero fotográfico panorámico, carrusel de las cinco categorías, páginas informativas públicas, FAQ y footer institucional. La aprobación visual permanece pendiente; la tarea 1.4 no se inicia.

- [ ] Rutas con Zod, `require-auth`, rol y propiedad; recurso ajeno → `404`.
- [ ] Prueba de aislamiento: otro asegurado, un gestor y el administrador **no** leen recursos privados.
- [ ] Jest en verde; lint y `tsc` en verde en CI.
- [x] Frontend: cobertura mínima del **80 %** en statements, branches, functions y lines (doc FWD 04 §14). Se priorizan pruebas de comportamiento, seguridad y funcionalidades críticas.
- [ ] OpenAPI del endpoint actualizado.
- [ ] Logs sin datos personales; solo datos sintéticos.
- [ ] IA: salida validada con Zod, citas validadas (existencia, autorización, versión, correspondencia), ruta de información insuficiente, cifras solo desde finance, lenguaje prohibido bloqueado.
- [ ] Base de datos: migración reversible probada con `undo`.
- [ ] Estado del módulo actualizado en este documento.

## 8. Criterios de aceptación clave

1. Un gestor nunca obtiene un `individual_policy` ni un `personal_private` (API ni descarga), demostrado con una prueba.
2. Un PDF sin texto extraíble produce un aviso claro; un PDF con texto genera cláusulas en `needs_review` hasta confirmación.
3. CoverageAI y SeguroChat devuelven citas válidas o el mensaje de información insuficiente.
4. WF2 y WF3 no envían correos duplicados (`dedupe_key`); solo el backend envía correos.
5. En emergencias en Costa Rica, el 911 aparece primero.
6. Finance calcula por moneda, sin conversión y sin contar dos veces un gasto.

## 9. Estado de los módulos

| Módulo                           | Estado                                                                                                                                                                                                                           |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M02 Mis seguros y pólizas        | Parcial: pólizas propias, números cifrados, versiones PDF inmutables, catálogo y condiciones institucionales. Sin IA ni notificaciones.                                                                                          |
| M09 Gestión documental           | Parcial: PDF privado, clasificación, hash, metadatos, extracción limitada y descargas autorizadas. OCR y almacenamiento remoto duradero pendientes.                                                                              |
| M03 SegurIA Intelligence         | Parcial: análisis, cláusulas citadas, confirmación y consultas; modelo real sin ejercitar.                                                                                                                                       |
| M04 SegurIA Asistente             | Parcial: conversación con citas y abstención; modelo real sin ejercitar.                                                                                                                                                         |
| M05 Agentes IA                   | Parcial: catálogo de ocho agentes, página propia para siete, SeguroChat en su conversación y botón flotante (ADR 0038, enmienda 1); ejecución y trazabilidad disponibles en los flujos existentes. Pendientes: estabilizar la integración de eventos de PolicyReader con los análisis y verificar el recorrido completo del asegurado; validación con proveedor real no realizada. Evidencia: `frontend/src/pages/private/AgentsPage.tsx`, `frontend/src/components/agents/`, `backend/src/modules/insurance-intelligence/orchestration/triggers.js`, informe de Fase 3. |
| M10 SegurIA Knowledge            | Parcial: fuentes, versiones, visibilidad y gestión básica; sin procedimientos institucionales desde documentos.                                                                                                                  |
| M07 Reembolsos                   | Implementado con seguimiento personal, requisitos, adjuntos privados, historial, estados y abonos. Recordatorios pendientes.                                                                                                     |
| M08 SegurIA Finance              | Implementado con gastos, resumen determinista por CRC/USD y abonos desde una fuente única. IA real pendiente.                                                                                                                    |
| M01 Dashboard inteligente        | Implementado: datos personales servidos por módulos autorizados; finanzas conserva CRC/USD separados; sin llamadas automáticas a IA. Bandeja de notificaciones no disponible.                                                    |
| M06 SegurIA Asistencia           | Implementado: orientación por póliza, Knowledge, 911 y estados vacíos; no diagnostica ni promete cobertura.                                                                                                                      |
| M11 Red de proveedores/contactos | Implementado: fuente, fecha, vigencia, visibilidad y separación institucional/sintética; alcance del gestor restringido a su organización. La confirmación de fuente es institucional, no verificación independiente de SegurIA. |
| M14 SegurIA Business             | Implementado: resumen de productos, proveedores y Knowledge; estadísticas de pólizas suprimidas bajo cinco titulares. No expone registros personales.                                                                            |

### Estado del trabajo de los ocho agentes y ventana propuesta (2026-12-11)

Versión breve para el plan maestro; el desglose de estado, evidencia y fechas está en `docs/cronograma/2026-12-11-estado-y-ventana-fase3.md`.

Los estados siguientes describen evidencia local del repositorio, no una aceptación del profesor, una publicación ni una validación con proveedor real. **Hecho** significa que existe el flujo y evidencia dirigida; **Parcial** significa que existe una capacidad pero tiene una brecha de integración, estabilidad o validación; **Pendiente** significa que no hay evidencia de finalización.

| Trabajo | Estado | Evidencia / brecha |
|---|---|---|
| ADR de clasificación funcional y propuesta de redacción RF/HU | Hecho en esta entrega documental | `docs/adr/0038-clasificacion-funcional-ocho-agentes.md` y `docs/agentes/anteproyecto-propuesta-rf-hu-m05.md`; pendiente de revisión del profesor. |
| Catálogo M05 con ocho tarjetas, datos de entrada/salida y formularios por agente | Hecho | `frontend/src/components/agents/catalog.ts` y `AgentWorkspace.tsx` (formularios en la página de cada agente, enmienda 1 del ADR 0038); pruebas dirigidas y suites en `docs/auditoria/calidad/2026-12-11-fase-3-modulo-m05-agentes-ia.md:8-24`. |
| Conexión de los agentes a sus flujos y servicios existentes | Parcial | `orchestration/triggers.js:5-22`, `business.routes.js:35-89` y `orchestration/handlers/`; no se duplica lógica. Las pruebas amplias de `business-routes` e `insights-routes` consignan fallos relacionados con eventos/resultados de póliza (`docs/auditoria/calidad/2026-12-11-fase-3-modulo-m05-agentes-ia.md:25-28`). |
| PolicyReader: análisis invocado y ciclo de estado visible extremo a extremo | Parcial | Servicio y manejador presentes (`contract-policy-reader.service.js`, `policy-reader.handler.js:10-37`); la suite de integración registrada presenta fallos en los escenarios dependientes de eventos (`docs/auditoria/calidad/2026-12-11-fase-3-modulo-m05-agentes-ia.md:25-28`). Falta estabilizar y demostrar el ciclo en navegador. |
| CoverageAI, ExclusionAI, CostAdvisor, ClaimAssistant, DocumentCheck, FinancialInsights y SeguroChat: flujos dirigidos y protecciones | Hecho para los recorridos dirigidos probados; integración general sigue Parcial | Código en `orchestration/handlers/`, `business.routes.js`, `intelligence.routes.js`; informe de calidad Fase 3 registra pruebas dirigidas aprobadas y fallos de suites amplias. |
| Pruebas de acceso, rechazo no autorizado, trazabilidad y abstención | Hecho en suites dirigidas | Informe `docs/auditoria/calidad/2026-12-11-fase-3-modulo-m05-agentes-ia.md`. Las fallas amplias se mantienen separadas; no se presentan como verdes. |
| Validación funcional del modelo/proveedor real y gasto por recorrido | Pendiente | La evidencia actual de Fase 3 usa simulador; no se atribuye validación real a la versión actual. Requiere autorización y revisión de presupuesto por separado. |
| Revisión académica de clasificación y texto RF/HU propuesto | Pendiente | Requiere comentario/aprobación del profesor; el PDF original no se modifica con esta entrega. |
| Demostración integral del catálogo en navegador sobre datos de demo | Pendiente | Requiere verificar los ocho recorridos con sesión y datos propios de prueba en el entorno manual después de estabilizar PolicyReader. |

#### Ventana de trabajo propuesta: 11–16 de diciembre de 2026

Esta es una propuesta de planificación local y **no una fecha oficial de entrega**: el cronograma externo vigente no está disponible en el repositorio para comprobarlo.

| Fechas propuestas | Trabajo | Resultado esperado |
|---|---|---|
| 11 dic | Alinear ADR, propuesta RF/HU, catálogo y cronograma con el commit vigente | Documentación coherente; revisión académica aún pendiente. |
| 12–13 dic | Corregir/estabilizar el registro y consumo de eventos de análisis de póliza; repetir suite de integración pertinente | PolicyReader con estados de extremo a extremo y regresiones verificadas. |
| 14 dic | Recorrido de navegador de los ocho agentes con datos sintéticos, permisos y resultados/citas | Evidencia de demostración y lista de fallos reproducibles. |
| 15–16 dic | Cierre de brechas, repetir lint/pruebas/build relevantes y preparar demostración; revisar texto RF/HU con profesor si hay respuesta | Decisión documentada sobre pendientes; no implica despliegue ni prueba real del proveedor. |

La ventana queda sujeta a disponibilidad del entorno, respuesta académica y decisión independiente sobre proveedor real; no se habilita proveedor ni se cambia configuración de IA por este cronograma.
| M15 Administración del sistema   | Implementado: vistas agregadas de usuarios, organizaciones, privacidad, estado de servicios y consumo no sensible; auditoría consultable y n8n siguen pendientes.                                                                |

# Condiciones de privacidad para la implementación

Antes de habilitar registro, autenticación, módulos privados o capacidades de
IA con datos de usuarios deben definirse y validarse los avisos, consentimientos,
revocación, solicitudes de derechos, conservación, eliminación, trazabilidad y
contratos de proveedores. La aceptación de términos no sustituye el
consentimiento específico cuando corresponda.

La implementación actual y las demostraciones continúan limitadas a datos
sintéticos. La tarea 0.8 añade únicamente CI; no se autoriza tratamiento real
ni se inicia la fase 1.

## 10. Plan definitivo de diez fases

La numeración formal del proyecto comprende las fases 0 a 9. No se asignan
fechas sin evidencia oficial del cronograma de FWD.

| Fase | Objetivo                                                  | Tareas principales                                                                                                            | Estado                                                                                                                                         |
| ---- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 0    | Fundamentos tecnológicos, calidad, seguridad y gobernanza | 0.1–0.8, PostgreSQL, pruebas, CI, documentación y auditorías                                                                  | Completada; línea base `691afbb`                                                                                                               |
| 1    | Identidad, páginas públicas, acceso y aislamiento         | 1.1–1.8: diseño, inicio, registro, sesión, roles, organizaciones, privacidad y aislamiento                                    | Cierre técnico 1.8 verificado; pendientes externos documentados                                                                                |
| 2    | Pólizas y gestión documental                              | 2.1–2.7: seguros, documentos, PDF, clasificación, metadatos, acceso y almacenamiento                                          | Parcial: M02 y M09 en alcance base; IA, workflows y notificaciones pendientes                                                                  |
| 3    | IA documental y automatización                            | 3.1–3.8: proveedor aprobado, PolicyReader, extracción, validación, trazabilidad, costos, n8n y Resend                         | Cierre técnico local (2026-12-07) con datos sintéticos; pendientes externos documentados                                                       |
| 4    | Inteligencia de seguros y Knowledge                       | 4.1–4.8: Intelligence, Asistente, CoverageAI, ExclusionAI, SeguroChat, Knowledge, citas y evaluación                            | Implementada en desarrollo con modo simulado; evaluación con el modelo real pendiente                                                          |
| 5    | Reembolsos e indemnizaciones                              | 5.1–5.6: seguimiento personal, requisitos, documentos privados, montos y abonos; ClaimAssistant/DocumentCheck simulados       | Implementada en backend y frontend con pruebas dirigidas; recordatorios/n8n pendientes                                                         |
| 6    | Finanzas                                                  | 6.1–6.7: gastos, primas pagadas, deducibles, copagos, reembolsos recibidos y agregados por moneda; FinancialInsights simulado | Implementada en backend y frontend con aritmética decimal exacta; proveedor IA real pendiente                                                  |
| 7    | Asistencia y proveedores                                  | 7.1–7.6: asistencia, red, contactos, fuentes, emergencias y guías                                                             | Implementada; pruebas dirigidas y aislamiento por organización. Fuentes confirmadas por gestores, sin verificación independiente.              |
| 8    | Dashboards, Business y administración                     | 8.1–8.8: dashboard, Business, gestor, administración, métricas, usuarios, auditoría y notificaciones                          | Implementada en su alcance disponible; métricas agregadas con umbral cinco. Bandeja de notificaciones, auditoría consultable y n8n pendientes. |
| 9    | Validación integral y defensa                             | 9.1–9.9: funcionalidad, integración, E2E, IA, seguridad, privacidad, accesibilidad, staging y defensa                         | Pendiente                                                                                                                                      |

Cada fase exige objetivo, alcance, dependencias, tareas numeradas, módulos,
roles, entregables, criterios de aceptación, pruebas, riesgos, evidencias,
documentación, criterio de cierre y estado. Las fases posteriores conservan la
restricción de datos sintéticos y no autorizan tratamiento real por sí mismas.

## 10.1 Fase 1 propuesta de ejecución

### 1.1 Sistema de diseño e identidad visual

Consultar `docs/marca/`, `docs/mockups/`, `docs/anteproyecto/` y `docs/fwd/`.
Validar el libro de marca definitivo y preparar logotipo, isotipo, favicon,
tokens, colores, tipografías, espaciado, botones, formularios, estados,
navegación, responsive y accesibilidad. No copiar código de Stitch ni incluir
los 89 mockups en el bundle.

### 1.2 Página pública de inicio

Construir la primera página pública definitiva con navegación pública y
contenido sintético aprobado. Esta tarea permitirá visualizar por primera vez la
interfaz definitiva de SegurIA; no sustituirá la página técnica de diagnóstico.

### Estado de la tarea 1.2

La tarea 1.2 está **COMPLETADA dentro de su alcance aprobado**, con línea base
técnica `4f1571d`. La responsable aportó aprobación visual manual y evidencia
externa de CI #17 exitoso; no se presenta como inspección directa de capturas,
logs o artefactos. La siguiente actividad es la tarea 1.3, que no se inicia en
este cierre.

### 1.3 Componentes públicos reutilizables

Implementar layout, navegación, mensajes, formularios, carga, error y estados
vacíos conforme al sistema de diseño. Validar teclado, contraste, responsive y
consistencia visual.

### Estado de la tarea 1.3

En implementación. Se extraen componentes públicos institucionales reutilizables
sin iniciar la tarea 1.4. El estado visual definitivo queda pendiente de
validación de la responsable.

### 1.4 Registro y consentimiento

Diseñar el flujo de registro con datos sintéticos, presentación de documentos
legales preliminares, versiones y consentimiento específico cuando corresponda.
La validación jurídica definitiva continúa pendiente.

### 1.5 Inicio de sesión y recuperación

Implementar inicio de sesión, recuperación y verificación de correo mediante
los mecanismos aprobados, sin exponer credenciales y sin datos reales.

### 1.6 Sesiones, roles y organizaciones

Configurar sesiones seguras, roles de asegurado, gestor y administrador,
organizaciones y límites institucionales. La autorización real permanecerá en
backend.

### Estado de la tarea 1.6 (2026-12-06)

**Implementado y verificado con pruebas automatizadas** (evidencia:
`docs/auditoria/calidad/2026-12-06-tarea-1-6-roles-organizaciones.md`):

- Migración incremental y reversible `organization_memberships` (`user_id` único, FK RESTRICT a
  `users` y `organizations`). Aplicada, revertida y reaplicada solo en `seguria_test`.
- `requireAuth` añade `organizationId` (organización ACTIVA del gestor, leída de la base en cada
  petición). Middlewares `requireRole`, `requireActiveOrganization` y `requireOrganizationScope`
  (denegación por defecto; organización ajena → 404).
- Endpoints `/api/organizations/current`, `/api/organizations/:id` y `/api/admin/*`
  (organizaciones, localización de cuentas por correo y asignación de rol/organización).
  `platform_admin` nunca se concede por API; nadie modifica su propio acceso; los cambios
  efectivos y la desactivación de una organización revocan sesiones (motivo `admin`).
- `/api/auth/me` incluye `organization` (solo gestores). El registro público sigue creando solo
  `insured`.
- Frontend: `RequireRole`, `/inicio` con redirección por rol, `PrivateLayout` con navegación y
  cierre de sesión, y portales iniciales `/asegurado`, `/aseguradora` y `/admin` (sin dashboards
  ni datos simulados).

**Pendiente:** interfaz de administración de organizaciones y gestores (los endpoints existen)
y migración en Supabase demo. Las migraciones locales están aplicadas en desarrollo y manual;
`AccessContext` y las pruebas de aislamiento automatizadas se completan en 1.7–1.8.

### 1.7 AccessContext y privacidad

Aplicar `AccessContext`, separación de recursos, Centro de Privacidad inicial,
consentimientos versionados, revocación y solicitudes de derechos como alcance
documental y técnico previamente autorizado.

### Estado de la tarea 1.7 (2026-12-07)

**Implementado y verificado con pruebas automatizadas** (evidencia:
`docs/auditoria/calidad/2026-12-07-tarea-1-7-accesscontext-privacidad.md`):

- `AccessContext` centralizado (arquitectura §11.4) y middleware `attachAccessContext`.
- Migración incremental y reversible `privacy_requests`; aplicada en `seguria_test`
  (subida, revertida y reaplicada) y en `seguria_dev`; manual completó sus 11 migraciones el 2026-12-07. Supabase demo conserva 9/11.
- Endpoints `/api/privacy/*` (solo asegurado: consulta, rectificación del nombre,
  exportación JSON, consentimiento específico append-only, solicitudes de derechos) y
  `/api/admin/privacy-requests` (solo metadatos y estados de atención).
- Frontend: Centro de Privacidad en `/asegurado/privacidad`.

**Pendiente:** validación jurídica de plazos, procedimientos y conservación; ejecución de
eliminaciones (manual, nunca automática); rectificación del correo; interfaz administrativa
de solicitudes; migración en Supabase demo (9/11).

### 1.8 Pruebas de aislamiento y cierre

Estado: pruebas automatizadas de aislamiento verificadas en CI y migraciones
locales manuales completadas (11 aplicadas, 0 pendientes). La matriz de casos,
resultados y limitaciones manuales está en
`docs/auditoria/calidad/2026-12-07-tarea-1-8-aislamiento.md`. Esto cierra el
trabajo técnico de aislamiento de la fase 1. La usuaria confirmó en navegador el
inicio de sesión de las cinco cuentas sintéticas y el control de acceso a
`/asegurado`; el resto de la revisión visual sigue pendiente. No declara
cumplimiento jurídico ni preparación de producción.

Dependencias de la fase 1: fase 0 estable, decisiones de privacidad, revisión
de marca y mockups pertinentes, diseño de contratos HTTP, autorización de
dependencias y datos exclusivamente sintéticos.

Entregables: sistema de diseño, página pública, flujos de acceso, controles de
organización, Centro de Privacidad inicial, pruebas y documentación.

## 10.2 Matriz de trazabilidad de módulos

| Módulo                               | Contexto              | Inicio | Consolidación | Roles                           | Dependencias                     | Pruebas                           |
| ------------------------------------ | --------------------- | -----: | ------------: | ------------------------------- | -------------------------------- | --------------------------------- |
| M01 Dashboard inteligente            | Experiencia asegurado |      1 |             8 | Asegurado                       | acceso, seguros, datos agregados | UI, autorización, integración     |
| M02 Mis seguros y pólizas            | Pólizas               |      2 |             8 | Asegurado, gestor según alcance | documentos, aislamiento          | acceso, PDF, integración          |
| M03 SegurIA Intelligence             | IA seguros            |      4 |             8 | Asegurado                       | Knowledge, citas, proveedor      | evaluación, seguridad             |
| M04 SegurIA Asistente                 | Asistencia contextual |      4 |             8 | Asegurado                       | IA, fuentes                      | comportamiento, prompt injection  |
| M05 Agentes IA                       | Orquestación          |      3 |             9 | Asegurado, sistema              | contratos, trazabilidad          | evaluación, límites               |
| M06 SegurIA Asistencia               | Orientación           |      7 |             8 | Asegurado                       | fuentes verificadas              | contenido, seguridad              |
| M07 Reembolsos e indemnizaciones     | Trámites personales   |      5 |             8 | Asegurado                       | documentos, seguimiento          | aislamiento, flujo                |
| M08 SegurIA Finance                  | Finanzas personales   |      6 |             8 | Asegurado                       | cálculos, monedas                | determinismo, integración         |
| M09 Gestión documental               | Documentos            |      2 |             3 | Asegurado, gestor según alcance | almacenamiento, acceso           | archivos, seguridad               |
| M10 SegurIA Knowledge                | Conocimiento          |      3 |             4 | Asegurado, sistema              | extracción, fuentes              | citas, evaluación                 |
| M11 Red proveedores/contactos        | Proveedores           |      7 |             8 | Asegurado, gestor               | fuentes, organizaciones          | permisos, vigencia                |
| M12 Notificaciones                   | Comunicación          |      3 |             8 | Todos según evento              | Resend, n8n                      | deduplicación, privacidad         |
| M13 Seguridad y privacidad           | Transversal           |      1 |             9 | Todos                           | ADR 0017, consentimiento         | aislamiento, derechos, auditoría  |
| M14 SegurIA Business                 | Institucional         |      8 |             8 | Gestor                          | organizaciones, métricas         | segregación, agregación           |
| M15 Administración del sistema       | Administración        |      8 |             8 | Administrador                   | roles, auditoría                 | autorización, trazabilidad        |
| M16 Integraciones y automatizaciones | Plataforma            |      3 |             9 | Sistema                         | n8n, Resend, CI                  | contratos, fallos, observabilidad |

Los ocho agentes conservados son PolicyReader, CoverageAI, ExclusionAI,
CostAdvisor, ClaimAssistant, DocumentCheck, FinancialInsights y SeguroChat.
SeguroChat mantiene su decisión arquitectónica pendiente como ReAct acotado.

### Cierre documental de la tarea 1.1

La tarea 1.1 queda **COMPLETADA** con línea base técnica `c0cef37`. La
responsable confirmó manualmente en Chrome la carga y renderizado de Manrope e
Inter, la revisión responsive, el contraste y la etiqueta de desarrollo; también
aportó evidencia de 13 ejecuciones exitosas de GitHub Actions, incluida #13.
La siguiente actividad autorizada es 1.2, que permanece sin iniciar.

### Estado histórico previo de la tarea 1.1

La implementación del sistema de diseño y la incorporación tipográfica local
están realizadas en la rama `Ana`. Las pruebas locales y el build pasan. Queda
pendiente la verificación manual de `FontFaceSet`/DevTools y la evidencia remota
de GitHub Actions cuando exista conectividad; por ello la tarea 1.1 no se
declara cerrada definitivamente en este documento.

## 10.3 Cierre formal de la fase 0

La fase 0 queda formalmente **COMPLETADA** con línea base técnica en el commit
`691afbb`, integrado mediante el Pull Request #1. La ejecución remota #8 de
GitHub Actions fue informada como exitosa en `main` y `Ana`, con los tres
trabajos aprobados, artefactos generados y acciones fijadas por SHA completo.

Este cierre no constituye certificación de seguridad ni autorización de
producción. Permanecen como trabajo posterior: Helmet/CSP, autenticación,
autorización por roles y propietarios, aislamiento institucional, validación
jurídica, consentimientos, derechos de privacidad, vulnerabilidades moderadas,
trazabilidad académica, revisión visual de marca/mockups y tratamiento de datos
reales condicionado a validaciones jurídicas, técnicas, contractuales y
operativas.

## Estado de la tarea 1.4.3

La tarea 1.4.3 implementa el backend de registro público de asegurados:
consulta de versiones legales sintéticas vigentes, validación Zod estricta,
creación transaccional, rol y estado fijados por servidor, respuesta `202` no
enumeradora, límite específico y contrato OpenAPI. No incorpora correo, tokens,
sesiones, JWT ni frontend; esos alcances permanecen en 1.4.4 y 1.4.5. El diseño
se documenta en `docs/arquitectura/18-registro-backend-asegurados.md`.

## Estado de la tarea 1.4.4

La tarea 1.4.4 queda **CERRADA EN ALCANCE DE DESARROLLO**. La validaciÃ³n
integral de envÃ­o real se difiere a la fase 9 por la reescritura de enlaces del
remitente de pruebas. CI #28 y la prueba externa inocua fueron informadas como
exitosas. `EMAIL_PROVIDER=disabled` permanece predeterminado.

La tarea 1.4.5 queda preparada documentalmente en
`docs/arquitectura/20-preparacion-frontend-registro-verificacion.md`. No se
implementan pantallas, rutas funcionales ni cambios de frontend en este cierre.

La verificación segura de correo, el reenvío genérico, la activación de cuentas,
los tokens hash y el módulo notifications están implementados para pruebas
sintéticas. La prueba real de Resend, el dominio/remitente y la validación
remota de CI permanecen pendientes. La preparaciÃ³n documental de 1.4.5 se
encuentra en `docs/arquitectura/20-preparacion-frontend-registro-verificacion.md`;
su implementaciÃ³n permanece pendiente de autorizaciÃ³n.

## Estado consolidado posterior al commit 6a45dab

La tarea 1.3 queda **COMPLETADA dentro del alcance aprobado**. La validación
local final registra 8 suites, 29 pruebas, 84.80 % de statements, 82.24 % de
branches, 85.71 % de functions y 86.93 % de lines; TypeScript, ESLint,
Prettier, build y `git diff --check` fueron aprobados. La responsable informó
CI #19 y #20 exitosas para `79d4ad9` y `6a45dab`; Codex no inspeccionó
directamente los logs remotos.

La tarea 1.4 permanece pendiente de implementación. Su preparación técnica se
documenta en `docs/arquitectura/17-preparacion-tarea-1-4-registro-consentimiento.md`.
La ejecución se divide en 1.4.1 fundamentos de identidad y dependencias, 1.4.2
base de datos y migraciones, 1.4.3 backend de registro, 1.4.4 verificación de
correo, 1.4.5 frontend de registro y 1.4.6 validación integral y cierre.

La subtarea 1.4.2 queda implementada localmente en el commit de modelo de datos
y migraciones, con `seguria_test` validada y `seguria_dev` deliberadamente sin
aplicar. Su evidencia se conserva en
`docs/auditoria/calidad/2026-12-02-tarea-1-4-2-fundamentos.md`.

La siguiente actividad autorizada es la tarea 1.1, sistema de diseño e
identidad visual de SegurIA. No se inicia en este cierre.

## Actualización E.1 — Estado de la tarea 1.4 (2026-12-03)

Las subtareas 1.4.1–1.4.5 cuentan con implementación local y la responsable reporta una demostración manual de registro, consentimiento y activación. La subtarea 1.4.6 y el cierre integral permanecen pendientes: E.1 detectó que las limpiezas de algunas pruebas de integración no validan la identidad efectiva del usuario de aplicación antes de borrar fixtures. No ejecutar esas pruebas ni declarar 1.4.6 completada hasta cerrar esa barrera y repetir la regresión. La publicación E.2 también permanece pendiente.

## E.1.3 — Cierre de R19 y estado de E.2 (2026-12-03)

Evidencia operativa aportada por la responsable mediante ejecución local controlada: escenarios A/B/C y rollback real satisfactorios; integración backend 3 suites/18 pruebas, código 0; unitarias backend 32/267; frontend 13/47. Codex no repitió esas ejecuciones. R19 queda mitigado y verificado solo para los hooks destructivos de las suites de integración existentes. Se mantienen las limitaciones registradas en el documento 20 y en el registro de riesgos. La tarea 1.4.6 continúa pendiente de cierre funcional integral; el cierre de R19 no autoriza producción ni datos reales. E.2 queda preparado para revisar y consolidar cambios, sin commit o publicación autorizados en esta etapa.

## Tarea 1.4.6 — Validación y cierre del registro y verificación (2026-12-03)

**Estado: COMPLETADA TÉCNICAMENTE CON OBSERVACIONES.** El alcance técnico de
1.4 (registro, consentimiento, verificación y reenvío) queda cerrado en
desarrollo con datos sintéticos. No autoriza producción ni datos reales.

Línea base: `ea35512` publicada en `Ana` (CI SegurIA #30 exitoso, informado por
la responsable; Claude Code no inspeccionó directamente sus logs) e integrada en
`main` mediante el PR #2.

### Criterios y evidencia

| Ámbito       | Escenarios                                                                                                                                                                                                                                                                    | Evidencia                                                                                                   |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Registro     | Documentos vigentes, ausencia de documentos (503), consentimientos independientes y no preseleccionados, validación de campos, contraseña y confirmación, envío duplicado, registro válido, duplicado sin enumeración, concurrencia, errores de red/servidor, límite 5/15 min | Integración (`registration.test.js`), unitarias backend y frontend (`RegistrationPage.test.tsx`)            |
| Verificación | Enlace válido, inválido, expirado, reutilizado y reemplazado por reenvío; solo `POST` activa; doble verificación bloqueada; token retirado del fragmento visible; sin almacenamiento persistente ni registro en logs; sin creación de sesión                                  | Integración (`email-verification.test.js`), unitarias backend y frontend (`EmailVerificationPage.test.tsx`) |
| Reenvío      | Respuesta genérica 202, cooldown de 60 s, máximo 5 emisiones en 24 h, invalidación del enlace anterior, límite 3/15 min, indisponibilidad                                                                                                                                     | Integración y unitarias (`email-verification.service.test.js`, `registration.routes.test.js`)               |
| Manual       | Registro y activación de una cuenta sintética en `seguria_manual` mediante navegador y captura controlada                                                                                                                                                                     | Informado por la responsable (sección E del documento 20)                                                   |

### Correcciones de esta tarea

- `EmailVerificationPage`: estado de carga «Verificando…» con `aria-busy`,
  bloqueo de doble envío y conservación del token **solo en memoria** ante
  fallos transitorios (red, tiempo agotado o 429), para reintentar sin pedir un
  enlace nuevo. Un rechazo del servidor sigue invalidando la acción.
- Pruebas nuevas: reintento tras fallo de red y bloqueo de doble envío en la
  verificación; confirmación distinta, doble envío y errores de red, 500 y 429
  en el registro; límites específicos de `/verify-email` y
  `/resend-verification`.
- Conversión a UTF-8 de 17 líneas guardadas en Windows-1252 en este plan, el
  documento 20 y el registro de riesgos, sin cambios de contenido.

Resultados locales tras los cambios: backend 32 suites/269 pruebas unitarias;
frontend 13 suites/53 pruebas, cobertura de líneas 86,62 %; lint, formato,
TypeScript y build satisfactorios. Las pruebas de integración no se repitieron
porque los cambios no afectan al código de backend que ejercitan.

### Observaciones que no bloquean el cierre técnico

1. **Resend:** la entrega real de correo no está validada. El proveedor sigue
   deshabilitado y la captura manual no acredita entrega.
2. **Documentos legales:** son sintéticos y no tienen validación jurídica.
3. **Revisión manual pendiente:** no se acreditó una matriz manual completa de
   resoluciones responsive ni de navegación por teclado en todas las pantallas.
   Los casos negativos (expiración, reutilización, reemplazo) están cubiertos
   por pruebas de integración contra PostgreSQL, no por validación manual.

### Transición a 1.5

1.5 (inicio de sesión y recuperación de contraseña) puede comenzar. Requisitos
previos:

- Aprobar, una por una, las dependencias candidatas (`jsonwebtoken`, mecanismo
  CSRF y, si corresponde, `cookie-parser`) según la política de dependencias.
- Decidir mediante ADR el transporte de la sesión (cookie `HttpOnly` frente a
  encabezado), su duración y la rotación.
- Reutilizar el patrón de token de un solo uso con hash, expiración y
  invalidación de la verificación de correo para la recuperación de contraseña.
- Solo las cuentas `active` podrán iniciar sesión; las pendientes de
  verificación recibirán una respuesta genérica.

## Tarea 1.5 — Bloque A: fundamentos de autenticación (2026-12-04)

**Estado: COMPLETADO.** Decisiones en la ampliación del ADR 0010.

- Dependencias: `jsonwebtoken` 9.0.3, `cookie-parser` 1.4.7 y `csrf-csrf` 4.1.0
  (versión exacta); `npm audit` sin hallazgos nuevos.
- Persistencia: migraciones `auth_sessions`, `refresh_tokens` y
  `password_reset_tokens` con UUID, FK `RESTRICT`, restricciones de estado y
  vigencia, un solo refresh vigente por sesión y un solo token de recuperación
  utilizable por usuario. Aplicadas, revertidas y reaplicadas en `seguria_test`.
  `seguria_dev` y `seguria_manual` no se modificaron.
- Servicios: access token JWT, tokens opacos con hash SHA-256, política de sesión
  (7 días absolutos, 30 minutos de inactividad, actividad registrada como máximo
  una vez por minuto) y middleware `requireAuth`. No hay rutas privadas habilitadas.
- Contraseñas comunes aplicadas al registro y al futuro restablecimiento.
- Configuración: `JWT_ACCESS_SECRET`, `CSRF_SECRET`, `JWT_ISSUER`,
  `JWT_AUDIENCE`, `COOKIE_SECURE`. CI genera secretos efímeros por ejecución.

**Observación para el bloque C:** el formulario de registro interpreta los
errores 400 como `detalles: [{ campo, mensaje }]`, pero el backend responde
`detalles: { fields: [{ path, message }] }`. Hoy cualquier rechazo de validación,
incluida una contraseña común, se muestra con el mensaje genérico. Corregir el
contrato en el frontend al construir las pantallas de autenticación.

**Siguiente:** bloque B (login, refresh, logout, `/me`, recuperación y CSRF).

## Tarea 1.5 — Bloque B: backend funcional de autenticación (2026-12-04)

**Estado: COMPLETADO (backend).** Evidencia previa confirmada por la responsable: CI #34
(commit `45a00e3`, bloque A) exitoso en 43 s.

- Endpoints: `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`,
  `GET /api/auth/csrf`, `GET /api/auth/me`, `POST /api/auth/forgot-password` y
  `POST /api/auth/reset-password`, documentados en OpenAPI.
- Código: `auth.routes.js`, `auth.controller.js`, `auth.service.js`, `auth.schema.js`,
  `auth-cookies.js`, `password-reset.service.js` y el middleware
  `require-trusted-origin.js`. El rechazo de CORS pasa de 500 a 403 `ORIGIN_NOT_ALLOWED`.
- Notificaciones: correo de recuperación y captura manual con almacén y ruta separados
  (`/__manual/capture/password-reset`), sin debilitar las barreras existentes.
- Sin dependencias ni migraciones nuevas. Integración solo en `seguria_test`.

### Contratos para el bloque C

1. **Access token solo en memoria** (nunca `localStorage`/`sessionStorage`). Enviar
   `Authorization: Bearer` a rutas protegidas. `expiresIn` = 900 s.
2. **Renovación única:** una sola llamada a `POST /api/auth/refresh` en vuelo por pestaña y
   coordinación entre pestañas con `navigator.locks`. Enviar `x-csrf-token` y
   `credentials: 'same-origin'`. **No reintentar automáticamente** una renovación con
   resultado incierto (error de red, timeout): volver a presentar el mismo token rotado
   revoca la sesión. Ante la duda, tratar la sesión como cerrada.
3. **CSRF tras recargar:** `GET /api/auth/csrf` devuelve el token de la sesión (el mismo
   para todas las pestañas) sin renovarla; luego `refresh` para obtener access token.
4. **Errores:** 401 → sesión no válida (ir a login); 403 `CSRF_INVALID` → pedir
   `/csrf` una vez; 429 → esperar; 503 → servicio no disponible, no cerrar sesión.
5. **Logout:** `POST /api/auth/logout` con `x-csrf-token`; descartar el access token en
   memoria aunque la respuesta falle.
6. **Recuperación:** la página `/restablecer-contrasena` debe leer el token del
   fragmento y eliminarlo de la URL de inmediato (`history.replaceState`). Tras el éxito
   no hay sesión: redirigir al login.
7. **Errores de validación:** el backend responde `detalles: { fields: [{ path, message }] }`
   (registro, login y restablecimiento); el frontend debe adoptar ese formato.
8. **Inactividad:** el frontend no debe sondear `/me` ni rutas protegidas en segundo
   plano; la renovación no extiende los 30 minutos de inactividad.

## Tarea 1.5 — Bloque C: frontend funcional de autenticación (2026-12-03)

**Estado: IMPLEMENTACIÓN FRONTEND COMPLETADA; aprobación visual de las cuatro pantallas (inicio de sesión, recuperar contraseña, restablecer contraseña y Mi cuenta provisional) en escritorio; validaciones automatizadas satisfactorias. Validación funcional integral pendiente (bloque D).**

Evidencia: CI #35 (commit `8d2f815`, bloque B) exitoso en 45 s; 377 pruebas unitarias y 47 de integración backend; 127 pruebas frontend en 17 suites (551 acumuladas); cobertura backend 93,29 % y frontend 92,58 %; TypeScript, lint, formato y build satisfactorios. No se declara validación funcional integral, accesibilidad completa ni coordinación real entre pestañas.

- Rutas: `/iniciar-sesion`, `/recuperar-contrasena`, `/restablecer-contrasena` y
  `/mi-cuenta` (protegida). Se mantienen `/`, `/registro` y `/verificar-correo`.
- Mockups ST-085 (inicio de sesión) y ST-086 (recuperación) se revisaron visualmente: se
  conservó su estructura de campos y enlaces, pero se usó el patrón visual aprobado de
  registro/verificación (un solo logotipo, tarjeta compacta, tratamiento de usted); no se
  incorporaron el selector de portales ni textos regulatorios no validados. ST-011 (sesión
  expirada) muestra datos de trámites, dispositivo y "mantener sesión", que no existen: la
  sesión expirada es un aviso dentro del inicio de sesión.
- Código: `src/auth/` (coordinador de sesión sin React, `AuthProvider`, `useAuth`,
  `RequireAuth`, `safeRedirect`), `src/services/apiErrors.ts` y páginas en `src/pages/auth/`.
- Contrato de errores corregido: `detalles.fields[{ path, message }]`, con mensajes propios
  en español; también aplicado al registro.
- Access token y CSRF solo en memoria; refresh solo en cookie HttpOnly; sin temporizadores
  de renovación; `/me` solo bajo demanda; BroadcastChannel solo con eventos sin datos.
- Limitaciones: ver R51, R56 y R57. Sin Web Locks no hay restauración tras recargar.

## Tarea 1.5 — Bloque D: validación funcional en entorno manual (2026-12-04)

**Estado de la tarea 1.5: COMPLETADA CON OBSERVACIONES.** Entorno `seguria_manual` (HTTP local, correo deshabilitado, captura manual autorizada de enlaces, cuenta sintética `valeria.solis@example.test`). Se aplicaron únicamente las tres migraciones de autenticación; los registros previos se conservaron.

**Pruebas manuales reales confirmadas por la responsable (escritorio):** inicio de sesión; `/mi-cuenta` con identidad y estado; restauración tras F5; acceso desde dos pestañas del mismo navegador; cierre de sesión con propagación a ambas pestañas y protección de rutas privadas; solicitud de recuperación y pantalla de confirmación; captura autorizada del enlace; retirada del token de la barra de direcciones; restablecimiento; rechazo de la contraseña anterior con mensaje genérico; inicio de sesión con la contraseña nueva; diseño responsive del login. Cuatro pantallas aprobadas visualmente.

**Comprobaciones técnicas nuevas (esta intervención):**

- Base de datos (sin hashes): el token de recuperación quedó consumido una sola vez y una sesión consta revocada con motivo `password_reset`. Consistente con el restablecimiento real; no prueba por sí solo que todo access token anterior sea rechazado (eso lo cubren las pruebas de integración).
- Navegador automatizado, páginas públicas (login, recuperación, restablecimiento sin token): orden de tabulación lógico, foco visible en todos los elementos enfocables y sin desbordamiento horizontal a 360, 768 y 1280 px.

**Cubierto solo por pruebas automatizadas (no repetido en navegador real):** revocación de todas las sesiones al restablecer, consumo único con dos consumos simultáneos, rotación y reutilización de refresh tokens, dos renovaciones simultáneas sin dos tokens vigentes (integración backend), y exclusión entre pestañas con Web Locks simulados (frontend).

**Limitaciones:** no se probó la coordinación de renovaciones simultáneas con pestañas reales (requería iniciar sesión con la contraseña de la cuenta, que no debe facilitarse a la automatización); la propagación del cierre de sesión entre pestañas no demuestra esa coordinación. Navegación por teclado y foco comprobados solo en pantallas públicas; Mi cuenta con sesión, solo manualmente por la responsable en escritorio. Responsive de las demás pantallas y tamaños móviles reales sin validación humana. No se valida accesibilidad completa, Resend real ni producción. CI de `ffc8809` pendiente de confirmación por la responsable.

**Cierre del entorno:** captura desactivada y clave vaciada, `EMAIL_PROVIDER=disabled`, puertos 3001, 5173 y 5174 libres, secretos JWT/CSRF sin cambios.

## Tarea 1.3.1 — Accesibilidad digital universal (2026-12-04)

Widget propio de accesibilidad en la landing (React + TypeScript + CSS + APIs nativas; sin dependencias,
CDN, analítica ni servicios externos; sin cambios en backend, autenticación ni sesiones).

- **Funciones:** tamaño de texto 100-200 %, tema claro/oscuro/sistema, alto contraste, adaptación de color
  (protanopia, deuteranopia, tritanopia, escala de grises), lectura en voz alta, resaltar enlaces, espaciado
  WCAG 1.4.12, detener animaciones (pausa también los carruseles) y restablecer.
- **Arquitectura:** `frontend/src/accessibility/` (tipos y valores válidos, `storage.ts`, proveedor y hook,
  `applyPreferences.ts`, `speech.ts`, botón, panel y widget) y `styles/accessibility.css`. El proveedor aplica
  atributos `data-a11y-*` y `font-size` en `<html>` y los limpia al desmontar. Hoy se monta en
  `PublicLayout` (landing, seguros, soluciones empresariales); es reutilizable en otras áreas sin acoplarse a ellas.
- **Sin preferencias activas no se emite ningún atributo:** la apariencia aprobada no cambia. Para que el tema
  oscuro y el contraste funcionen se añadieron tokens semánticos nuevos en `tokens.css` (valores claros
  idénticos a los hex/primitivos que sustituyen) y `public.css` los usa en lugar de ~25 valores sueltos.
- **Persistencia:** `localStorage` `seguria:a11y-preferences:v1`, solo preferencias de interfaz, validadas
  con lista blanca; tolera almacenamiento bloqueado o corrupto. No se envía nada al backend. Con los valores
  por defecto no se guarda nada.
- **Alto contraste y tema:** independientes y combinables (claro+AC: negro sobre blanco; oscuro+AC: blanco
  sobre negro). El alto contraste prevalece sobre la adaptación de color.
- **Texto ampliado:** las consultas `@media` en rem no siguen el `font-size` de `<html>`; el proveedor calcula
  `data-a11y-fit` y `accessibility-scale.css` replica los puntos de corte de `public.css` (generado a partir
  de él: si cambian esos `@media`, debe actualizarse).
- **Teclado:** panel modal con foco al abrir, trampa de foco solo abierto, Escape, retorno del foco al botón y
  resto de la página `inert`; enlace "Saltar al contenido" con destino `#contenido` (`tabIndex=-1`) también en
  la página de soluciones empresariales.

### Limitaciones

- **Lectura en voz alta (SpeechSynthesis):** voces e idiomas dependen del dispositivo; se usan solo voces
  locales en español (es-CR, es-419/es-MX, es-*), nunca remotas, y sin voz local los controles se deshabilitan;
  Chrome corta textos largos (se trocea en frases); lee `<main>` y el pie, no la cabecera de navegación; la
  velocidad nueva se aplica al siguiente fragmento. Es una ayuda de lectura; **no sustituye** a NVDA,
  VoiceOver ni TalkBack.
- **Adaptación de color:** cambia la paleta de estados y acentos y añade etiquetas, iconos y trazos de borde;
  **no corrige la visión ni simula una condición**. Los tonos son una aproximación razonada, no validada con
  personas usuarias. La escala de grises es un filtro `grayscale(1)` sobre cabecera, contenido y pie (no sobre
  el widget).
- **Alcance de la verificación:** objetivo WCAG 2.2 AA, **sin afirmar certificación**. Comprobado solo en la
  landing (navegador automatizado a 320-1440 px, pruebas Jest y razones de contraste calculadas sobre los
  tokens). No se probó con lectores de pantalla ni con dispositivos reales. Las páginas de autenticación y
  áreas privadas no incluyen aún el widget y su CSS no está adaptado al tema oscuro.
- **Hallazgos preexistentes (no alterados):** la rejilla "Beneficios" desborda unos 15 px hacia ~1024 px de
  ancho sin ampliar texto; en la apariencia clara aprobada el borde (#7d8c9c, 3,44:1) y el par info
  (#0077aa sobre #caf0f8, 4,11:1) quedan por debajo de 4,5:1/3:1 según el uso.
- Se añade relleno inferior al pie en pantallas ≤ 48rem para que el botón flotante no tape el texto.

## Tarea 2.0.2 — Integración de Supabase demo (2026-12-04)

Proyecto Supabase de demostración (ADR 0020): PostgreSQL 17, session pooler, TLS `verify-full`, roles
`seguria_demo_app` y `seguria_demo_migrator` de mínimo privilegio, Data API/Auth/Storage no usados, solo datos
sintéticos y sin seeders.

## Cierre definitivo de la tarea 1.3.1 — Accesibilidad universal (2026-12-06)

**Estado: COMPLETADA.** La responsable aprobó visualmente la implementación y las adaptaciones cromáticas finales.

- Widget flotante adaptable, limitado actualmente a las páginas públicas; panel modal operable por teclado, foco gestionado y restablecimiento.
- Texto ampliable hasta 200 %, temas claro y oscuro (sin opción Sistema), alto contraste, adaptaciones de paleta, lectura en voz alta con voces locales y persistencia segura en `localStorage`.
- Se corrigieron el desbordamiento de Beneficios y el contraste informativo; el acento decorativo de 2,48:1 solo se conserva como elemento no informativo.
- Validación consolidada: ESLint, Prettier, TypeScript, build y `git diff --check` satisfactorios; 22 suites y 201 pruebas aprobadas. Cobertura: 92,71 % statements, 87,21 % branches, 91,54 % functions y 94,68 % lines.
- Las pruebas automatizadas, las comprobaciones de navegador y la aprobación visual son evidencias diferenciadas.

Limitaciones: no se validó con NVDA, VoiceOver ni dispositivos reales; no existe validación con personas usuarias con daltonismo; las paletas no corrigen ni simulan clínicamente el daltonismo; el widget no está incluido aún en autenticación ni áreas privadas; no se afirma conformidad integral con WCAG AA.

- **Hecho y validado en remoto:** setup administrativo (22/22 controles), ambos roles autenticados, nueve
  migraciones aplicadas (9 tablas en `seguria`, `SequelizeMeta` en `seguria_meta`), arranque del backend demo con
  `/api/health` y `/api/ready` en 200. Evidencia en `docs/auditoria/base-de-datos/` (B2/B3, migraciones, cierre).
- **Mecanismo de migraciones:** `demo-migration-preload.js` (precarga solo del proceso hijo demo) evita el
  `CREATE SCHEMA` de sequelize-cli sin conceder `CREATE` sobre la base; versiones de Sequelize y sequelize-cli
  fijadas exactas y contrato probado con el CLI real.
- **Credenciales reproducibles:** `backend/scripts/demo-supabase/` (SCRAM con vector RFC 7677, creación de
  `.env.demo*`, asignación y verificación con reintento acotado); procedimiento en `docs/despliegue/supabase-demo.md`.
- **Pendiente (fase de despliegue):** rewrites Vercel → Render y `TRUST_PROXY` (hoy `false`), `migrate:undo` remoto
  no ejecutado, `USAGE` residual sobre `public` aceptado, seeders no ejecutados.

## Actualización M12 y correo (2026-12-07, ADR 0025)

- M12: implementado para asegurados (bandeja, preferencias, resumen en M01, tres disparos firmados y correo en texto). Pendiente: activación del correo.
- M16: preparado (tres workflows inactivos y disparador local del contrato). Pendiente: instalar y validar n8n.
- Resend: sin activar.

## Actualización M16 (2026-12-07, ADR 0026)

- M16: n8n 3.4.5 local instalado y los tres workflows ejecutados con datos sintéticos; siguen sin publicar (el disparo por horario no se ha probado).
- RF-27/HU-27 y HU-28: implementados. El webhook de Resend queda preparado e inactivo.
- Pendiente: publicar los workflows tras la revisión de la responsable, activar el correo (R43/R89) y desplegar.

## Cierre de validación M16 (2026-12-07)

- Validados el panel de ejecuciones, la interfaz de n8n y el disparo por horario de WF-01; los tres workflows siguen sin publicar. Evidencia: `docs/auditoria/calidad/2026-12-07-m16-cierre.md`.
- Pendiente: publicación definitiva, validación real de Resend (preparada) y despliegue.

## Cierre técnico de la fase 3 (2026-12-07)

- Resend validado con un único aviso, aceptado por el proveedor; después quedó deshabilitado y sin clave local.
- n8n: los tres workflows siguen sin publicar.
- Sustituye el «pendiente: validación real de Resend» del cierre de validación M16.
- Pendiente: validación jurídica de DeepSeek y Resend, entrega por webhook, R43/R89, publicación definitiva y despliegue. Evidencia: `docs/auditoria/calidad/2026-12-07-fase-3-cierre.md`.

## Cierre de C01, C02 y C06 (2026-12-07, ADR 0027)

- RF-17/HU-17 y RF-25/HU-25 implementados y probados en `seguria_test`; sin validación manual.
- Corregido un 500 al adjuntar documentos a un trámite (M07, `findOrCreate`).
- Pendiente: aplicar las migraciones 20261210000001–2 en desarrollo, manual y demo; validación manual; validación jurídica (R102). Evidencia: `docs/auditoria/evaluaciones/2026-12-07-seguimiento-brechas.md`.

## Cierre de C03 y C04 (2026-12-08, ADR 0028)

- Migraciones 20261210000001–2 aplicadas en desarrollo y manual con respaldo previo; C01 y C02 validados manualmente con datos sintéticos.
- C03: `roles` y `user_roles` (20261211000001–2). C04: `22-modelo-de-datos.md`, generado y comprobado por prueba.
- Pendiente: C05, C07, C08, Supabase demo sin las migraciones 20261210 y 20261211, y validación jurídica.

## Cierre acelerado del segundo avance (2026-12-08)

- Hecho: R107 (migración `20261212000001`), R108, scripts de R109, simulacro de restauración (RNF-14
  parcial), README y guion de demostración (C08), flujo `main`/`develop`/`feature`/`fix` (C05).
- C07: anteproyecto versionado como copia académica abreviada, autorizada el 2026-12-08.
- Pendiente: fusionar los PR y sincronizar `Ana`;
  aplicar `20261212000001` en desarrollo y manual con respaldo previo; ensayar la demostración;
  Supabase demo; despliegue.
