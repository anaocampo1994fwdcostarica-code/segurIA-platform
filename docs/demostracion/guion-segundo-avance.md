# Guion de demostración · Segundo avance (9 de diciembre de 2026)

Entorno **local** y **datos exclusivamente sintéticos**. Nada de lo mostrado está desplegado.
La guía no contiene contraseñas, claves ni enlaces con token.

## 1. Requisitos previos

| # | Requisito | Cómo comprobarlo |
| - | --------- | ---------------- |
| 1 | PostgreSQL 17 en ejecución | Servicio `postgresql-x64-17` activo |
| 2 | `seguria_manual` con las 32 migraciones | `cd backend; npm run db:manual:migrate:status` |
| 3 | Backend manual en `127.0.0.1:3001` | `cd backend; npm run manual` y `GET http://127.0.0.1:3001/api/ready` |
| 4 | Frontend manual | `cd frontend; npm run dev:manual -- --port 5173 --strictPort` → `http://localhost:5173` |
| 5 | PDF ficticio | `cd backend; node scripts/synthetic-policy-pdf.js <ruta.pdf>` |
| 6 | Contraseñas a mano | Windows Credential Manager (ver §2); nunca en pantalla compartida |
| 7 | Proveedores externos apagados | Ver §1.1 |
| 8 | n8n (opcional) | `docker desktop start`; `automation/local/`; workflows **sin publicar** |

Antes del día de la presentación:

- La migración `20261212000001` (R107) quedó aplicada en `seguria_manual` el 2026-12-08.
- Ensayado el 2026-12-08 en navegador automatizado ([resultados](../auditoria/calidad/2026-12-08-ensayo-c08.md)).
- El ensayo dejó datos sintéticos: póliza, reembolso, gasto y conversación del asegurado A, y
  producto, proveedor, artículo y documento de la Aseguradora Norte.
- Inicio de sesión cada 15 minutos: 30 por equipo (incluidos los correctos), 10 fallidos por equipo y
  5 fallidos por cuenta. Reiniciar el backend reinicia los contadores.
- Recargas de página: 30 cada 15 minutos por equipo (R131). Navegue con el menú; si la sesión no se
  restaura tras muchas recargas, reinicie el backend manual.
- Si Credential Manager responde `none`, está usando otra cuenta de Windows: ejecute los comandos
  desde su PowerShell habitual.
- `health` responde aunque el proceso sea antiguo: reinicie el backend tras actualizar el código.
- El origen del navegador debe estar en `CORS_ALLOWED_ORIGINS` de `backend/.env.manual`.

### 1.1 IA y correo

- **Correo:** `EMAIL_PROVIDER=disabled`. No se usa Resend.
- **IA:** el 2026-12-08 el entorno manual está en `LLM_PROVIDER=simulated`: los agentes se ejecutan sin
  costo y la interfaz lo identifica como simulado. Dígalo al presentar.

**Atención:** si `.env.manual` cambiara a `LLM_PROVIDER=deepseek`, ejecutar cualquier agente consume
presupuesto real. Usar DeepSeek en vivo es una decisión expresa de la responsable.

## 2. Cuentas sintéticas

| Correo | Rol | Organización |
| ------ | --- | ------------ |
| `asegurado.a@example.test` | Asegurado (principal) | — |
| `asegurado.b@example.test` | Asegurado (prueba de aislamiento) | — |
| `gestor.a@example.test` | Administrador de aseguradora | Aseguradora Altura |
| `gestor.b@example.test` | Administrador de aseguradora | Aseguradora Brisanova |
| `admin.plataforma@example.test` | Administrador de SegurIA | — |
| `m16.a@example.test`, `m16.b@example.test` | Asegurados con avisos de automatización | — |

Nombres visibles de demostración (ficticios; no representan clientes reales): Valeria Solís, Daniel Rojas,
Andrés Vargas, Laura Méndez y Gabriel Navarro, en ese orden de cuentas A/B. Se aplican o revierten en
`seguria_manual` con `npm run db:manual:identity -- status|apply|revert` (solo cambia nombres).

Las cinco primeras tienen la contraseña en Windows Credential Manager; se copia sin mostrarla:

```powershell
cd backend
.\scripts\manual-fixture-credentials.ps1 copy asegurado.a@example.test
```

Las cuentas `m16.*` no están en ese gestor: úselas solo si conserva su contraseña.
**Ninguna cuenta principal se elimina** durante la demostración.

## 3. Versión breve (10 minutos)

