# Módulo «Mis reembolsos» del asegurado (11 de diciembre de 2026)

## 1. Causa de los problemas
- La pantalla mezclaba registro, documentos, análisis, requisitos, contactos e historial **dentro de cada trámite**, con el formulario siempre visible y el editor documental embebido: era larguísima y no respondía a «¿cuánto pagué, cuánto me devolvieron, en qué estado va?».
- El modelo `claim_trackings` no guardaba tipo de atención, proveedor, monto pagado al proveedor ni fecha de presentación; sin el monto pagado no se podía calcular el «porcentaje recuperado» ni el gasto personal no recuperado. Tampoco existían los estados «Listo para enviar» y «Pago parcial», y el pago parcial dejaba el trámite en «Aprobado».
- No había indicadores propios, búsqueda por número de seguimiento/proveedor ni borrador de correo.

## 2. Qué se hizo
**Backend** (commit `004438d`)
- Migración aditiva `20261223000001`: columnas opcionales `care_type`, `provider_name`, `amount_paid_provider`, `submitted_on`; CHECK de estado ampliados con `ready_to_send` y `partially_paid`; índice por número de seguimiento. No modifica registros existentes (los históricos quedan con NULL y usan lo solicitado como costo original). `down` se niega si hay estados nuevos en uso.
- Cálculos en centavos (BigInt): porcentaje recuperado = recibido ÷ pagado al proveedor, saldo aprobado pendiente, gasto no recuperado. Con ₡45 000 y 80 %: ₡36 000 recibidos, ₡9 000 asumidos.
- Pagos parciales/totales sin duplicar (mismo abono dentro de 5 s → 409). Pago parcial ⇒ «Pago parcial»; saldo cero ⇒ «Pagado». Los estados de pago solo salen de registrar pagos.
- `GET /api/claims/summary` (por moneda, nunca suma CRC con USD), `GET /api/claims/:id/email-draft` (destinatario = contacto de la aseguradora con rol «reembolsos» y correo; si no hay, `null` y la lista de contactos; nunca se inventa), búsqueda por seguimiento/tipo/proveedor, filtros por grupo, tipo y aseguradora.
- Mis finanzas recibe `claimSpend` por moneda calculado sobre los mismos registros: no se copia a gastos personales, no hay duplicados.
- La lista de pólizas expone `insurerOrganizationId` y `currency`.

**Frontend** (reescritura de `ClaimsPage`, componentes en `components/claims/`)
- Título y línea explicativa pedidos, cuatro indicadores (por moneda), buscador, filtros, lista + detalle (pestañas Resumen, Documentos, Seguimiento, Requisitos, Orientación), modales Nuevo reembolso, Registrar envío, Actualizar seguimiento, Registrar pago recibido y Preparar correo.
- «Preparar documentación» → `/asegurado/documentos?reembolso=<id>` (panel con el editor y consolidación existentes, sin reconstruirlos) y «Volver al reembolso». El editor ya no aparece en reembolsos.
- Correo: aviso «abrir el correo no significa que la solicitud fue enviada», `mailto:` y copia del mensaje; no cambia el estado.
- La orientación con IA solo se monta al pulsar «Obtener orientación del trámite»; buscar, registrar fechas y pagos no usan IA.
- Menú «Mis reembolsos»; «Agentes IA» y «Notificaciones» intactos; FinancialInsights conserva su identificador y gana la descripción «Control de gastos y reembolsos».

## 3. Migraciones
- `20261223000001-claim-reimbursement-tracking.js`: aplicada **solo en `seguria_test`**. **No aplicada en `seguria_manual`** (pendiente de autorización; comandos en §7). Hasta entonces el backend 3001 debe seguir con el código anterior: con el nuevo y sin migrar, las consultas de reembolsos fallarían.

