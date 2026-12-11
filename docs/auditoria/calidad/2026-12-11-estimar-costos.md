# Estimar costos: funcional, con parámetros leídos de la póliza (11 de diciembre de 2026)

## 1. Causa raíz (con evidencia)
Flujo anterior: PDF → PolicyReader (análisis guardado) → cláusulas `extracted_clauses` → `cost.handler.parametersFor` → CostAdvisor → resultado.

| Dónde se perdía | Evidencia |
|---|---|
| **Importes no persistidos como dato** | En el análisis guardado de la póliza demo (815f58c8…) las 14 cláusulas tienen `amount: null` y `currency: null`; la cifra solo está dentro de la cita («Deducible anual por persona ₡ 150 000 ₡ 250 000»). `parametersFor` solo lee `clause.amount`, así que `deductible`, `limit` y copago salían `null`. |
| **Coaseguro no modelado** | `parametersFor` declara que «el método no modela el coaseguro»: con cualquier cláusula de coaseguro devuelve `copayPercent = null` y pide el dato. La demo Vida Plena (deducible + coaseguro por red) nunca podía calcularse. |
| **Resultado sin cálculo** | Con algún parámetro nulo, `plan()` marca `noCall` y la pantalla imprime «Falta información en su póliza (deducible, copago o tope)». Historial real de la póliza demo: dos intentos con `calculation: null`, `mode: none` (2026-12-11 15:55 y 19:31 UTC). |
| **Modelo de cálculo insuficiente** | `cost-calculation.service` solo conoce deducible → copago → tope: sin red/fuera de red, sin tope de coaseguro por evento, sin tarifa reconocida, sin cobertura % (que es el complemento del coaseguro). |
| **Análisis antiguo y simulado** | El análisis guardado (modo simulado) no trae la tabla de beneficios ni las columnas por red. La lectura directa del PDF (misma técnica de Mis beneficios, commit 1d17271) sí las encuentra, con página. |
| Versión, permisos, unidades | Sin hallazgo: la versión llega del selector y el acceso es del titular (404 si es ajeno). Los porcentajes y las unidades estaban bien; faltaban como dato estructurado. |

Además, la pantalla exigía consentimiento de IA para un cálculo que no usa IA, y pedía el monto «sin separador de miles».

## 2. Solución
- **Lectura**: `cost-parameters.js` lee del PDF deducible, coaseguro y tope por red, copagos, límites por servicio, suma máxima, orden de aplicación y vigencia. Cada dato trae estado (identificado / cero expreso / no aplica / no encontrado), página y cita verificada. Sin modelo, sin persistir, sin releer agentes: no se ejecuta ningún agente al abrir la página.
- **Cálculo**: `cost-engine.js` (céntimos enteros) y `cost-resolution.js`. Cobertura % y coaseguro son un solo concepto (se aplica una vez); la tarifa reconocida no se supone igual a la factura salvo que el documento calcule sobre la factura (la demo lo hace en su ejemplo, p. 2) o la persona lo indique; el deducible contractual no se confunde con el pendiente; el orden (deducible → coaseguro) se toma de la póliza.
- **Datos ingresados por la persona** (tarifa reconocida, deducible pendiente) quedan en una simulación rotulada; no se guardan como cláusulas.
- **Endpoints** (solo titular, sin consentimiento de IA, sin migración): `GET /api/policies/:id/cost-setup`, `POST …/cost-conditions`, `POST/GET …/cost-calculations`. El historial usa `ai_interactions` (cifrado) con `promptVersion: sin-llamada`; separa lo calculado de los intentos incompletos y conserva los registros anteriores.
- **Interfaz** según las capturas: título, seguro (selector discreto, preferencia por la póliza con servicios y análisis confirmado), información del servicio, condiciones con fuente y página, «Calcular estimación», resultado (adelanto solo en reembolso, tarjetas, barra, desglose, total) e historial. Se retiró «Mis seguros», el selector de versión, el texto de consentimiento (queda un enlace) y los mensajes técnicos de IA. La tarjeta embebida que duplicaba el flujo en el análisis de la póliza se sustituyó por un enlace a Estimar costos.

