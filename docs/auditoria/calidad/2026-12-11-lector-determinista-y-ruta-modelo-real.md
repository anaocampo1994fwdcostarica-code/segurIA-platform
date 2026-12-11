# Análisis de pólizas: lector sin modelo y ruta con modelo real

Fecha: 2026-12-11 · Rama local `Ana`, sin push · Autor: Claude Code · Decisión: ADR 0037

## Por qué salía mal

El texto llegaba línea a línea, sin celdas, y el simulador solo reconocía líneas que **empezaban** por «Cobertura», «Deducible», «Coaseguro», etc.

## Resultado con `Poliza_Salud_Demo_Vida_Plena.pdf` (sin modelo, en `seguria_test`)

7 de 7 páginas, 56 cláusulas, todas con cita verificada contra su página:

| Apartado | Lo que muestra | Página |
|---|---|---|
| Límites | Suma máxima ₡40 000 000 y límite de cada beneficio | 1, 3, 4 |
| Beneficios | 13 de la tabla y 5 adicionales | 3, 4 |
| Deducible y coaseguro | ₡150 000 / ₡250 000; 10 % / 30 %; tope por evento | 1 |
| Copagos | General, especialista y emergencia | 1 |
| Exclusiones | 13 | 5 |
| Requisitos y plazos | 18 | 4, 6, 7 |

No se leen como condiciones las definiciones ni el «ejemplo de cálculo». «En palabras sencillas» muestra, sin modelo, hasta cuatro datos por pregunta tal como están escritos: **no es una explicación redactada**.

## Pruebas

| Comprobación | Resultado |
|---|---|
| Frontend | 640 de 640; tipos, lint y build correctos |
| Backend unitarias | 1581 de 1583; cobertura 86,28 % (ramas 76,18 %) |
| Backend integración | 241 de 291 |
| Navegador | Subida, análisis y pantalla con el PDF de demostración |

Los 52 fallos de backend son los mismos de antes de este trabajo (informe del 10/12); no hay ninguno nuevo. La revisión encontró seis defectos en otros formatos (entre ellos, una exclusión que podía mostrarse como beneficio); se corrigieron con prueba.

## Ruta con modelo real (preparada, sin activar)

El código calcula las listas y el modelo redacta la explicación con sus citas. Cuando algo no está: «No encontrado en el documento».

### Variables en `backend/.env.manual`

| Variable | Hoy | Para activar |
|---|---|---|
| `LLM_PROVIDER` | `simulated` | `deepseek` |
| `AI_REAL_EXECUTION` | no figura (`off`) | `manual` (nunca `automatic`) |
| `DEEPSEEK_API_KEY` | presente | sin cambio |
| `LLM_MODEL` | `deepseek-flash` | sin cambio |
| `AI_BUDGET_USD` | `0.10` | sin cambio |

Después hay que reiniciar el backend 3001.

### Costo de una corrida con este PDF

Estimación, no medida con el proveedor. Dos llamadas, a las tarifas registradas (USD 0,30 por millón de tokens de entrada y 1,20 de salida).

| Escenario | USD |
|---|---|
| Esperado (≈7 400 tokens de entrada y ≈3 500 de salida) | ≈0,007 |
| Reserva máxima de la llamada principal | 0,0131 |
| Si agota los 6 144 tokens de salida | ≈0,015 |

Quedan **USD 0,021632** del tope de 0,10 (gastado 0,078368): alcanza para una corrida con margen, quizá dos.

### Antes de activar

- **Subir una póliza ya consume:** la pantalla pide el análisis al terminar si hay consentimiento. Confirmar cláusulas no consume en modo `manual`.
- **Tiempo:** el límite es de 60 s. Si el modelo tarda más, el intento falla y puede cobrarse.
- No se ha probado ninguna llamada real con este diseño (`policy-reader.v7`).

## Límites

- Probado con un solo formato real de documento. Con otros, el lector puede omitir información; la pantalla lo advierte.
- La póliza de ASSA no se analizó con este lector.
- La pantalla no se revisó en tamaño móvil.
- Un análisis ya guardado no cambia: hay que pulsar «Volver a analizar» (máximo 3 intentos por documento).

## Confirmación y citas en la pantalla de análisis (mismo día)

La etiqueta «Sin confirmar» se repetía en cada cláusula y las mismas cláusulas aparecían dos o tres veces. La confirmación del titular se mantiene igual en el servidor.

| Antes | Ahora |
|---|---|
| «Sin confirmar» por cláusula | «Cita verificada · página N»; advertencia solo si la cita no se puede verificar |
| Confirmación al final de la lista | Una franja arriba, con casilla y botón únicos; después, «Confirmado por usted» |
| Datos clave, resumen y «Cláusulas encontradas» repetidos | Montos y límites, beneficios, exclusiones, y requisitos y plazos; cada cláusula una vez |

- **Dos conceptos separados:** `quoteVerified` se calcula en cada consulta, buscando la cita en el texto de su página (sin IA ni migración). Si el PDF no se puede leer, ninguna cita figura como verificada. No valida el título, el monto ni la cobertura.
- Se mantienen los avisos: la confirmación no se puede deshacer y un reanálisis exige otra.
- En modo sin modelo, «En palabras sencillas» se oculta cuando solo repite las cláusulas.
- La revisión de código encontró y se corrigió: casilla que seguía marcada ante un análisis distinto, nombres de plan perdidos en títulos largos, listas plegadas antes de confirmar y fallos menores de accesibilidad.

### Pruebas

| Comprobación | Resultado |
|---|---|
| Frontend | 652 de 652 (68 suites); tipos, lint y build correctos |
| Frontend, árbol de trabajo | La corrida incluyó cambios ajenos en curso sobre la pantalla de beneficios, hechos por otro proceso. Ambos trabajos quedaron en el commit `dd200b0`, cuyo mensaje solo menciona beneficios |
| Frontend, formato | 2 archivos ajenos a este cambio sin formato (`UnreadNotifications.tsx`, `InsuredDashboardPage.tsx`) |
| Backend unitarias | 1584 de 1586; cobertura 86,3 % (ramas 76,19 %). Fallan 2 que ya fallaban |
| Backend integración | 239 de 292 en la corrida completa (`seguria_test`); 6 suites fallan |
| Integración, comparación | En 5 de esas suites fallan las mismas 49 pruebas con y sin el cambio. La sexta (`agent-evals`) excede su tiempo límite y no se comparó |
| Integración de análisis | 16 de 16 sobre el código final |
| Navegador (API simulada, 1280 y 320 px) | Sin «Sin confirmar», advertencia solo en la cita no verificada, foco correcto al confirmar, sin desplazamiento horizontal |

### Pendiente

- **Reiniciar el backend 3001 antes de usar la pantalla nueva:** un proceso anterior no envía `quoteVerified` y todas las cláusulas mostrarían la advertencia.
- El servidor confirma lo que esté pendiente, sin comprobar que sea lo que el titular tenía en pantalla (ya ocurría). La pantalla desmarca la casilla al recibir otro análisis, pero no cubre un reanálisis desde otra pestaña sin recargar.
- Cada consulta del análisis vuelve a leer el PDF; no hay caché ni límite propio para esa ruta.
- No se probó la pantalla nueva contra un backend real ni con el PDF de demostración.

No se activó DeepSeek, no se tocó `seguria_manual` y no hubo push.
