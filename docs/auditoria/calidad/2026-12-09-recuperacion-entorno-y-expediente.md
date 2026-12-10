# SegurIA — recuperación del entorno y verificación del expediente

Fecha: 2026-12-09 (America/Costa_Rica). Rama `Ana` sobre `654eb7e`. Sin commit, push, merge ni cambio de rama.

Sustituye las conclusiones sobre entorno, integración y respaldo de
`2026-12-09-estabilizacion-fase-1.md` y `2026-12-09-cierre-fase-1-2.md`.

## 1. Entorno

| Componente | Estado comprobado | Observación |
|---|---|---|
| PostgreSQL 17 | En ejecución | Servicio de Windows `postgresql-x64-17`, puerto 5432, activo sin reinicios desde las 10:30 |
| Bases | `seguria_test`, `seguria_manual`, `seguria_dev` | Nativas; no usan Docker |
| Docker Desktop | Instalado y detenido | Arranca sin errores. Solo lo usa n8n (`automation/local/`). Se volvió a detener |
| Supabase | Sin CLI ni proyecto local | Solo existe la configuración de un proyecto alojado para la demostración (`.env.demo*`). No se contactó |

La Fase 1.2 informó que no había PostgreSQL escuchando. El servicio no se había detenido: el fallo era de
acceso desde el entorno de ejecución de esa revisión. Es una inferencia a partir del registro de Windows; no
se reprodujo su aislamiento.

Los «timeouts» de la suite amplia no se repitieron: se ejecutó impidiendo la suspensión. El registro muestra
entradas frecuentes en Modern Standby durante el día, causa probable de los anteriores.

## 2. Resultados

| Verificación | Resultado |
|---|---|
| Integración backend | 31 suites, 264 pruebas (línea base al empezar: 247 de 252) |
| Expediente por HTTP (nuevo) | 12 pruebas, dentro de las anteriores |
| Unitarias backend con cobertura | 105 suites, 1462 pruebas; ramas 76,97 % |
| Frontend con cobertura | 64 suites, 608 pruebas |
| Lint, tipos, build | Correctos |
| Formato | Correcto en lo versionable; solo avisa `evals/.gasto-real.json`, ignorado por Git y no modificado |

Proceso de pruebas: `AI_REAL_EXECUTION=off`, `RECOVERY_LIMIT=3`, proveedor simulado, sin clave ni libro de
gasto. `agent-real-consumption.test.js` fija `manual` con clave falsa, red interceptada y presupuesto
simulado. No hubo llamadas reales.

## 3. Defectos corregidos, con prueba de regresión

1. Generar el PDF consolidado respondía 500 siempre (`createdAt` sin valor).
2. Imágenes giradas o con orientación EXIF quedaban fuera de la hoja o al revés.
3. JPEG pequeños fallaban de forma intermitente.
4. Formularios rellenados y sellos desaparecían del consolidado.
5. Un PNG fabricado saltaba el límite de píxeles.
6. Documentos retirados volvían a entrar tras recargar; se perdía el orden.
7. Un reintento de generación con cambios anunciaba éxito sin generar nada.
8. La carga podía quedar bloqueada si el catálogo tardaba o fallaba.
9. Posible bloqueo del pool de conexiones al subir o clasificar.
10. Categorías y mensajes con codificación rota (`reclamaciÃ³n`). Migración nueva `20261219000002`.
11. Diccionario de datos y verificación de Supabase sin la tabla del expediente.

## 4. Defectos conocidos sin corregir

