# Evaluación académica FWD definitiva · 2026-12-07

**Skill aplicada:** `verificar-avance-proyecto-fwd` (oficial del profesor; `original-profesor.txt`
SHA-256 `00cadb0a…4c6c`, verificado). Se usó además la adaptación `verificar-avance-fwd-seguria`
solo como guía de ubicaciones; no cambia criterios ni pesos.
**Rama evaluada:** `Ana` (la más avanzada: `main` está 60 commits atrás) · **HEAD:** `a18912d` ·
**Divergencia con `origin/Ana`:** 0/0 · **Cambios locales sin commit:** `.agents/`, `.claude/` y
cinco imágenes en `frontend/src/assets/imagenes/` (excluidos y preservados, no evaluados).
**Pruebas:** ejecutadas con autorización expresa (ver §7). **Modo:** solo lectura.

## Resumen

SegurIA es una plataforma web de autoservicio de seguros para Costa Rica (React + TypeScript,
Express, PostgreSQL), con tres roles, ocho agentes de IA y tres workflows de n8n. Se evaluó la rama
`Ana` en `a18912d`. **Avance del código: 67,9 / 90 puntos = 75,4 %. Avance total: 76,4 / 100.**
No hay hallazgos críticos de seguridad.

> El porcentaje es una estimación del avance técnico, **no la calificación académica**.

### Interpretación aprobada del cálculo (SegurIA, 2026-12-07)

El original pide dos cifras (código, Pasos 1–4; total, con el Paso 5) pero no dice cómo reescalar
la primera. Interpretación aprobada por la responsable, que no modifica las instrucciones del profesor:
puntos de código = suma ponderada de las áreas de los Pasos 1–4 **sobre 90**; avance del código =
puntos / 90 × 100; avance total = puntos de código + puntos del Paso 5 **sobre 100**.

## 🔒 Seguridad

**No hay hallazgos críticos ni altos.** Verificado:

| Control | Evidencia | Estado |
|---|---|---|
| `.env` ignorado y nunca versionado | `.gitignore:10-15`; `git log --all --name-only` sin `.env` | ✅ |
| Plantillas `*.example` | `backend/.env*.example` (8 plantillas) | ✅ |
| Secreto JWT sin respaldo inseguro | `backend/src/config/env.js:140-141` (`signingSecret` obligatorio, sin `default`); arranque abortado si falta (`env.js:160-181`) | ✅ |
| Secreto de automatización independiente | `env.js:194-195` | ✅ |
| bcrypt (12) y sesiones persistentes | `identity-access/password.service.js`, `auth_sessions`, `refresh_tokens` | ✅ |
| Logout invalida la sesión en la base | `auth.service.js:155-156` (`revokeSession`), refresco rechaza sesión revocada (`:126-135`) | ✅ |
| Rol leído de la base en cada petición | `middlewares/require-auth.js:5` | ✅ |
| Token en el frontend | En memoria (`frontend/src/auth/sessionCoordinator.ts:5`); refresh en cookie `httpOnly` | ✅ |
| Registro sin elección de rol | `registration.schema.js:12,28` (`.strict()`); `users.role` con valor por defecto `insured` | ✅ |
| Rutas que modifican datos autenticadas | Todas las POST/PUT/PATCH/DELETE montadas tras `requireAuth` + `requireRole`, salvo login, refresh, logout, recuperación, webhooks firmados y captura manual local | ✅ |
| IDOR / multiempresa | `AccessContext` (`shared/access/access-context`); recurso ajeno → 404; aislamiento probado (tarea 1.8, pruebas de integración) | ✅ |
| Validación Zod y SQL parametrizado | `*.schema.js` por módulo; Sequelize y `sequelize.query` con constantes | ✅ |
| Webhooks fallan cerrados | `notifications/internal.routes.js:17` y `resend-webhook.routes.js:42` (`next('router')` → 404 sin secreto); HMAC con `timingSafeEqual` | ✅ |
| helmet, CORS con lista blanca, límites | `middlewares/security.js`; login por IP y por cuenta (`auth.routes.js:40-56`) | ✅ |
| Credenciales IA/correo solo en backend | `deepseek.service.js`, `notifications.service` | ✅ |

**Medios / bajos:**

