# Matriz de trazabilidad RF · RNF · HU · 2026-12-07 (definitiva)

Commit `a18912d`. Relación HU ↔ RF del anteproyecto (1:1); módulo principal y secundarios según
`SegurIA_preparacion_evaluacion.md` (aprobados HU-36, HU-19, HU-20; resto verificado en esta
evaluación sin objeciones). Nivel de RF = nivel de su HU. Valor según escala aprobada.

## 1. HU → RF → módulo

| HU / RF | Nombre | Principal | Secundarios | Nivel | Valor | Evidencia principal |
|---|---|---|---|---|---|---|
| HU-01 / RF-01 | Registro | M13 | — | 5 | 0,85 | `registration.*`, `user_consents`; pruebas de registro |
| HU-02 / RF-02 | Acceso | M13 | — | 5 | 0,85 | `auth.routes.js:55-59`, sesiones revocables |
| HU-03 / RF-03 | Recuperación | M13 | — | 5 | 0,85 | `password-reset.service.js`, limitador 3/ventana |
| HU-04 / RF-04 | Dashboard | M01 | M14, M15 | 5 | 0,85 | `/api/dashboard`, `/api/admin/dashboard`, Business |
| HU-05 / RF-05 | Pólizas | M02 | M09 | 5 | 0,85 | `policy.routes.js:47-68`, SHA-256 |
| HU-06 / RF-06 | Versiones | M02 | — | 5 | 0,85 | `policy_versions`, sin edición |
| HU-07 / RF-07 | Intelligence | M03 | — | 5 | 0,85 | `PolicyAnalysisPage.tsx`, citas |
| HU-08 / RF-08 | Asistencia | M06 | — | 5 | 0,85 | `/api/assistance` |
| HU-09 / RF-09 | Directorios | M11 | M06 | 5 | 0,85 | `/api/providers` con fuente y fecha |
| HU-10 / RF-10 | Trámites | M07 | — | 5 | 0,85 | `claims.routes.js:34-66` |
| HU-11 / RF-11 | Finanzas | M08 | M01, M07 | 5 | 0,85 | `insurance-finance`, decimal exacto |
| HU-12 / RF-12 | Documentos | M09 | — | 5 | 0,85 | `document.routes.js`, AccessContext |
| HU-13 / RF-13 | Knowledge | M10 | — | 5 | 0,85 | `/api/knowledge` |
| HU-14 / RF-14 | Notificaciones | M12 | — | 3 | 0,50 | Lectura sí; entrega sin webhook |
| HU-15 / RF-15 | Perfil | M13 | — | 3 | 0,50 | Solo asegurado, solo `fullName` |
| HU-16 / RF-16 | Privacidad | M13 | — | 5 | 0,85 | `/api/legal-documents`, versiones |
| HU-17 / RF-17 | Baja | M13 | — | 2 | 0,20 | Solo registro de solicitud |
| HU-18 / RF-18 | Productos | M14 | — | 5 | 0,85 | `product.routes.js:68-94` |
| HU-19 / RF-19 | Proveedores | M11 | M14 | 5 | 0,85 | `assistance.routes.js:47-84` |
| HU-20 / RF-20 | Contactos | M11 | M14 | 5 | 0,85 | `assistance.routes.js:47-84` |
| HU-21 / RF-21 | Procedimientos | M10 | M06, M14 | 5 | 0,85 | `knowledge.routes.js:43-65` |
| HU-22 / RF-22 | Estadísticas | M14 | — | 5 | 0,85 | `business.service.js`, umbral 5 |
| HU-23 / RF-23 | Usuarios | M15 | — | 6 | 0,95 | `organization.routes.js:77-89`; validación 1.6 |
| HU-24 / RF-24 | Organizaciones | M15 | — | 6 | 0,95 | `organization.routes.js:59-76`; validación 1.6 |
| HU-25 / RF-25 | Auditoría | M15 | M13 | 1 | 0,05 | Inexistente; `platform.service.js:46` |
| HU-26 / RF-26 | Integraciones | M16 | M15 | 3 | 0,50 | Solo configuración, no estado real |
| HU-27 / RF-27 | Workflows | M16 | M15 | 6 | 0,95 | `/api/admin/automation-runs`; `m16-n8n.md` |
| HU-28 / RF-28 | Correo | M12 | M16 | 6 | 0,95 | `notifications.service`; `m16-cierre.md` |
| HU-29 / RF-29 | PolicyReader | M05 | M03 | 6 | 0,95 | IA real |
| HU-30 / RF-30 | CoverageAI | M05 | M03 | 6 | 0,95 | IA real |
| HU-31 / RF-31 | ExclusionAI | M05 | M03 | 6 | 0,95 | IA real |
| HU-32 / RF-32 | CostAdvisor | M05 | M03 | 6 | 0,95 | IA cosmética por diseño |
| HU-33 / RF-33 | ClaimAssistant | M05 | M06, M07 | 6 | 0,95 | IA real |
| HU-34 / RF-34 | DocumentCheck | M05 | M07, M09 | 6 | 0,95 | IA cosmética por diseño |
| HU-35 / RF-35 | FinancialInsights | M05 | M08 | 6 | 0,95 | IA cosmética por diseño |
| HU-36 / RF-36 | SeguroChat | M04 | M05 | 6 | 0,95 | IA real |
| **Total** | | | | | **29,30 / 36 = 81,4 %** | NV = 0 |

