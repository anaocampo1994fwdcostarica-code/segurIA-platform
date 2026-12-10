# SEGURIA — Auditoría de calidad del dashboard del asegurado

**Fecha:** 10 de diciembre de 2026  
**Alcance:** `/asegurado` y los contratos de datos que consume.  
**Entorno:** desarrollo local; no se desplegó ni se publicó ningún cambio.

## Resultado

Se actualizó el resumen del asegurado para mostrar datos accionables de pólizas, documentos, reclamos, reembolsos y finanzas, con enlaces a las funciones existentes. La página evita presentar los reclamos registrados personalmente como casos necesariamente presentados ante la aseguradora, y no solicita ejecuciones automáticas a los agentes de IA.

## Cambios funcionales

- El saludo usa el nombre disponible en sesión, con tratamiento formal, y presenta el título y el texto explicativo solicitado.
- Las tarjetas resumen separan pólizas vigentes, documentos privados, seguimiento de reclamos y pólizas pendientes de análisis.
- Los vencimientos incluyen aseguradora, tipo, fecha y días restantes. Se usa `renewalDate` y, si no existe, `endDate`; se excluyen pólizas vencidas y se distinguen los casos sin pólizas o sin fecha registrada.
- La lista de pendientes reúne requisitos documentales, seguimientos de reclamos, solicitudes de información y montos aprobados que todavía no constan como recibidos. El preanálisis se identifica como no disponible cuando no hay un trámite que mostrar.
- El resumen financiero permite consultar el mes, el año o el historial completo. Separa gastos registrados, recibos reales, montos solicitados pendientes y montos aprobados aún no recibidos, agrupados por moneda. El gasto personal neto solo se estima con recibos y gastos asociados al mismo reclamo y moneda, usando precisión de unidades menores; si la relación no se puede demostrar, se muestra como no disponible.
- Se integran las perspectivas financieras guardadas; su consulta es de solo lectura y una generación nueva requiere acción explícita del usuario.
- La presentación se ajustó a la referencia visual: saludo personalizado, tarjetas compactas en cuatro bloques, vencimientos y trámites apilados, resumen financiero con “Este año” por defecto y accesos rápidos inmediatamente después. Las observaciones se pueden expandir al final.
- Se retiró el panel duplicado de notificaciones de esta página. La campana y el servicio de notificaciones siguen disponibles.
- Se corrigieron los accesos rápidos del asegurado a pólizas, beneficios, estimador de costos, preanálisis, reembolsos, finanzas, SeguroChat y asistencias.

## Datos reales y limitaciones

El código distingue el total recibido usando filas de recibos (`claim_receipts`) y los gastos personales registrados (`personal_expenses`), de los importes solicitados o aprobados en los reclamos. La lista de gastos y la de reclamos son las fuentes existentes que vinculan esos importes a una persona, reclamo y moneda.

No se pudo consultar de forma autenticada el expediente local de Valeria: el almacén de credenciales de prueba indicó que no hay una credencial disponible. Por eso no es posible afirmar en esta auditoría a qué póliza o período pertenecen importes concretos, verificar la relación entre ₡45.000 y ₡60.000, ni confirmar si existen duplicados o estados específicos en las filas reales. No se cambió ninguna fila de base de datos ni se intentó acceder a Supabase o al entorno manual. La estimación por fechas mensuales/anuales se limita a datos que el servicio ya devuelve para el rango; el neto personal no se infiere para esos períodos porque no se expone allí la fecha de cada recibo asociada al reclamo.

Las consultas de reclamos y documentos usan los límites existentes de los servicios (hasta 200 filas). Las métricas que dependen de esas listas conservan ese límite; el neto personal se declara no disponible si la lista financiera alcanza el límite, para evitar una cifra parcial presentada como total.

## Validación

- Backend: `npm test -- --runInBand tests/unit/assistance-dashboard-business.test.js` — 12 pruebas aprobadas.
- Frontend: `npm test -- --runInBand tests/phase-7-8-dashboards.test.tsx tests/private-shell.test.tsx tests/notification-bell.test.tsx --silent` — 3 suites, 21 pruebas aprobadas.
- Frontend: `npm run typecheck` y `npm run lint` aprobados en la implementación y tras los últimos ajustes visuales; `npm run build` aprobado previamente. El build conserva el aviso existente de que el paquete JavaScript principal supera 500 KB.
- `git diff --check` sin errores.
- No se realizó una verificación visual automatizada en navegador ni una comprobación autenticada con el usuario de prueba.

## Archivos principales

- `backend/src/modules/dashboard/dashboard.service.js`
- `frontend/src/pages/private/InsuredDashboardPage.tsx`
- `frontend/src/services/dashboardService.ts`
- `frontend/src/styles/dashboard.css`
- `frontend/src/components/private/navigation.ts`
- `frontend/tests/phase-7-8-dashboards.test.tsx`
- `backend/tests/unit/assistance-dashboard-business.test.js`

## Operaciones y seguridad

No se desplegó, publicó, integró ni subió código. No se ejecutaron pruebas que escriban en `seguria_manual`, llamadas reales a DeepSeek ni solicitudes automáticas a agentes. `AI_REAL_EXECUTION` permanece `off`; no se leyeron ni divulgaron secretos. El servidor local existente no se reinició.

