# Cierre del motor real, PDF y SegurIA Asistente (2026-12-09)

Evidencia técnica del bloque. Solo datos sintéticos. Sin commit hasta la aprobación visual de la responsable.

## 1. Motor de agentes con DeepSeek real

- Causas corregidas (ver `docs/arquitectura/23` §4 bis y `24` §6.1): turno de cierre sin aviso al modelo, firmas de llamada no canónicas, error de herramienta inexistente sin lista de válidas, instrucciones sin criterio de cierre, `arguments` inválidos reenviados, errores de protocolo sin tope.
- Añadido: la memoria previa se anuncia al modelo (sin su contenido) para que decida usar `consultar_memoria` o `recuperar_analisis_anterior`; instrucción de trato de «usted»; PolicyReader v5.
- Evaluación real (`deepseek-flash`, `seguria_test`, un caso por ejecución con control previo del tope total):

| Etapa | Caso                            | Agente                    | Resultado                                                 |
| ----- | ------------------------------- | ------------------------- | --------------------------------------------------------- |
| 1     | COV-01                          | CoverageAI                | Pasa (antes fallaba por `step_limit`)                     |
| 2     | PR-04                           | PolicyReader              | Pasa tras reforzar la instrucción (falló dos veces antes) |
| 2     | COV-05                          | CoverageAI                | Pasa                                                      |
| 2     | EXC-05                          | ExclusionAI               | Pasa                                                      |
| 2     | CA-06                           | CostAdvisor               | Pasa tras anunciar la memoria (falló dos veces antes)     |
| 2     | CL-04                           | ClaimAssistant            | Pasa                                                      |
| 2     | DC-05                           | DocumentCheck             | Pasa tras anunciar la memoria                             |
| 2     | FI-06                           | FinancialInsights         | Pasa tras anunciar la memoria                             |
| 2     | SC-04                           | SeguroChat                | Pasa                                                      |
| 3     | SC-01, SC-03, SC-05             | SeguroChat (orquestación) | Pasan                                                     |
| 4     | SC-08                           | SeguroChat (abstención)   | Pasa                                                      |
| 4     | SC-07, EXC-07, CA-05 y el resto | —                         | NO ejecutados: el control previo bloqueó (tope total)     |

- Los casos que pasaron antes de los últimos cambios (COV-05, EXC-05, CL-04, SC-04, SC-01/03/05, SC-08) no se repitieron con el código final.
- Consumo acumulado (`npm run ai:spend`, test + manual, fallos y reintentos incluidos): USD 0,0752 de 0,10 tras el recorrido en navegador. No se aumentó el presupuesto.

## 2. Validación autenticada en Chrome (cuentas sintéticas, credenciales leídas en memoria)

- Mis documentos (Valeria Solís): carga 201, persistencia tras recarga, visor PDF.js con canvas, descarga y cierre con Esc.
- Asegurado B: listado sin el documento y descarga 404. Gestores A y B: descarga 404 y sin listado.
- SegurIA Asistente: saludo personalizado, sugerencias, respuesta real («Generada con IA», fuentes con página), «Cómo se obtuvo esta respuesta» (modo real, memoria consultada), saludo local («Respuesta local de SegurIA, sin consultar IA»), «Nueva consulta», móvil 390 px sin desborde.
- No verificado: tema oscuro visual, descarga/visor en móvil autenticado, gestor institucional con documento institucional, administrador de plataforma.
- No existe ruta para borrar un documento individual: la eliminación autorizada es la baja de cuenta (RF-17), cubierta por pruebas de integración.

## 3. Almacenamiento privado

- La causa del 503 original no se reprodujo: con la identidad `HP8D3` la escritura funciona. Hipótesis más probable: un backend lanzado por otra cuenta de Windows sin permiso sobre la carpeta. El backend ahora registra el código del sistema y falla al arrancar si no puede escribir. Iniciar siempre el 3001 con `node src/config/start-manual.js` desde la cuenta propietaria.
