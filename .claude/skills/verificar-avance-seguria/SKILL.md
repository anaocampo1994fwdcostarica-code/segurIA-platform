---
name: verificar-avance-seguria
description: Evalúa en modo solo lectura el avance de SegurIA frente a su anteproyecto y alcance vigente (16 módulos, RF, RNF, HU, agentes de IA, workflows n8n, fases y cronograma), con evidencia de código, pruebas, Git y CI. Úsala cuando se pida verificar el avance funcional de SegurIA, el cumplimiento del anteproyecto, el avance por módulo o fase, o las prioridades para la entrega. Complementa, y nunca sustituye, la skill oficial del profesor verificar-avance-proyecto-fwd.
---

# Verificar avance de SegurIA (complementaria)

Skill propia de SegurIA. **No es la skill oficial FWD** ni modifica sus criterios, pesos, reglas, penalizaciones ni aviso de alcance. Los porcentajes FWD (técnico y total) se obtienen solo con `verificar-avance-proyecto-fwd`; si esa skill no está instalada, se informa y **no se calculan ni se reconstruyen de memoria**.

## Reglas obligatorias (solo lectura)

- No modificar código, documentación, bases de datos ni configuración. No ejecutar migraciones, seeders, `npm install`, staging, commit, push, stash ni cambios de rama.
- No ejecutar código del repositorio (pruebas, servidores, scripts) sin autorización expresa en la conversación. Sin autorización, usar como evidencia de pruebas solo resultados ya registrados (CI, documentación con fecha y commit) e indicarlo.
- No leer ni mostrar `.env` reales, secretos, contraseñas, tokens ni datos personales. Excluir `backend/.env*` (salvo `*.example`) de cualquier búsqueda.
- No inventar requerimientos, módulos, agentes ni workflows: tomarlos solo de las fuentes. Si una fuente no está disponible, decirlo y marcar el elemento como "no verificable".
- No confundir documentación, mockups, rutas vacías, archivos sin uso o pruebas simuladas con funcionalidad implementada.
- No contabilizar Supabase como integrado sin evidencia de conexión y persistencia remota verificadas.
- El informe se entrega en la conversación. Guardarlo en `docs/auditoria/avance-academico/` es una acción separada que requiere autorización.

## Fuentes (consultar selectivamente y citar)

1. Anteproyecto vigente: `docs/anteproyecto/` (referencia local no versionada; puede no existir en otros clones).
2. RF, RNF, HU y criterios de aceptación, según aparezcan en el anteproyecto y en `docs/arquitectura/`.
3. Plan de implementación y cronograma: `docs/arquitectura/10-plan-implementacion.md` y documentos de `docs/arquitectura/`.
4. ADR: `docs/adr/`. Modelo y diccionario de datos: `docs/arquitectura/`.
5. Libro de marca y mockups: `docs/marca/`, `docs/mockups/` (incluye `matriz-trazabilidad.md` e `inventario-mockups.md`), solo como referencia visual.
6. Registro de riesgos: `docs/gobernanza/registro-de-riesgos.md`.
7. Código real: `backend/src/`, `frontend/src/`; pruebas: `backend/tests/`, `frontend/tests/`.
8. Git: `git log`, `git status`, `git branch -a`, `git log origin/main..origin/Ana`; CI: `.github/workflows/` y, si `gh` está disponible y autenticado, `gh run list --branch Ana`.

## Contexto tecnológico

Arquitectura seleccionada: React + TypeScript + Vite; Node.js + Express; Sequelize; PostgreSQL local (desarrollo, pruebas, validación manual); Supabase como PostgreSQL remoto de demostración; autenticación propia (bcrypt, JWT, sesiones persistentes, refresh tokens, CSRF); Resend; n8n; agentes de IA; GitHub Actions; rama de desarrollo `Ana`.

Para cada tecnología, clasificar: **seleccionada** (decidida en ADR/plan), **preparada** (código o configuración sin uso real), **integrada** (en uso por el código con pruebas) o **verificada en entorno real** (con evidencia de ejecución real).

## Escala de estado (por RF, HU, módulo, agente y workflow)

| Nivel | Estado | Evidencia mínima |
|---|---|---|
| 0 | No iniciado | Sin documentación ni código |
| 1 | Solo documentado | Requisito, ADR, mockup o plan, sin código |
| 2 | En desarrollo | Código parcial o no conectado (rutas vacías, componentes sin backend) |
| 3 | Implementado parcialmente | Parte de los criterios de aceptación funcionan de extremo a extremo |
| 4 | Implementado | Todos los criterios de aceptación implementados de extremo a extremo |
| 5 | Probado automáticamente | Nivel 4 + pruebas automatizadas que cubren los criterios y pasan (evidencia registrada) |
| 6 | Validado funcionalmente | Nivel 5 + validación manual real documentada por la responsable |
| 7 | Desplegado y verificado | Nivel 6 + funcionando en el entorno remoto con evidencia |

