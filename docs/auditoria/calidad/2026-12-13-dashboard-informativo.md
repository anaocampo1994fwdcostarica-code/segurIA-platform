# Inicio del asegurado: resumen solo informativo (2026-12-13)

RF-04, RF-10, RF-11 y RF-14.

## Qué muestra

1. Bienvenida con el nombre de la sesión.
2. Pólizas activas, Mis documentos (solo la biblioteca, sin pólizas) y Mis reembolsos, sin el tope de 200.
3. Reembolsos agrupados por estado.
4. Resumen financiero de todo el historial, por moneda.

Se quitaron de la pantalla «Pólizas por revisar», vencimientos, trámites pendientes, accesos rápidos y
observaciones. No se eliminaron servicios.

## Agrupamiento de estados

| Grupo | Estados |
| --- | --- |
| Pendientes de presentar | `draft`, `ready_to_send` |
| En trámite | `submitted`, `in_review`, `information_required` |
| Aprobados pendientes de pago | `approved`, `partially_approved`, `partially_paid` (parciales: solo este) |
| Pagados | `paid` |
| Rechazados (si hay) | `rejected` |
| Cerrados (si hay) | `closed` |

Dos ajustes sobre lo pedido: `closed` no encajaba en ningún grupo y se muestra aparte para que la suma
coincida con la tarjeta; `partially_approved` es aprobación parcial, no pago parcial.

## Cifras

| Cifra | Cálculo |
| --- | --- |
| Gastos médicos registrados | pagado al proveedor; si falta, lo solicitado (se indica en pantalla) |
| Aprobados registrados | suma de montos aprobados (también cerrados con pagos) |
| Recibidos | pagos registrados |
| Pendiente de recibir | aprobado menos recibido, por trámite |

Los gastos anotados en Mis finanzas no se suman a los médicos: se informan en una línea aparte.

## Campanita

Cada aviso enlaza a su registro solo si existe y es del titular. Textos sin «renovación». Avisos nuevos,
solo dentro de la aplicación: documentación pendiente, información adicional y pago por confirmar. Se
generan con el flujo de recordatorios de trámites (WF-02): sin ejecutarlo no aparece ninguno.

## Evidencia (Chrome automatizado, `seguria_test`, IA desactivada)

- CRC: aprobado 100, pagos 30 y 20 → recibidos 50, pendiente 50, «1 con pago parcial». USD aparte.
- Recibidos coincide con Mis reembolsos; un trámite pasado a rechazado se refleja al recargar.
- Al entrar: solo `GET /api/dashboard` y `GET /api/notifications`; sin trabajos ni intentos de IA.
- El aviso abre su trámite y queda leído. Otro asegurado: todo en cero y sin avisos.
- Sin botones en el resumen, sin errores de consola ni respuestas 4xx/5xx, sin desborde a 390 px.

## Pruebas

| Comprobación | Resultado |
| --- | --- |
| Lint (ambos), typecheck, build | sin errores |
| Integración (dashboard, notifications, reimbursement-tracking, phase-7-8) | 27/27 |
| Unitarias backend | 1674/1689; 15 fallos previos (api-exposure, business-routes, intelligence-flow) |
| Frontend | 750/752; «M06» (previo) y «Agentes IA en el menú» (cambio de `a95b88d`) |

## Validación en el entorno manual (responsable)

No se ingresó como Valeria Solís: no se usaron sus credenciales ni `seguria_manual`.

1. Aplicar, si falta, la migración `20261225000001` (ver el informe de consolidación del 2026-12-11).
2. Reiniciar el 3001 (`Ctrl+C` y `npm run manual`). Sin reinicio, las cifras nuevas salen como «No disponible».
3. Ingresar como Valeria Solís en `http://localhost:5173` y comparar Inicio con Mis reembolsos.
4. Registrar un pago parcial y recargar Inicio.
5. Para ver recordatorios, desde `backend/`, con `AUTOMATION_HMAC_SECRET` configurado en el backend:

```powershell
$env:SEGURIA_AUTOMATION_SECRET = Read-Host "Secreto de automatización"
node scripts/trigger-automation.js claim-deadlines
Remove-Item Env:SEGURIA_AUTOMATION_SECRET
```

## Limitaciones

- En el navegador solo se probó el aviso de pago; los demás destinos se cubren con pruebas.
- Mis finanzas no muestra gasto médico de reembolsos ni pendiente aprobado: se contrastan con Mis reembolsos.
- Una lectura de póliza que termina sin requerir revisión sigue sin generar aviso.
