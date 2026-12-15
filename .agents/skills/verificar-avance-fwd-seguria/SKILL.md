---
name: verificar-avance-fwd-seguria
description: Aplica al repositorio SegurIA la revisión oficial FWD del profesor, sin cambiar sus criterios ni pesos, indicando dónde buscar la evidencia en este proyecto. Úsala para medir el avance técnico FWD de SegurIA. No evalúa los RF, RNF e HU propios (para eso está verificar-avance-seguria).
---

# Revisión FWD aplicada a SegurIA

Adaptación propia de SegurIA. **No es la skill oficial del profesor.**

## Regla principal

1. Lee completo `.claude/skills/verificar-avance-proyecto-fwd/original-profesor.txt` (SHA-256 `00cadb0af0ee1cbc619ba909457def48ef0b0c0badf10f30f420a883f4bc4c6c`). Si falta o el hash no coincide, detente e infórmalo.
2. Aplica sus reglas, pasos, severidades, pesos, topes, formato de informe y aviso final **tal cual**.
3. Esta adaptación solo dice dónde buscar. Si algo aquí contradice el original, **manda el original**.
4. En el informe declara que se usó esta adaptación.

## Dónde buscar (son pistas, no evidencia de cumplimiento)

Verifica siempre en el código y busca también fuera de estas rutas.

| Paso del original | Ubicación en SegurIA |
|---|---|
| 0 · Ramas | `git branch -a`; la rama de trabajo es `Ana` (comprobar cuál es la más avanzada) |
| 1 · Seguridad | `backend/src/{config,middlewares,shared,routes,modules}`, `backend/src/app.js`, `.gitignore`, plantillas `*.example` |
| 2 · Funcionalidad | `frontend/src/{services,pages,routes,data}` frente a `backend/src/routes` y las rutas de cada módulo |
| 3.1–3.2 · Arquitectura | Backend organizado por dominio en `backend/src/modules/`; comprobar qué capas pide el original y cuáles existen |
| 3.3 · Base de datos | `backend/src/database/{migrations,seeders,models.js}`, `docs/arquitectura/` |
| 3.4 · Agentes | `backend/src/modules/insurance-intelligence/` (incluye `agents/`) y otros módulos que invoquen el modelo |
| 3.5 · APIs externas | Clientes de DeepSeek y Resend en `backend/src/`; comprobar si están desactivados por defecto |
| 3.6 · n8n | `automation/n8n-workflows/` y las rutas del backend que llaman |
| 3.7 · Pruebas | `backend/tests/`, `frontend/tests/`, ambos `package.json`, `.github/workflows/ci.yml` |
| 3.8 · Gobernanza | Páginas públicas y privadas del frontend, `backend/src/modules/identity-access/` |
| 4 · GitHub | `git log`, `git shortlog`, README |
| 5 · Documentación | `docs/`; el anteproyecto está en `docs/anteproyecto/` (local, fuera de Git: decirlo) |

## Atención especial (sin presumir el resultado)

- Baja de cuenta completa (3.8): reautenticación, eliminación o anonimización, notificación real y registro.
- Clasificar cada agente como IA real, cosmética o sin IA leyendo el código, no su documentación.
- Ramas `develop`, `feature/*`, `fix/*` y pull requests (Paso 4).
- La falta de OCR no es una brecha: el anteproyecto no lo promete.

## Límites en este proyecto

- Nunca abrir `backend/.env*` ni `frontend/.env*` reales; solo plantillas `*.example`. Excluirlos de toda búsqueda y transmitirlo a los subagentes.
- Sin permiso expreso en la conversación, no ejecutar pruebas ni código: indicar "pruebas no ejecutadas" y citar los resultados registrados de CI como lo que son.
- No consumir DeepSeek ni Resend, no tocar bases de datos y no desplegar.
- Despliegue previsto: 15 o 16 de diciembre de 2026. Reportar lo no desplegado como no verificado en producción.
- El informe se entrega en la conversación. Guardarlo en `docs/auditoria/evaluaciones/` requiere autorización.

## Cálculo (interpretación aprobada por la responsable, 2026-12-07)

El original pide reportar el avance del código (Pasos 1 a 4) y el total, pero no dice cómo reescalar el primero. Interpretación aprobada, que no modifica las instrucciones del profesor:

- Puntos de código = suma ponderada de las áreas de los Pasos 1 a 4, **sobre 90**. Reportarlos.
- Avance del código = puntos de código / 90 × 100.
- Avance total = puntos de código + puntos del Paso 5, **sobre 100**.

Declarar en el informe que esta forma de cálculo es una interpretación de SegurIA.