| Min | Rol | Acción | Resultado esperado |
| --- | --- | ------ | ------------------ |
| 0–1 | Público | Abrir `/` y `/system-status` | Página informativa; backend y base disponibles |
| 1–4 | Asegurado A | Iniciar sesión → panel → Pólizas → abrir una → análisis → Reembolsos → Finanzas | Solo datos propios; citas con página; totales calculados |
| 4–5 | Asegurado A | Escribir en la barra `/admin` | «Acceso no autorizado» |
| 5–6 | Asegurado B | Pegar la URL de la póliza de A | No encontrada: no revela que existe |
| 6–8 | Gestor A | Productos, proveedores, Knowledge, estadísticas | Solo Norte y cifras agregadas |
| 8–10 | Admin | Indicadores, estado técnico, auditoría, automatizaciones | Metadatos sin contenido privado |

## 3 bis. Demostración de agentes (5 minutos, simulado)

Seguir `docs/arquitectura/23-motor-de-agentes.md` §8: modelo (simulador, señalado en pantalla),
herramientas, memoria entre sesiones y bucle con motivo de parada. Cerrar mostrando la memoria del Asistente en Privacidad (antes «Memoria de los
agentes») y `cd backend; npm run eval -- --cases=SC-03,COV-08` (usa solo `seguria_test`).

**Guion de defensa por procesos de negocio** (póliza → coberturas y exclusiones, trámite → revisión documental, Finanzas, estimación, Asistente, panel del motor y revocación; ADR 0034): [guion-defensa-motor-interno.md](guion-defensa-motor-interno.md). En esta versión la sección «Agentes IA» ya no existe; la memoria del Asistente está en Privacidad.

## 4. Versión completa (30 minutos)

### 4.1 Asegurado

| Paso | Ruta | Acción | Resultado esperado |
| ---- | ---- | ------ | ------------------ |
| Registro | `/registro` | Registrar una cuenta **desechable** (p. ej. un destinatario de `MANUAL_CAPTURE_RECIPIENTS`), aceptar la versión legal | Respuesta genérica; cuenta pendiente de verificación |
| Verificación | `/verificar-correo` | Recuperar el enlace con la captura manual (§4.4) | Cuenta activada |
| Autenticación | `/iniciar-sesion` | Contraseña errónea y después correcta | Mensaje genérico; luego `/asegurado` |
| Panel | `/asegurado` | Recorrer indicadores | Resumen propio |
| Pólizas | `/asegurado/polizas` | Cargar el PDF ficticio; abrir detalle y nueva versión | PDF de solo lectura; versión anterior conservada |
| Documentos | `/asegurado/documentos` | Cargar y descargar | Solo el propietario |
| Agentes | `/asegurado/agentes`, `…/analisis`, `/asegurado/copilot` | Mostrar resultados guardados (§1.1) | Citas o abstención; nunca aprueba ni garantiza |
| Reembolsos | `/asegurado/reembolsos` | Registrar un trámite externo y sus montos | Pendiente = solicitado − recibido − no reconocido |
| Finanzas | `/asegurado/finanzas` | Revisar totales y tendencias | Cálculo determinista |
| Asistencia | `/asegurado/asistencia`, `/asegurado/proveedores` | Elegir ramo | Guías y contactos con fuente y fecha; 9-1-1 en emergencias |
| Knowledge | `/asegurado/conocimiento` | Filtrar por tipo y leer un artículo | Fuentes fechadas |
| Notificaciones | `/asegurado/notificaciones` | Marcar leída; preferencias | Estados de lectura y entrega |
| Privacidad | `/asegurado/privacidad` | Consultar datos y solicitudes | Política versionada y solicitudes propias |
| Baja | Mi cuenta → Seguridad y privacidad (`/cuenta/eliminar`) | **Solo con la cuenta desechable**: reautenticar y eliminar | `/cuenta-eliminada`; ya no puede entrar |

### 4.2 Administrador de aseguradora

| Paso | Ruta | Resultado esperado |
| ---- | ---- | ------------------ |
| Panel y estadísticas | `/aseguradora` | Totales institucionales; las estadísticas de titulares se ocultan con menos de cinco |
| Productos | `/aseguradora/productos` | Fichas de su organización; no emite pólizas |
| Proveedores y contactos | `/aseguradora/proveedores` | Fuente y fecha obligatorias |
| Documentos institucionales | `/aseguradora/documentos` | Solo institucionales |
| Knowledge | `/aseguradora/conocimiento` | Publicación aislada por organización |
| Aislamiento | Cerrar sesión y entrar como Gestor B | No ve nada creado por A |

### 4.3 Administrador