## 4. Evidencia
**Backend (seguria_test, HTTP real)** — `tests/integration/reimbursement-tracking.test.js`: 14/14. Cubre tres reembolsos (psicología, fisioterapia, consulta general), validaciones, compatibilidad con el alta antigua, estados, envío, número de seguimiento posterior, búsqueda y filtros, aprobación → pago parcial → pago restante (₡36 000 / ₡9 000 / 80 %), duplicado, persistencia, indicadores por moneda (CRC y USD), Mis finanzas sin duplicar, correo sin y con contacto de reembolsos, subida y consolidación de PDF+PNG, aislamiento entre asegurados. Unitarias nuevas: `reimbursement-tracking` (cálculos, validación, estados).

**Navegador real (Chrome, backend de pruebas 3101 sobre `seguria_test`, frontend 5174 con proxy; sin interceptar llamadas; datos sintéticos de «Valeria Solís»)**
| Escenario | Resultado |
| --- | --- |
| Estado vacío | ₡0,00 ×3 y «0 de 0»; «Aún no tiene reembolsos registrados…» |
| Crear 3 reembolsos desde el modal | Correcto; sin número ni fecha de presentación; «solicitado > pagado» muestra error |
| Registrar envío (02/12/2026, RE-2026-00125) | «Enviado», fecha y número visibles |
| Buscar por número / inexistente | 1 resultado / «No hay reembolsos con esos filtros» |
| En revisión → Aprobado ₡36 000 | Correcto |
| Pago parcial ₡20 000 | «Pago parcial», saldo ₡16 000, 44,4 % |
| Pago restante ₡16 000 | «Pagado», no recuperado ₡9 000, **80 %**; botón de pago deshabilitado |
| Recargar | Todo persiste; indicadores: recibido ₡36 000, «1 de 3» |
| Filtros Pagados / Pendientes | 1 / 2 |
| Correo | Destinatario del contacto registrado, aviso de no envío, `mailto:` correcto; sin expediente: mensaje explicativo |
| Preparar documentación → subir PDF+PNG → categorías → Generar PDF consolidado → Volver | Versión 1 de 3 páginas; descarga válida (3 páginas verificadas con pdf-lib) |
| Otro asegurado | Lista y resumen vacíos; en Mis documentos «No encontramos ese reembolso entre los suyos» |
| Móvil 390 px | Sin desborde horizontal |

## 5. Pruebas, lint, tipos y build
| Comando | Resultado | ¿Fallaba antes? |
| --- | --- | --- |
| Backend `eslint .` | correcto | — |
| Backend unitarias | 3 suites rojas (`api-exposure`, `business-routes`, `intelligence-flow`, 15 pruebas) | **Sí**, verificado en checkout limpio de HEAD |
| Backend integración `insights-routes` (22) y `api-exposure` (2) | rojas | **Sí**, mismo conteo en HEAD limpio |
| Integración `claims-finance`, `claim-expedient`, `preanalysis`, `reimbursement-tracking` | verdes | — |
| Frontend `eslint`, `tsc -b`, `npm run build` | correctos | — |
| Frontend `npm test` | 721/722; falla `phase-7-8-dashboards` (directorio de proveedores) | Sí (ya figuraba en el informe de Preanálisis) |

Nota: Jest de integración se ejecuta con `node --experimental-vm-modules` (como `npm run test:integration`); con `npx jest` a secas el PDF falla.

## 6. Prioridades: hasta dónde se llegó
1. **Indispensable: completo y probado** (pantalla, indicadores, buscador, tabla, Nuevo reembolso, detalle, estados, envío, seguimiento, aprobado, pagos parciales y totales, cálculos, persistencia, aislamiento).
2. **Documentos: completo y probado** (vincular, Preparar documentación con retorno, expediente descargable, correo preparado).
3. **Mis finanzas e Inicio**: el backend de finanzas entrega `claimSpend` sin duplicar y el Inicio incluye el pago parcial entre los pendientes; **la interfaz de Mis finanzas no muestra aún el bloque `claimSpend`** y no hice cambios visuales en Inicio. Filtros avanzados: tipo, grupo, estado, fechas y aseguradora hechos; los indicadores no reaccionan a los filtros.