- **Media:** los limitadores de intentos se guardan en memoria (`auth.routes.js`, `resetAuthRateLimits`); se pierden al reiniciar y no se comparten entre instancias.
- **Baja:** CORS solo permite `GET, HEAD, POST, OPTIONS` (`security.js:15`), pero el frontend usa `PATCH` y `PUT`. Funciona en mismo origen (proxy/rewrites); en un despliegue con orígenes cruzados fallaría.

### Gobernanza (Ley 8968) — se reporta por separado

| Requisito FWD 3.8 | Evidencia | Estado |
|---|---|---|
| Política de privacidad y términos visibles | `docs/legal/*.md`; `/api/legal-documents`; páginas públicas | ✅ |
| Uso aceptable de agentes y límites de IA | `docs/legal/politica-de-uso-aceptable.md`, `aviso-inteligencia-artificial.md` | ✅ |
| Aceptación explícita guardada | `user_consents`, `legal_document_versions` | ✅ |
| Baja visible en el perfil | `PrivacyCenterPage.tsx:27,54` (solicitud de tipo `deletion`) | ✅ |
| Confirmación de identidad (contraseña) | `privacy.service.js:218` crea la solicitud sin reautenticación | ❌ |
| Eliminación o anonimización | `transitionRequest` (`privacy.service.js:266-275`) solo cambia el estado; no hay anonimización ni borrado | ❌ |
| Notificación real al terminar | Ningún envío asociado a la transición | ❌ |
| Registro de la solicitud en la base | `privacy_requests` (migración `20261207000001`) | ✅ |

**Gobernanza: parcial.** La baja es solo un registro de solicitud atendido manualmente por el
administrador; no cumple el flujo completo exigido.

## ⚙️ Funcionalidad real

- **Funciona de punta a punta (local):** registro con consentimiento y verificación de correo, sesión,
  recuperación, pólizas con PDF y versiones, documentos, Intelligence, Copilot, ocho agentes,
  asistencia, directorios, trámites, finanzas, Knowledge, notificaciones, Business del gestor,
  administración (organizaciones, asignación de acceso, solicitudes de privacidad, estado,
  ejecuciones de n8n). Paneles propios para los tres roles (`pages/private/*`).
- **Integración frontend/backend:** 73 rutas literales del frontend cruzadas con las 88 de
  `backend/openapi/seguria.openapi.json`; las únicas sin coincidencia automática eran artefactos de
  plantillas, revisados a mano. No se comparó el método HTTP ni se listaron las rutas de backend sin uso.
- **Datos falsos:** no hay mocks por defecto. El proveedor de IA `simulated` existe para pruebas y
  marca cada respuesta como simulada (`llm-simulator.js:2`).
- **Pantallas vacías:** ninguna. La administración muestra con honestidad
  «No existe un registro de auditoría técnica consultable» (`platform.service.js:46`).
- **Migraciones:** 23 migraciones crean 38 tablas; las pruebas de integración corren sobre ellas. Seed documentado.
- **Recuperación de contraseña:** envío real por Resend solo si `EMAIL_PROVIDER=resend`; por defecto
  `disabled` (`env.js:63`). Validada con Resend y datos sintéticos (`docs/auditoria/calidad/2026-12-07-m16-cierre.md`).
- **Limitación relevante:** la IA queda **bloqueada en `demo` y `production`** hasta la validación
  jurídica del proveedor (`env.js:188-193`). En el despliegue previsto, los agentes no serán
  demostrables sin una decisión expresa.

## Tabla de cumplimiento

