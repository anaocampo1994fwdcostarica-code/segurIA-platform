# SegurIA — integración final de perfiles y agentes

**Fecha:** 2026-12-10
**Rama:** `Ana`
**Entorno:** local sintético; interfaz `http://localhost:5173`, API de trabajo `http://localhost:3001` (también responde el servicio en `3000`).
**Alcance:** cierre funcional local de perfiles y flujos; no despliega ni modifica infraestructura remota.

## Estado y criterios

Se integraron las páginas que faltaban para beneficios, estimación de costos y preanálisis en el portal de asegurado, se ordenó la navegación por rol y se conservaron los módulos de gestión del asegurador y administración de plataforma. El análisis por agentes solo parte de acciones explícitas o eventos de negocio permitidos; un GET no dispara IA. La estimación y los beneficios consultan parámetros propios de la póliza y exponen incertidumbre, conflicto y estado de autorización.

El fixture oficial conserva cinco usuarios (tres principales y dos secundarios) y dos organizaciones sintéticas. El usuario de prueba se mantiene enteramente sintético. Ningún correo o contraseña real se incluye aquí.

## Cuentas principales para abrir los portales

| Perfil | Cuenta local | Rol esperado | Organización | Acceso a credencial |
|---|---|---|---|---|
| Asegurada — Valeria Solís | `asegurado.a@example.test` | `insured` | — | En Windows PowerShell: `powershell -NoProfile -File backend/scripts/manual-fixture-credentials.ps1 -Action copy -Email asegurado.a@example.test`; pega el valor copiado en el formulario local. |
| Administrador de aseguradora — Andrés Vargas | `gestor.a@example.test` | `insurer_manager` | Aseguradora Altura | Mismo comando con `gestor.a@example.test`. |
| Administrador de plataforma — Gabriel Navarro | `admin.plataforma@example.test` | `platform_admin` | Plataforma SegurIA | Mismo comando con `admin.plataforma@example.test`. |

El helper copia la credencial del almacén Windows Credential Manager al portapapeles; no la imprime. Si falta, se debe aprovisionar por el flujo autorizado local, no adivinar ni cambiar contraseñas en la base. Secundarios preservados: Daniel Rojas (`asegurado.b@example.test`) y Laura Méndez (`gestor.b@example.test`, Aseguradora Brisanova).

## Matriz funcional y de evidencia

