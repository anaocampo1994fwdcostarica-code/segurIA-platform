# Evidencia · IA real con DeepSeek (2026-12-07)

Alcance: entorno manual (`seguria_manual`), datos exclusivamente sintéticos, modelo `deepseek-flash`, navegador Edge sin interfaz contra `localhost:5173`. Cuenta `asegurado.b@example.test` con consentimiento `ai_processing`.

## Resultados en la interfaz

| Agente | Comprobado |
|---|---|
| PolicyReader | PDF de formato libre, sin etiquetas: 6 cláusulas con cita literal y página; ignoró una instrucción maliciosa incluida en el documento |
| CoverageAI | Respuesta con cita y monto correcto |
| ExclusionAI | Exclusión citada |
| CostAdvisor | Cálculo determinista (500 000 → 374 000) con explicación citada |
| DocumentCheck | Solo el requisito de la póliza; en Agentes IA y en reembolsos |
| SeguroChat | Respuesta citada, abstención sin evidencia y rechazo de un intento de manipulación |
| ClaimAssistant | Documentos citados; ante «¿está aprobado?» se abstuvo |
| FinancialInsights | Explicación sin cifras ajenas a los indicadores |

Flujo recorrido: inicio de sesión, Mis pólizas, análisis, confirmación de cláusulas y de versión, Copilot, Agentes IA, reembolsos y finanzas. También el límite por minuto (mensaje comprensible), el presupuesto agotado (aviso y cálculo sin llamada) y Agentes IA a 390 px sin desbordamiento horizontal.

No comprobado en pantalla: modo simulado, IA deshabilitada y caída del proveedor (cubiertos por pruebas automatizadas). El aislamiento entre titulares se verificó con pruebas automatizadas, no en el navegador.

## Consumo de este bloque (registro `ai_provider_attempts`)

| Dato | Valor |
|---|---|
| Operaciones / intentos | 32 / 35 (incluye la medición de razonamiento) |
| Tokens de entrada / en caché | 16 652 / 4 608 |
| Tokens de salida / de razonamiento | 14 874 / 9 554 |
| Resultados | 31 válidos, 2 fuera de esquema, 1 truncado, 1 error de red (cobrado como incierto) |
| Gasto comprometido (tarifa pico) | USD 0,0245 de 0,10 |
| Saldo informado por el proveedor | USD 1,72 antes de la primera validación, 1,71 al cerrar |

La validación anterior del mismo día (8 llamadas, USD 0,0025 estimados) no figura en este registro.

## Verificaciones automatizadas

Sin llamadas externas. Cifras en el informe de cierre y en la CI del commit.

## Pendiente

Validación jurídica y contractual de DeepSeek antes de cualquier dato real.