Reglas: un nivel solo se asigna con su evidencia y la de los anteriores; ante duda se asigna el nivel inferior y se explica.

## Metodología de ponderación funcional — APROBADA por la responsable (2026-12-07)

1. **Unidad de evaluación:** una por HU; 36 unidades de igual peso.
2. **Criterios:** evaluar todos los criterios de aceptación de cada HU, incluida su cláusula de seguridad. El nivel de la HU no puede superar lo que cumplan todos ellos según la escala.
3. **Valor por nivel (escala 0–7):** 0 → 0; 1 → 0,05; 2 → 0,20; 3 → 0,50; 4 → 0,75; 5 → 0,85; 6 → 0,95; 7 → 1,00.
4. **Matriz HU → RF → módulo principal:** usar `docs/anteproyecto/SegurIA_preparacion_evaluacion.md`, con la justificación de cada correspondencia. Cada HU puntúa en un solo módulo.
5. **Módulos secundarios:** se registran, sin sumar puntuación.
6. **No verificables (NV):** valen 0, y se informan aparte de los no implementados (nivel 0), con su conteo.
7. **Seguridad:** con un hallazgo crítico de seguridad abierto la entrega es **NO APTA**, sea cual sea el porcentaje.
8. **RNF:** los 14 se evalúan por separado (cumple / parcial / no cumple / no verificable, con evidencia).
9. **RF:** informar la cobertura de los 36 mediante trazabilidad y, cuando corresponda, evidencia directa.
10. **Agentes y workflows:** evaluar individualmente los ocho agentes y los tres workflows, sin sumarlos otra vez al porcentaje de HU.
11. **Dos conclusiones distintas:** porcentaje de avance de HU y cumplimiento integral del anteproyecto (RF, RNF, agentes, workflows y demás compromisos). El primero no sustituye al segundo.
12. **Nivel 7:** reservado a funcionalidades desplegadas y validadas.

**Fórmulas:** avance de HU = (suma de los 36 valores) / 36. Avance de un módulo = media de las HU que lo tienen como principal. El avance de HU equivale a la media de los módulos ponderada por su número de HU.

**Fases y cronograma:** avance de cada una de las diez fases = media de las HU asignadas a esa fase en el plan, declarando la asignación; desviación = lo previsto para la fecha frente a su estado real.

Mostrar siempre la fórmula, las unidades contadas y los NV.

## Alcance funcional a evaluar

Módulos (confirmar nombres y contenido contra el anteproyecto antes de evaluar):

M01 Dashboard inteligente · M02 Mis seguros y pólizas · M03 SegurIA Intelligence · M04 SegurIA Copilot · M05 Agentes IA · M06 SegurIA Asistencia · M07 Control de reembolsos e indemnizaciones · M08 SegurIA Finance · M09 Gestión documental · M10 SegurIA Knowledge · M11 Red de proveedores y contactos · M12 Notificaciones · M13 Seguridad y privacidad · M14 SegurIA Business · M15 Administración del sistema · M16 Integraciones y automatizaciones.

Agentes de IA (8) y workflows n8n (3): obtener la lista exacta del anteproyecto y del alcance vigente; no completarla si falta.

## Procedimiento

1. Registrar fecha, rama, `HEAD`, divergencia con `origin/Ana` y `origin/main`, y si hay cambios sin commit (listar sin leer secretos).
2. Tomar RF, RNF y HU de `docs/anteproyecto/SegurIA_RF_RNF_HU_extraccion.md` y confirmar módulos, agentes, workflows, fases y fechas.
3. Para cada unidad, buscar evidencia en código, pruebas, documentación de validación, Git y CI; asignar nivel con cita (`archivo:línea`, commit o run de CI).
4. Calcular con la metodología aprobada.
5. Redactar el informe.

## Formato del informe

Encabezado: fecha, rama, commit evaluado, estado de cambios locales, metodología usada (aprobada el 2026-12-07), y aptitud de la entrega (apta / no apta).

1. Porcentaje técnico del código según FWD — solo desde la skill oficial; si no está disponible, "no calculado".
2. Porcentaje total según FWD — ídem.
3. Porcentaje funcional de SegurIA (metodología, evidencia, limitaciones).
4. Cumplimiento de RF, RNF e HU (tabla con nivel y evidencia).
5. Avance por módulo (M01–M16).
6. Avance por fase.
7. Estado de integraciones (PostgreSQL local, Supabase, Resend, n8n, agentes IA, GitHub Actions; seleccionada / preparada / integrada / verificada).
8. Preparación para despliegue.
9. Desviación respecto al cronograma.
10. Prioridades para la entrega del 9 de diciembre de 2026.

Distinguir siempre: cambios locales sin commit · publicados en `Ana` · incorporados a `main`. Cada porcentaje indica metodología, evidencia y limitaciones.