| Severidad | Defecto |
|---|---|
| Media | La composición no limita bytes ni memoria totales (hasta 200 documentos) |
| Media | El consolidado no puede superar 15 MB (restricción de la tabla `documents`) |
| Media | Cada trámite de la lista carga su expediente aunque esté cerrado; riesgo de 429 con muchos |
| Media | Tiempo límite de 10 s en carga y generación; un corte puede duplicar originales |
| Media | Un campo de formulario con caracteres fuera de WinAnsi y sin apariencia impide componer ese PDF |
| Media | La categoría ofrecida puede ser de otra aseguradora |
| Media | Ya no se puede adjuntar un documento existente desde la interfaz (decidir si se restaura) |
| Media | Una explicación descartada por el validador podría mostrarse como «Actualizado» (deducido, sin reproducir) |
| Baja | «Sustituir» no es atómico; la reinclusión de documentos o páginas retiradas no se conserva sin generar |

## 5. Cobertura anterior (17 escenarios)

16 recuperados y adaptados en `frontend/tests/claims-finance-pages.test.tsx`. Pendiente: adjuntar un
documento existente (la acción ya no existe en la interfaz). Se descartaron como obsoletas las acciones
`askClaimAssistant`, `checkClaimDocuments` y el rótulo «DeepSeek real».

## 6. Migración `20261219000001`

Intacta. Los identificadores del proyecto son una secuencia que va por delante del calendario desde
`20261210`. Regla práctica: toda migración nueva debe ordenarse después de la última existente (hoy
`20261219000002`), no según la fecha real; de lo contrario, una base nueva las ejecutaría en otro orden que
las actuales.

## 7. Estado de las bases persistentes

| Base | Pendiente | Efecto mientras no se aplique |
|---|---|---|
| `seguria_manual` | `20261219000002` | Categorías con texto roto |
| `seguria_dev` | `20261219000001` y `000002` | El expediente falla en el backend del puerto 3000 |

El backend del puerto 3001 sigue ejecutando el código anterior: hay que reiniciarlo antes de validar.

## 8. Respaldo

El ZIP de la Fase 1.1 guardó los archivos nuevos sin carpetas y no permite reconstruir el árbol. Se creó
`%LOCALAPPDATA%\SegurIA\backups\repo-*` (historial, patch binario y archivos nuevos con sus rutas),
verificado restaurándolo en un clon limpio.

## 9. Validación visual pendiente

Preparación (en `backend/`, con el 3001 detenido):

```powershell
node scripts/protected-backup.js
npm run db:manual:migrate
node src/config/start-manual.js
```

Frontend: `http://localhost:5173` (`npx vite --mode manual --port 5173` en `frontend/`).

Credenciales sintéticas, copiadas al portapapeles sin mostrarse (cuenta de Windows propietaria):

```powershell
powershell -File backend\scripts\manual-fixture-credentials.ps1 -Action copy -Email asegurado.a@example.test
```

Ruta: `/asegurado/reembolsos`. Usar solo archivos sintéticos.

| Acción | Resultado esperado |
|---|---|
| Subir un PDF de dos páginas y un PNG o JPG | Aparecen con categoría legible y descarga del original |
| Subir una foto vertical de móvil sin contenido personal | En la vista previa se ve derecha y completa |
| Girar una imagen 90°, 180° y 270° | Sigue centrada dentro de la hoja, en sentido horario |
| Subir un formulario PDF rellenado | Lo rellenado se ve en la vista previa |
| Reordenar, excluir una página y generar | Versión 1 con ese orden; descarga válida |
| Retirar un documento y recargar | Sigue excluido |
| Cambiar algo y generar otra vez | Versión 2; la 1 se conserva |
| Entrar con `asegurado.b@example.test` | No ve el trámite ni sus documentos |
| Repetir a 390×844 px | Sin desbordamiento horizontal; controles utilizables |

## 10. Estado de la Fase 1

Verificada de forma automatizada. No cerrada: faltan la validación visual, consolidar en Git y decidir los
pendientes de la sección 4.

Antes de empezar la implementación de los ocho agentes: checkpoint aprobado y CI en verde sobre él,
validación visual aprobada, migraciones aplicadas en `manual` y `dev`, y autorización expresa y con tope de
gasto para cualquier llamada real al proveedor.
