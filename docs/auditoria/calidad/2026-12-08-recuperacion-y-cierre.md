# Evidencia · Recuperación y cierre técnico · 2026-12-08

Proveedor **simulado** en todo. No se consultó DeepSeek ni Resend, no se leyeron claves de API y no se
desplegó nada. Solo datos sintéticos. Resultados locales salvo que se indique CI.

## Punto de partida

`Ana` en `5456c44` (igual a `origin/Ana`) con cambios de backend sin confirmar, que se revisaron,
corrigieron e integraron.

## Defectos corregidos sobre los cambios pendientes

| Defecto | Corrección |
| --- | --- |
| El detector de pago garantizado rechazaba estimaciones normales y dejaba pasar «Garantíceme…» | Solo reconoce la exigencia; regresiones en ambos sentidos |
| El detector de divulgación bloqueaba preguntas de responsabilidad civil | Exige verbo de extracción y datos «de» terceros |
| La advertencia de no garantizar se perdía al delegar | Se añade a la respuesta final |
| `settleCost` omitía la barrera si faltaba `run.shared` | Sin tolerancia: es un defecto del motor y falla |
| Una pregunta general de exclusiones quedaba sin respuesta en el simulador | La categoría cuenta si no hay otro tema |
| La ejecución sin llamada se exportaba como `live` | Se registra y exporta como sin llamada |
| El gasto real podía perderse si el evaluador moría | Anotación pesimista del tope |

`settleCost` solo da forma a la respuesta: reservas, reconciliación y topes viven en `meter.js` y
`budget.service.js` y no cambiaron.

## Fallos de integración heredados

- **Tiempo agotado administrativo:** reproducido una vez (`authorization-admin.test.js`) con el equipo
  en Modern Standby de 18:51:39 a 18:53:01 según el registro de Windows; la prueba admite 60 s. Con la
  pantalla retenida, la suite completa pasó. No se cambiaron tiempos límite.
- **Rotación de refresh tokens:** no se reprodujo en tres ejecuciones completas en serie. Los registros
  de las pruebas que fallaron no se conservaron: atribuirlo a dos suites simultáneas sobre
  `seguria_test` es una inferencia. No se tocó el código de sesiones.

## Verificaciones finales

| Verificación | Resultado |
| --- | --- |
| Backend unitarias (metodología de CI) | 85 suites, 1215/1215 |
| Cobertura backend solo con unitarias | sentencias 87,67 %, ramas 79,18 %, funciones 83,79 %, líneas 88,93 % |
| Backend integración en `seguria_test` | 25 suites, 187/187; después se añadió una prueba y su archivo pasó 16/16 |
| Lint, formato y `git diff --check` | sin hallazgos |
| Evaluación simulada | 64/64; abstención 12/12 |
| Frontend | sin cambios: evidencia de `5456c44` (45 suites, 452 pruebas, líneas 93,25 %) |
| Aviso | paquete JS del frontend por encima de 500 kB: mejora posterior |

## Entorno local

- Migraciones 32/32 en `seguria_dev`, `seguria_manual` y `seguria_test`.
- Respaldos cifrados previos a la migración (`20261208201032-dev-pre-migration` y
  `20261208201337-manual-pre-migration`): descifrados en memoria, 1/1 y 9/9 entradas íntegras. No se
  probó su restauración en este cierre.
- Cinco cuentas sintéticas activas, verificadas y con su rol; cinco entradas en Credential Manager.
- Manual: `LLM_PROVIDER=simulated`, correo y captura desactivados; ningún workflow de n8n activo.

## Navegador (Chrome automatizado, no es validación manual)

- Cinco cuentas: inicio de sesión, panel del rol, menú, módulos del menú, Mi cuenta, regreso, inicio
  público, «Ir a mi panel», recarga, rechazo de rutas de otros roles y cierre de sesión. Se completaron
  entre dos pasadas: la segunda chocó con el límite de recargas (R131).
- «Cómo se obtuvo esta respuesta» (asegurado A): agentes, memoria, fuentes, modo simulado, cierre y
  herramientas en una respuesta con cita; «Sin llamada a un modelo de IA» y «Se abstuvo» ante datos
  ajenos. Sin desbordamiento horizontal a 390, 768 y 1280 px y grupo con nombre accesible. No se
  probaron errores del proveedor ni lector de pantalla. Quedaron conversaciones sintéticas nuevas.

## Pendiente

Comprobación manual de la responsable, validación real con DeepSeek (21 casos, tope propuesto
USD 0,25, **sin autorizar**), despliegue del 15 o 16 de diciembre.