La cláusula común «una petición no autorizada se rechaza sin revelar datos privados» se cumple en las
36 HU (`requireAuth`, `requireRole`, AccessContext → 404; pruebas de aislamiento de la tarea 1.8).

## 2. RNF (14)

| RNF | Estado | Evidencia / brecha |
|---|---|---|
| RNF-01 Seguridad | Cumple | bcrypt 12, JWT con expiración, secretos obligatorios (`env.js:140-181`) |
| RNF-02 Autorización | Cumple | Rol desde la base, propietario y organización; pruebas 1.8 |
| RNF-03 Privacidad | Parcial | Minimización y consentimiento sí; eliminación no verificable (HU-17) |
| RNF-04 Integridad | Cumple | SHA-256 y versionado inmutable |
| RNF-05 Rendimiento | Parcial | Timeout IA 60 s (`env.js:103`); sin prueba p95 con 10 usuarios |
| RNF-06 Disponibilidad | Parcial | Degradación ante fallo externo; sin respaldo diario |
| RNF-07 Usabilidad | Parcial | Responsive y accesibilidad implementados; sin auditoría AA |
| RNF-08 Mantenibilidad | Parcial | Capas y Swagger sí; ramas Git incompletas |
| RNF-09 Pruebas | Cumple | 1 054 + 330 pruebas con mocks externos |
| RNF-10 Trazabilidad | Cumple | `ai_interactions`, `automation_runs` sin secretos |
| RNF-11 Validación | Cumple | Zod en todos los módulos |
| RNF-12 Fiabilidad IA | Cumple | Validación de citas, abstención, cálculo determinista |
| RNF-13 Transporte | Parcial | CORS y límites sí; HTTPS no verificado (sin despliegue) |
| RNF-14 Recuperación | No cumple | Sin restauración de respaldo probada |

## 3. Agentes y workflows (sin sumar a HU)

8 agentes nivel 6 local (5 IA real, 3 cosméticos). 3 workflows nivel 6 local, inactivos.

## Actualización de evidencia (2026-12-08)

La matriz anterior se conserva como línea base y **no se recalcula**. Filas con evidencia nueva, para
la reevaluación:

| HU / RF | Evidencia añadida | Condición pendiente |
| ------- | ----------------- | ------------------- |
| HU-14 / RF-14 | Estado de lectura y de entrega por aviso (`GET /api/notifications`) | Entrega real sin webhook activo |
| HU-15 / RF-15 | `GET/PATCH /api/account/profile` y «Mi perfil» para los tres roles | — |
| HU-17 / RF-17 | Implementada y validada tras la línea base (ADR 0027) | Conservación sin validación jurídica |
| HU-25 / RF-25 | Bitácora consultable tras la línea base | Sin plazo de conservación |
| HU-26 / RF-26 | `/api/admin/integrations` con evidencia y errores saneados | Sin proveedores reales activos |
| RNF-05 | p95 local 104 ms, 10 usuarios | Producción |
| RNF-08 | Ramas `develop`, `feature/*`, `fix/*` y PR | Sin protección de rama |
| RNF-13 | Límites de inicio de sesión revisados | HTTPS sin desplegar |
| RNF-14 | Restauración integral local desde respaldo cifrado | Externa, periódica y desplegada |