| Paso | Ruta | Resultado esperado |
| ---- | ---- | ------------------ |
| Indicadores | `/admin` | Totales agregados |
| Estado técnico | `/admin` | Base, modos configurados y consumo informativo |
| Integraciones (RF-26) | `/admin` → Integraciones | DeepSeek, Resend y n8n: deshabilitado, simulado o sin evidencia; último error saneado, filtros y páginas |
| Perfil (RF-15) | `/admin/perfil` (también `/asegurado/perfil` y `/aseguradora/perfil`) | Cambiar el nombre de una cuenta desechable; la cabecera se actualiza |
| Entrega de avisos (RF-14) | `/asegurado/notificaciones` | Cada aviso indica el estado de su correo; «aceptado» no es «entregado» |
| Organizaciones | `/admin` | Crear una organización ficticia; activar/desactivar |
| Usuarios | `/admin` → Asignación de acceso | Buscar por correo y asignar asegurado o gestor; se revocan sus sesiones. **No** se puede conceder administrador |
| Privacidad | `/admin` → Solicitudes | Cambiar el estado de una solicitud sintética |
| Auditoría | `/admin` → Auditoría | Acciones con fecha, sin secretos ni contenido |
| Automatizaciones | `/admin` → Ejecuciones | Historial y correlación (workflows sin publicar) |
| Knowledge global | `/admin/conocimiento` | Fuentes generales |

Para cambiar el acceso en vivo use la cuenta desechable, no una principal.

### 4.4 Captura manual de verificación (sin correo)

Disponible con el entorno habitual en `http://localhost:5173`. Requiere en `.env.manual`:
`MANUAL_CAPTURE_ENABLED=true`, la clave de operador, `APP_PUBLIC_URL=http://localhost:5173` y el
destinatario sintético `@example.test` exacto en `MANUAL_CAPTURE_RECIPIENTS`; reiniciar el 3001. Se
llama a `POST http://127.0.0.1:3001/__manual/capture/verification` con la clave en `Authorization`,
sin `Origin` y **fuera de la pantalla compartida**. El enlace se entrega una sola vez. Al terminar,
volver a `MANUAL_CAPTURE_ENABLED=false`. Validado el 2026-12-08 en navegador automatizado
(registro, consentimientos, verificación, rechazo de enlaces inválidos, vencidos y reutilizados).

## 5. Demostraciones negativas

| Caso | Cómo | Resultado esperado |
| ---- | ---- | ------------------ |
| Sin sesión | Abrir `/asegurado` en ventana privada | Pide iniciar sesión |
| Rol equivocado | Asegurado abre `/admin` o `/aseguradora` | Acceso no autorizado |
| Ruta pendiente ajena (R108) | Sin sesión abrir `/admin` y entrar como asegurado | Llega a su inicio, no a un error |
| Recurso ajeno | Asegurado B abre una póliza de A | No encontrada (404) |
| Organización ajena | Gestor B busca datos de A | No aparecen |
| Escalamiento (R107) | `cd backend; npx jest --selectProjects integration --runInBand user-roles` | La base rechaza crear o degradar administradores |
| Archivo no válido | Cargar un archivo que no sea PDF | Rechazo con mensaje claro |
| Montos incoherentes | Recibido mayor que solicitado | Validación; sin saldo negativo |
| Fuerza bruta | Varios intentos fallidos seguidos | Límite de peticiones |
| Datos protegidos | Mostrar auditoría y estadísticas | Sin contraseñas, tokens ni contenido médico |

La prueba de escalamiento usa `seguria_test`, no la base de la demostración.

## 6. Contingencias

| Problema | Respuesta |
| -------- | --------- |
| El frontend no carga | Verificar puerto 5173 libre; reiniciar con el comando del §1 |
| `/api/ready` devuelve 503 | Revisar el servicio PostgreSQL |
| «No autorizado» al registrar | Revisar `CORS_ALLOWED_ORIGINS` y usar el mismo nombre de host |
| El login falla tras actualizar | Faltan migraciones en `seguria_manual` |
| `AI_BUDGET_EXHAUSTED` | Mostrar resultados guardados; subir el presupuesto es decisión de la responsable |
| Credencial no encontrada | Ejecutar con la cuenta de Windows que creó las cuentas |
| Límite de intentos | Esperar la ventana o usar otra cuenta sintética |
| Falla total en vivo | Mostrar la CI en GitHub Actions y la evidencia en `docs/auditoria/` |

## 7. Qué decir sobre las limitaciones

Sin despliegue; Resend desactivado; workflows n8n sin publicar; IA con proveedor condicionado a
validación jurídica; sin OCR (el anteproyecto no lo promete); sin integración real con aseguradoras.