## 7. Pasos pendientes en seguria_manual (los ejecuta la responsable)
```powershell
cd backend
# 1. Detener el 3001 (PID visible con Get-NetTCPConnection -LocalPort 3001) y respaldar:
node scripts/protected-backup.js
# 2. Verificar el respaldo (simulacro):
node scripts/recovery-drill.js --package <carpeta -protegido> --keys <archivo .dpapi> --app-check
# 3. Migrar (aditiva):
npm run db:manual:migrate:status
npm run db:manual:migrate
# 4. Reiniciar con simulador, sin DeepSeek (LLM_PROVIDER=simulated y AI_REAL_EXECUTION=off ya están en .env.manual):
npm run manual
```
Si algo falla: `npm run db:manual:migrate:undo` (solo si no hay estados nuevos en uso) o restaurar el respaldo.

## 8. Cómo probarlo con Valeria Solís
1. 3001 reiniciado tras migrar; frontend en `http://localhost:5173`.
2. Ingresar → **Mis reembolsos**. «+ Nuevo reembolso»: póliza, Psicología, 01/12/2026, proveedor, pagado 45 000, solicitado 45 000.
3. Abrir el detalle → **Registrar envío** (fecha y número) → buscar por ese número.
4. **Actualizar seguimiento**: En revisión, luego Aprobado con 36 000. **Registrar pago recibido** 20 000 y luego 16 000: debe quedar Pagado, 80 % y ₡9 000 no recuperados.
5. **Preparar documentación**, cargar archivos, categorizar, generar el PDF y «Volver al reembolso»; **Descargar expediente**; **Preparar correo**.
6. Recargar; revisar Mis finanzas e Inicio.

## 9. Limitaciones reales
- Seguria_manual sin migrar todavía; no probé contra ella (sí contra `seguria_test` con la misma migración).
- El «contacto oficial de reembolsos» se reconoce por el **rol** del contacto («…reembolsos…») con correo; no hay un campo dedicado ni pantalla de administración para marcarlo. Sin él, el correo no tiene destinatario y se muestran los contactos disponibles.
- El nombre del proveedor se guarda sin cifrar (como el título del trámite); la búsqueda por proveedor lo requiere.
- Las categorías de documento visibles en el detalle caen en «Documento del trámite» porque el backend las guarda como `personal_private`.
- No se probó con lector de pantalla; la verificación de accesibilidad fue por teclado/roles en pruebas.
- La fecha de pago/presentación no admite fechas futuras.
- Los indicadores superiores no cambian con los filtros.
- La nota de Mis documentos «Ver qué le falta entregar» enlaza a reembolsos sin el identificador del caso.
- No se ejecutó ningún modelo de IA ni se tocó DeepSeek, Supabase ni Render.

## 10. Revisión de código y commits
Una revisión independiente no halló fallos críticos (aislamiento, centavos y no mezcla de monedas confirmados). Se corrigieron: inyección de parámetros en `mailto:` por correos de contacto (validación estricta y límite sobre texto codificado), cierre del diálogo con una escritura en curso (posible pago duplicado), respuesta tardía que dejaba el detalle en «Cargando», imposibilidad de corregir el monto aprobado o cerrar un trámite, filtro por aseguradora en el servidor y filtro «Aprobado» con la aprobación parcial histórica, y vaciado del número de seguimiento. **No corregido** (baja prioridad): foco inicial del diálogo en «×», `inert` del fondo y revocación inmediata del enlace de descarga.

Commits locales en `Ana` (sin push): `004438d` backend, `7c03dcd` pruebas backend, `6c9065b` ajuste de pólizas/filtro, `c197730` interfaz, `b454bdf` pruebas del frontend y este informe en el commit de documentación. Pruebas finales: integración de reembolsos 14/14, frontend 722/723 (la que falla ya fallaba), lint y build correctos. Las 5 imágenes sin versionar, `.agents/` y `.claude/` quedaron fuera de los commits. Tras la revisión no repetí el recorrido en navegador completo; las correcciones están cubiertas por pruebas unitarias del frontend.
