# Análisis de póliza: resumen inmediato y confirmación opcional

Fecha: 2026-12-11 · Rama local `Ana`, sin push · Autor: Claude Code · Decisión: ADR 0034, enmienda del 2026-12-11

## Qué cambia para el asegurado

| Antes | Ahora |
|---|---|
| «Pendiente de su revisión» y casilla obligatoria a la vista | El resumen se muestra al terminar la lectura; un aviso y un botón opcional |
| «Intentos: 2 de 3» | No se muestran; solo hay mensaje si se agotan |
| Lista de cláusulas | Informe: datos de la póliza, palabras sencillas, suma máxima y disponible, tabla de beneficios, coaseguro y deducible, copagos, exclusiones, períodos de espera y requisitos |

Confirmar solo habilita que el Asistente y los demás agentes usen los datos. Sigue siendo irreversible, y activar una versión de póliza sigue exigiéndolo.

Si no había autorización de IA al subir, el análisis arranca al autorizar en la pantalla. Cargar o recargar nunca llama al proveedor.

## La inconsistencia corregida

**Causa:** la consulta calculaba el estado a partir de las cláusulas y la confirmación a partir del trabajo de lectura. Tras un reanálisis interrumpido (por ejemplo, al reiniciar el servidor) la pantalla ofrecía confirmar y el servidor respondía «No hay un análisis pendiente de confirmación».

**Arreglo:** una sola función (`analysisStatus`) para ambas. Además:

- La confirmación recibe la cláusula que estaba en pantalla y responde `409 ANALYSIS_CHANGED` si el análisis cambió.
- Un reanálisis sin resultado ya no vacía el resumen anterior.
- Durante un reanálisis, lo confirmado sigue vigente.
- Sin pedir reanálisis, no se vuelve a leer lo que ya tiene resultado.

**Prueba de regresión:** `tests/integration/intelligence.test.js` (reanálisis interrumpido, anterior conservado, confirmación).

## De dónde sale cada dato

Los datos de portada y las columnas se leen del PDF en cada consulta, sin modelo, sin migración y sin guardar nada. El número de póliza se muestra enmascarado. Lo ausente dice «No encontrado en el documento». El saldo disponible no se calcula.

Con `Poliza_Salud_Demo_Vida_Plena.pdf`: los cuatro datos de portada, 56 cláusulas y 13 beneficios con columnas.

## Pruebas

| Comprobación | Resultado |
|---|---|
| Frontend | 667 de 667 (68 suites); tipos y lint correctos |
| Backend unitarias | 1590 de 1592; fallan 2 (ver abajo) |
| Backend integración, sin `agent-evals` | 226 de 276 en `seguria_test`; 49 fallos ya existentes y 1 ajeno |
| Integración del análisis | 33 de 33 |
| Navegador (API simulada con datos del PDF de demostración, 1280 y 320 px) | Sin «Sin confirmar» ni intentos, sin casillas, sin desplazamiento horizontal, foco correcto al confirmar |

**La CI fallaría hoy** por trabajo simultáneo sobre «Mis beneficios», ajeno a este cambio (commits `6f6cff3` y `ba640c8` y edición en curso): cobertura de ramas global 74,65 % (mínimo 75 %), rutas de usos sin clasificar y tabla `benefit_usages` sin anotar en el diccionario. La otra falla unitaria y los 49 de integración ya existían.

No se activó DeepSeek, no se cambió `.env.manual`, no se tocó `seguria_manual` y no hubo push.

## Riesgos de este cambio

1. **El asegurado puede decidir con datos no revisados.** Se muestran sin confirmar. Mitigación: aviso, cita y página en cada dato. Conviene validar la redacción con la guía legal y el profesor.
2. **Confirmar es ahora un clic, sin casilla**, y no se puede deshacer. La evidencia de revisión consciente es más débil.
3. **Casi nadie confirmará si es opcional.** El Asistente, los análisis y la estimación quedarán sin datos para esos asegurados.
4. **«Cita verificada» puede leerse como «cobertura garantizada».** Solo significa que el texto está en esa página.
5. **El lector sin modelo se probó con un formato real.** En otros puede omitir una exclusión o no reconocer la portada, y ahora ese resumen incompleto se ve de inmediato.
6. **Con modelo real** las cláusulas redactadas por el modelo pueden no traer columnas y salir como lista. No se probó.
7. **Lectura larga:** a los 5 minutos se considera interrumpida aunque siga viva; podría confirmarse el resultado anterior o lanzarse otra lectura. Ya existía.
8. **Cada consulta vuelve a leer el PDF**, también al sondear mientras procesa (máximo 30 veces). No hay caché ni límite propio.

## Pendiente

- Reiniciar el backend 3001: el proceso actual arrancó a mitad de estos cambios.
- Probar la subida real en el navegador contra ese backend; solo se probó con API simulada.