## 3. Evidencia de cálculos
| Caso | Resultado |
|---|---|
| Sintético tipo Altura (prueba automatizada): ₡100 000, tarifa ₡70 000, 20 %, deducible 0, reembolso | adelanto ₡100 000, exceso ₡30 000, coaseguro ₡14 000, reembolso ₡56 000, gasto final ₡44 000 |
| **Navegador real, póliza demo Vida Plena, backend reiniciado, sin interceptar**: cirugía ambulatoria ₡2 000 000, dentro de la red | a su cargo ₡335 000 (deducible ₡150 000 + coaseguro ₡185 000), aseguradora ₡1 665 000 |
| Navegador real, mismo servicio fuera de la red | adelanto ₡2 000 000, reembolso ₡1 225 000, a su cargo ₡775 000 (deducible ₡250 000 + 30 %) |
| Tras recargar | el historial conserva ambas estimaciones |

## 4. Pruebas
- Nuevas: `cost-engine` (8), `cost-resolution` (13) unitarias del backend; `cost-estimate` de integración (8, PDF sintético con tablas contra `seguria_test`: cálculo, fuera de red, intento incompleto, persistencia, validación, aislamiento 404/403); `cost-estimate-page` del frontend (16).
- Cubren deducible, coaseguro, copago fijo, tope de coaseguro, límite del servicio, suma máxima, dentro/fuera de red, desconocido vs no aplica, datos ingresados, póliza sin servicios, aislamiento y persistencia.
- **Fallos que ya existían en HEAD** (verificados en un checkout limpio): backend unitario `intelligence-flow`, `business-routes` y `api-exposure` (rutas sin clasificar ajenas); cobertura del backend bajo el umbral (72,25 % ramas / 77,63 % funciones; HEAD 72,07 / 77,64); `insights-routes` de integración (22 de 24 fallan en el commit previo); frontend `phase-7-8-dashboards` («M06 … directorio»). Los otros 11 fallos de `intelligence` de integración tampoco son de este módulo.
- Lint, typecheck y build del frontend y lint del backend: correctos.

## 5. Limitaciones
- La lectura depende del formato: tablas con columnas «Red / Fuera de la red» y beneficios en tabla. Las otras cuatro pólizas de la cuenta de demostración (Altura ••••33, ••••1234, ••••6001, ••••8001) no traen una tabla legible o no tienen texto, y la pantalla lo dice con enlaces a Analizar mi póliza y Mis beneficios; no se pudo ver en el navegador el flujo de «falta la tarifa» con datos de `seguria_manual` (se probó con PDF sintético en integración y en pruebas de interfaz).
- El copago se suma a lo que paga la persona, reduciendo el pago de la aseguradora; el documento demo no indica cómo se combina con deducible y coaseguro (aviso en el resultado cuando no consta el copago).
- «Deducible pendiente» parte del deducible anual del contrato (se supone que no se ha usado) y se puede ajustar; no hay un registro de deducible consumido. Los límites por número de usos no descuentan lo ya utilizado.
- El historial anterior se conserva; sus registros sin cálculo aparecen como intentos incompletos.
- Los endpoints antiguos `cost-estimate`/`cost-estimates` siguen en el backend, sin uso en la interfaz.

## 6. Cómo probarlo en el navegador
1. Backend 3001 reiniciado con `LLM_PROVIDER=simulated`, `AI_REAL_EXECUTION=off` y sin clave de DeepSeek en el proceso (arranque con un lanzador temporal; `.env.manual` no se modificó). Frontend en `http://localhost:5173`.
2. Ingresar como Valeria Solís → **Estimar costos**. Debe elegirse sola la póliza Vida Plena (••••0123).
3. Servicio «Cirugía ambulatoria», modalidad «Dentro de la red», costo `2000000` → Calcular: ₡335 000 a su cargo y ₡1 665 000 de la aseguradora.
4. Cambiar a «Fuera de la red»: adelanto ₡2 000 000 y reembolso ₡1 225 000.
5. Recargar: aparecen las estimaciones anteriores. Abrir «Completar o ajustar datos» para ingresar una tarifa reconocida o un deducible pendiente.
