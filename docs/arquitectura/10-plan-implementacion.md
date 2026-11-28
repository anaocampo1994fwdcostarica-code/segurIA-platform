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

| Estado | Significado |
|---|---|
| **Implementada** | Funciona de punta a punta con datos sintéticos, con autorización, pruebas en verde y documentación OpenAPI |
| **Parcial** | Parte del flujo funciona; se indica exactamente qué falta |
| **Pendiente** | No iniciada |
| **Mejora opcional** | No forma parte del alcance obligatorio |

Una pantalla estática, datos simulados sin funcionalidad o una ruta vacía **no** cuentan como módulo implementado.

**Nunca** se sacrifican seguridad, privacidad ni requisitos obligatorios para cumplir una fecha.

## 3. Fase 0 · Cimientos

| Tarea | Contenido | Estado |
|---|---|---|
| 0.1 | Estructura de carpetas (47) | Implementada |
| 0.2 | Documentación base: 08–10, ADR 0001–0013, gobernanza, `AGENTS.md`, `CLAUDE.md` | Implementada |
| 0.3 | Validación documental, `.gitignore`, política de Git, primer commit | Implementada. Documentos oficiales (FWD 01–07, anteproyecto, plan de producción, marca, mockups) **pendientes** de incorporar como referencia local |
| 0.4 | Backend mínimo: `package.json`, `app.js` / `index.js`, `config/env.js`, `AppError`, middlewares base, `/api/health` | Implementada (verificación manual; sin pruebas automatizadas aún) |
| 0.5 | PostgreSQL: base `seguria_dev`, usuarios separados (ADR 0014), migración `organizations` reversible, seeder sintético, `/api/ready` | Implementada en desarrollo local (verificación manual; sin pruebas automatizadas aún) |
| 0.6 | Frontend mínimo: Vite + React + TypeScript 6.0.3 (ADR 0015), `config.ts`, `api.ts`, proxy de desarrollo, rutas por rol **bloqueadas**, página técnica de diagnóstico | Implementada (verificación manual y en navegador; sin pruebas automatizadas aún). `AuthContext` pendiente hasta la autenticación. La página de diagnóstico **no** es M01 |
| 0.7 | Calidad: Jest, Testing Library, Supertest, ESLint, Prettier, `tsc --noEmit`, cobertura y auditoría de dependencias | Implementada en código y pruebas; auditoría npm pendiente de conectividad al registry. **Requisito:** base independiente `seguria_test`; las pruebas nunca usan `seguria_dev` |
| 0.8 | Swagger por módulo y GitHub Actions (lint, test, audit, tsc) | Parcial: CI implementada y ejecutada remotamente; Swagger y auditoría npm pendientes |

Criterios de aceptación de la fase 0:

- `/api/health` responde 200 con la base de datos disponible y 503 sin ella.
- `db:migrate` y `db:migrate:undo` funcionan.
- `npm test`, `npm run lint` y `tsc --noEmit` en verde, local y en CI.
- `.env` ignorado; `.env.example` sin valores.

## 4. Bloques funcionales (cronograma provisional)

| Bloque | Fechas tentativas | Contenido | Demostración esperada |
|---|---|---|---|
| 1 | 27–29 nov | Fase 0 + identity-access + organizations + pruebas de aislamiento | Login con 3 roles; un gestor no ve datos de otra organización ni datos privados |
| 2 | 30 nov–3 dic | document-management + insurance-policies + PolicyReader + WF1 + notificaciones por correo + Dashboard inicial | Subir póliza sintética → extraer → revisar y confirmar → correo |
| 3 | 4–6 dic | knowledge + CoverageAI / ExclusionAI / SeguroChat · claims-tracking + ClaimAssistant + DocumentCheck + WF2 | Preguntas con citas verificables; seguimiento de un reembolso |
| 4 | 7–9 dic | insurance-finance + CostAdvisor / FinancialInsights + WF3 · assistance · Business · administración · endurecimiento · despliegue | 16 módulos funcionales y desplegados con HTTPS |

Este cronograma es exigente. Si el tiempo no alcanza, se informa con honestidad el estado de cada módulo (implementado, parcial o pendiente) en lugar de presentar pantallas sin funcionalidad.

## 5. Obligatorio frente a opcional

| Obligatorio | Mejora opcional |
|---|---|
| 16 módulos, 3 roles, 5 tipos de seguro, 8 agentes, 3 workflows, DeepSeek, Resend | Supabase Storage en producción (alternativa en evaluación) |
| Entorno de staging (doc FWD 07) | — |
| Aislamiento institucional y privacidad documental; Ley 8968 | Streaming de respuestas en SeguroChat |
| Checklists de los docs FWD 01–07 (capas, Zod, AppError, JWT y refresh, helmet, CORS, rate limit, migraciones, Jest, ESLint, CI, health check, HTTPS) | Docker Compose, Husky |
| Governance Pack y ADR 0001–0003 | Funciones avanzadas del visor PDF |
| Solo datos sintéticos | — |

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

| Paquete | Propósito |
|---|---|
| express (v5) | API REST |
| sequelize, pg, pg-hstore | ORM con PostgreSQL |
| sequelize-cli (dev) | Migraciones y seeders |
| zod | Validación de entradas, entorno y salidas de IA |
| jsonwebtoken | JWT |
| bcrypt | Hash de contraseñas (factor 12) |
| helmet, cors, express-rate-limit | Seguridad perimetral |
| cookie-parser | Leer la cookie del refresh token |
| Librería CSRF (por seleccionar) | Protección CSRF probada |
| multer | Carga de PDF con límites |
| pdfjs-dist | Extracción de texto (compatibilidad CommonJS por verificar) |
| swagger-ui-express | Documentación de la API |
| dotenv, morgan (dev), nodemon (dev) | Entorno, logs, recarga |
| jest, supertest, eslint, prettier (dev) | Calidad y pruebas |

### Frontend (aprobadas conceptualmente)

| Paquete | Propósito |
|---|---|
| react, react-dom, react-router-dom | Interfaz y rutas |
| typescript, vite, @vitejs/plugin-react | Tipado y build |
| recharts | Gráficos (Dashboard, Finance, Business) |
| pdfjs-dist | Visualización de PDF |
| jest, jest-environment-jsdom, @testing-library/react, @testing-library/jest-dom, @testing-library/user-event, babel-jest, @babel/preset-env, @babel/preset-react, @babel/preset-typescript, identity-obj-proxy (dev) | Pruebas |

## 7. Definition of Done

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

| Módulo | Estado |
|---|---|
| M01–M16 | Pendiente |
# Condiciones de privacidad para la implementación

Antes de habilitar registro, autenticación, módulos privados o capacidades de
IA con datos de usuarios deben definirse y validarse los avisos, consentimientos,
revocación, solicitudes de derechos, conservación, eliminación, trazabilidad y
contratos de proveedores. La aceptación de términos no sustituye el
consentimiento específico cuando corresponda.

La implementación actual y las demostraciones continúan limitadas a datos
sintéticos. La tarea 0.8 añade únicamente CI; no se autoriza tratamiento real
ni se inicia la fase 1.