| Área | Peso | Estado | % área | Puntos | Fundamento |
|---|---|---|---|---|---|
| Seguridad (incluye gobernanza) | 25 | ⚠️ | 85 % | 21,25 | Sin críticos; baja incompleta, limitadores en memoria |
| Funcionalidad real | 20 | ⚠️ | 80 % | 16,00 | E2E local; baja y auditoría incompletas; IA bloqueada en demo |
| Stack y arquitectura | 6 | ✅ | 85 % | 5,10 | Stack aprobado; módulos por dominio; controladores solo en identidad (lógica en handlers de rutas + services) |
| Base de datos | 6 | ⚠️ | 55 % | 3,30 | Sin tabla `roles` ni `user_roles` (rol como columna con CHECK, `create-users.js:13-24`); sin `audit_logs`; DER de `08-arquitectura.md:261` desactualizado; diccionario de datos solo parcial (`21-contratos-agentes-y-datos-ia.md` §3) |
| Agentes de IA | 10 | ⚠️ | 75 % | 7,50 | 8 en services, rol validado, registro en `ai_interactions`; 5 IA real y 3 cosméticos; proveedor por defecto `disabled` |
| APIs externas | 4 | ⚠️ | 60 % | 2,40 | DeepSeek y Resend en backend con timeout; desactivadas por defecto: no demostrables sin configuración |
| n8n | 5 | ✅ | 85 % | 4,25 | 3 JSON exportados, HMAC de servicio, fallo cerrado, ejecutados en local; inactivos (`active=false`) |
| Pruebas | 4 | ✅ | 90 % | 3,60 | 1 053/1 054 backend y 330/330 frontend; cobertura > 90 %; 1 fallo por tiempo |
| GitHub | 10 | ❌ | 45 % | 4,50 | Solo `main` y `Ana`; 2 PR; `main` 60 commits atrás; 41 de 117 commits el 2026-12-07 |
| **Código (Pasos 1–4)** | **90** | | | **67,90** | **75,4 %** |
| Anteproyecto y documentación | 10 | ✅ | 85 % | 8,50 | PDF, RF/RNF/HU codificados, mockups, libro de marca, cronograma, contratos de agentes; anteproyecto fuera de Git |
| **Total** | **100** | | | **76,40** | **76,4 %** |

### Agentes: clasificación por uso real de IA (leída en el código)

| Agente | Clasificación | Evidencia |
|---|---|---|
| PolicyReader | IA real | `policy-reader.service.js:77` |
| CoverageAI | IA real | `answer.service.js:85` |
| ExclusionAI | IA real | `answer.service.js:85` |
| SeguroChat | IA real | `chat.service.js`, `answer.service.js` |
| ClaimAssistant | IA real | `answer.service.js:119,143` |
| CostAdvisor | IA cosmética | Cálculo determinista (`cost-calculation.service.js`); el modelo solo explica (`advisor.service.js:44-56`) |
| DocumentCheck | IA cosmética | Faltantes calculados por reglas (`advisor.service.js:104-113`); el modelo añade notas |
| FinancialInsights | IA cosmética | Indicadores calculados; el modelo redacta el resumen (`advisor.service.js:185-195`) |

Los tres cosméticos responden al diseño del anteproyecto (RNF-12: cálculos monetarios deterministas).
Protección de datos: identificadores eliminados antes del envío (`advisor.service.js:185`),
`text-safety.js`, consentimiento de IA (`ai-consent.service.js`).

## Lo que falta, por prioridad

1. **Seguridad / gobernanza:** completar la baja (reautenticación, anonimización, aviso final real).
2. **Funcionalidad:** auditoría técnica consultable (RF-25).
3. **Base de datos:** tablas `roles` y `user_roles` (o decisión documentada); DER y diccionario de datos actualizados.
4. **GitHub:** ramas `develop`, `feature/*`, `fix/*`; integración por PR; `main` actualizada.
5. Ver el plan detallado en `2026-12-07-definitiva-05-plan-cierre-acelerado.md`.

## Qué no se pudo verificar

- Rutas del backend que ninguna pantalla usa y concordancia del método HTTP: no revisadas.
- Consultas SQL concatenadas: revisión por muestreo, no exhaustiva.
- Despliegue HTTPS (previsto para el 15–16 de diciembre): no verificado en producción.
- Ejecución real de DeepSeek y Resend: no se consumieron; se citan los registros
  `2026-12-07-ia-real-deepseek.md` y `2026-12-07-m16-cierre.md`.
- Pull requests en GitHub: `gh` no está instalado; se toman los merges `691afbb` y `6200d90` del
  historial. La CI #67 (`a18912d`, `success`) se verificó en la API pública de GitHub Actions.
- Mockups de escritorio y móvil: se comprobó su inventario, no cada pantalla.

## Aviso

Aviso: esta revisión cubre únicamente los requerimientos del documento general del profesor. Los requerimientos propios de la lógica de negocio de tu proyecto (tus RF, RNF e historias de usuario) no se evaluaron aquí y los revisa el profesor por separado. El porcentaje es una estimación de avance, no una nota.
