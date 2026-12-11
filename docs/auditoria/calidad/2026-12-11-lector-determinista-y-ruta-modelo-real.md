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