| Perfil / módulo | Acción visible | Endpoint / resultado | Agente / origen | Estado inicial y manejo | Evidencia / estado final |
|---|---|---|---|---|---|
| Asegurado · Inicio | Abrir Mi resumen | `GET /api/dashboard` y lecturas de pólizas/reclamos | Resultados existentes de agentes; datos del titular | Estado vacío o datos existentes; carga y errores con reintento | Rutas reales cubiertas por pruebas autenticadas; inicio `/asegurado`. |
| Asegurado · Mis pólizas | Registrar PDF, elegir versión, analizar y confirmar | `/api/policies`; `/api/ai/policies/:policyId/versions/:versionId/analysis` y `/confirm` | `policy_reader`, luego eventos de `coverage_ai` y `exclusion_ai`; contenido del PDF y cláusulas confirmadas | Falla o ausencia se presenta como pendiente; cita con página y origen; análisis solo por acción | API titular asegurado; integración backend y módulos frontend cubiertos. |
| Asegurado · Beneficios | Seleccionar póliza/versión, fecha y “Consultar beneficios” | `GET /api/policies/:policyId/benefits/resolution?asOf=...` | Resolución de cláusulas contractuales; montos solo si constan | Estados `contracted_documented`, `offered_only`, `conflict`, `unknown`; no eleva oferta a cobertura contratada | Nueva pantalla y pruebas `policy-workspaces.test.tsx`; lista para interacción local. |
| Asegurado · Costos | Autorizar consentimiento y solicitar estimación | `POST /api/policies/:policyId/cost-estimate` | `cost_advisor`; deducible/copago/límites confirmados de póliza | Consentimiento explícito; parámetros ausentes permanecen desconocidos y se solicitan aclaraciones | Reutiliza `ConsentGate` y `CostEstimate`; evaluaciones de agente vigentes 17/17. |
| Asegurado · Preanálisis | Elegir versión y abrir análisis | `/asegurado/polizas/:policyId/analisis?versionId=...`; lectura `/api/ai/.../analysis` | `policy_reader`, `coverage_ai`, `exclusion_ai`; condiciones documentadas | Informativo; no dicta aprobación ni rechazo | Ruta nueva enlaza al análisis real; no ejecuta IA al abrir la página intermedia. |
| Asegurado · Reembolsos | Crear reclamo, adjuntar expediente, marcar requisito, consultar estado | `/api/claims`; `/api/claims/:id/expedient/*` y `/requirements/*` | `claim_assistant`, `document_check`; evento posterior a cambios relevantes | Sin prometer pago/plazo; faltantes deterministas | Operaciones de backend e integración cubiertas; titular y aislamiento por propietario. |
| Asegurado · Documentos | Cargar, listar y gestionar documentos propios | `/api/documents` y `/api/documents/insights` | `document_check`; documentos del usuario | Límite 15 MB; fallos del almacenamiento se informan | Servicio local configurado y pruebas de documentos; almacenamiento remoto queda para la etapa de despliegue. |
| Asegurado · Finanzas | Consultar actividad e insights | `/api/finance`; `/api/finance/insights` | `financial_insights`; gastos propios y monedas separadas | Sin conversión ni causa inventada | Agente registrado en arquitectura y módulos cubiertos por pruebas backend. |
| Asegurado · Red y asistencias | Consultar proveedores y asistencias disponibles | `/api/providers`, `/api/assistance` (según catálogo local) | Catálogo sintético; sin agente necesario | Catálogo vacío se explica, no inventa proveedores | Módulos existentes y accesibles por navegación de rol. |
| Asegurado · SeguroChat | Enviar consulta; revisar/retirar memoria y consentimiento | `/api/ai/conversations`, `/messages`, `/memory`; consentimiento `/api/ai-consent` | `seguro_chat` delega a especialista; contexto propio de póliza y conocimiento | Bloqueado por falta de consentimiento/cuota; modo real no automático | Ejecución real conserva `off`; sin llamada real a DeepSeek. |
| Aseguradora · Inicio / reportes | Ver resumen y ancla de reportes | `/api/business/dashboard` (panel de organización) | Métricas agregadas, productos y proveedores de la organización | Solo datos de su organización; no muestra documentos privados del asegurado | Aislamiento por organización probado en backend; reporte anclado en el dashboard existente. |
| Aseguradora · Productos y planes | Consultar y administrar productos permitidos | `/api/products` (rutas del módulo asegurador) | Datos propios de la compañía | Formularios validan datos y errores del API | Portal y rutas por `insurer_manager`; revisar manualmente el flujo con la cuenta principal. |
| Aseguradora · Condiciones contractuales | Consultar documentos de compañía | `/api/documents` rutas protegidas por rol/organización | Documentos contractuales cargados por la compañía | Sin acceso a documentos privados del asegurado | Guardas de rol y organización en API; verificación sintética de integraciones. |
| Aseguradora · Proveedores y catálogos | Consultar/editar catálogos organizacionales | `/api/providers`, `/api/catalogs` | Catálogos de servicios/proveedores sintéticos | No ofrece listado de tarifas ni URA inexistente | Navegación dirige a módulos existentes; opciones de tarifa/URA no se simulan. |
| Aseguradora · Conocimiento | Administrar artículos autorizados | `/api/knowledge` | Base de conocimiento; alimenta consultas de `seguro_chat` y especialistas | Cambios locales por organización; publicación según reglas del módulo | Backend segmenta por contexto de acceso; probar creación/edición con cuenta. |
| Administrador plataforma · Organizaciones | Consultar organizaciones y usuarios institucionales | `/api/admin/organizations` (metadatos) | Sin agente; datos agregados de plataforma | Sin abrir expedientes o contenido individual privado | Dashboard con sección institucional y pruebas de control de rol. |
| Administrador plataforma · Motor IA / auditoría | Consultar estados agregados y eventos de auditoría | `/api/admin/ai-engine`; `/api/admin/audit` | Supervisión de trabajos/resultados, no acceso a memoria/citas privadas | Lecturas no disparan agentes | Anclas y panel existente; permisos admin restringidos en backend. |
| Administrador plataforma · Catálogos / conocimiento | Consultar catálogos globales y artículos institucionales | `/api/catalogs`, `/api/knowledge` según alcance | Sin agente | Alcance administrativo separado de datos personales | Rutas y roles presentes; validado por suites de rutas y API. |

**Nota sobre endpoints de interfaz:** el frontend usa clientes de `services/` que encapsulan prefijos y autorización de sesión. En particular, el router de inteligencia se monta en `/api/ai`; los resultados de agentes se consumen desde los módulos de pólizas, reclamos, finanzas y documentos. Las rutas internas de organización y proveedores pueden tener prefijo configurado en `backend/src/app.js`; confirmar en Swagger local (`/api/docs/openapi.json`) si hace falta inspección operación por operación.

## Ocho agentes y su integración

El registro ejecutable (`backend/src/modules/insurance-intelligence/agents/definitions.js`) contiene ocho perfiles: `seguro_chat`, `coverage_ai`, `exclusion_ai`, `claim_assistant`, `cost_advisor`, `document_check`, `financial_insights` y `policy_reader`. Orquestación por eventos/outbox, trabajos idempotentes y lecturas de resultados por módulo. La solicitud de reembolso activa orientación documental/estado; el análisis de póliza activa cobertura y exclusiones al confirmar; documentos y gastos exponen sus resultados en el módulo propio. El chat puede delegar solo por sus herramientas permitidas. La simulación local no representa uso real de proveedor.

## Defectos P0 y límites funcionales constatados

- Se agregaron enlaces y páginas reales para beneficios, costo y preanálisis; no son placeholders de “próximamente”.
- El acceso a beneficios ahora separa ofertas, evidencia contractual, conflicto e incertidumbre; no inventa límites ausentes.
- La estimación requiere consentimiento de IA y usa sólo parámetros contractuales confirmados; los desconocidos quedan visibles.
- No se encontró módulo clínico de expediente médico ni conjunto de datos de salud. No se creó ni se colocó en navegación una historia clínica inventada. La demo médica queda como escenario de póliza/reembolso sintético.
- No se encontró catálogo de tarifas/URA modelado; no se fabricaron valores.
- Adjuntos usan adaptador local; Storage productivo permanece pendiente de infraestructura. El plan de despliegue Render/Supabase se conserva y queda aplazado.
- La recuperación de contraseña depende del flujo de correo/operador local disponible; no se afirma envío externo activo.

## Verificación reproducible

- Frontend: `npm run typecheck`, `npm run lint`, `npm run build` (los tres terminaron con código 0; Vite conserva aviso de chunk principal >500 KB).
- Backend anterior a los últimos cambios de frontend: 31 suites / 279 pruebas de integración aprobadas; evaluaciones de agentes 17/17 aprobadas. El backend no fue modificado en este tramo.
- Backend unitario: 116 suites / 1519 pruebas pasaron, pero la corrida finalizó con código 1 por cobertura global de ramas 73.91% frente al umbral 75%; no se relajó el umbral.
- Frontend: suites dirigidas de portal y flujos modificados: 4 suites / 29 pruebas aprobadas; suite del sidebar: 8/8; `typecheck` y `lint` pasan. La ejecución global de Jest se detuvo tras varios minutos sin progreso por una suite lenta; no se registra como corrida aprobada.
- Servicios locales: Vite en 5173 y API de trabajo en 3001 responden; 3000 también responde health/ready. No se reiniciaron ni detuvieron procesos.
- Estado de identidad manual consultado en modo `status`: 0 cambios, 0 diferencias con objetivo, 12 elementos revisados. No se ejecutó migración ni se alteró `seguria_manual`.
- No había herramienta de navegador visual disponible en esta sesión. La prueba visual interactiva debe hacerse en `http://localhost:5173` con las cuentas anteriores y su credencial recuperada al portapapeles.

## Guion de prueba manual

1. Abrir `http://localhost:5173` e iniciar sesión como Valeria. Entrar en **Mis beneficios**, seleccionar una póliza/versión y consultar una fecha; revisar que ofertas y beneficios contratados se separen. Probar **Estimar costos**: confirmar consentimiento, estimar un monto sintético y comprobar que campos faltantes se pidan o queden desconocidos. En **Preanálisis**, abrir el análisis de una versión y corroborar citas/páginas.
2. En **Reembolsos**, crear un trámite sintético, cargar documentos ficticios y comprobar estado/requisitos. Confirmar que SeguroChat explica, pero no aprueba ni garantiza el reembolso.
3. Cerrar sesión; entrar como Andrés. Abrir Productos y planes, Condiciones contractuales, Proveedores, Catálogos de servicios, Conocimiento y Reportes. Confirmar que el contenido corresponde a Aseguradora Altura.
4. Cerrar sesión; entrar como Gabriel. Revisar Aseguradoras y usuarios, Motor de IA, Auditoría, Catálogos y conocimiento. Confirmar que sólo se ven métricas/metadatos autorizados y no documentos personales.
5. Repetir segregación con Laura y Daniel solo si se necesita verificar aislamiento entre organización/titular.

**Despliegue:** aplazado por prioridad vigente; el plan local existente se conserva sin ejecutar.
