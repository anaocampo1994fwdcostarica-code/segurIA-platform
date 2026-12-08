# Resumen ejecutivo comparativo · 2026-12-07 (definitivo)

Rama `Ana` · HEAD `a18912d` · CI #67 aprobada (verificada en la API pública de GitHub Actions) · pruebas reejecutadas hoy.

> **Línea base** anterior a las correcciones del plan de cierre. Los resultados posteriores se
> registran aparte; estas cifras no se reescriben.

## Resultados

| Indicador | Informe anterior (`cee3d53`) | Definitivo (`a18912d`) |
|---|---|---|
| Avance del código FWD | No calculado | **67,9 / 90 = 75,4 %** |
| Avance total FWD | No calculado | **76,4 / 100** |
| Avance de HU SegurIA | No calculado | **81,4 %** (36 HU, NV = 0) |
| Cobertura de RF (nivel ≥ 4) | NV | **31 / 36** |
| RNF | NV | 7 cumplen · 6 parciales · 1 no cumple |
| Aptitud | — | **APTA** (sin críticos de seguridad) |

Los porcentajes son avances estimados, **no calificaciones**. El de HU no equivale al cumplimiento
integral del anteproyecto.

## Pruebas (una ronda consolidada, aislada)

Aislamiento confirmado: `seguria_test` en 127.0.0.1 con roles `seguria_test_*`, guarda de identidad
(`current_database` y marcador), DeepSeek eliminado y proveedor `simulated`, correo `disabled`, sin
variables heredadas; sin tocar Supabase, `seguria_dev` ni `seguria_manual`.

| Suite | Resultado | Cobertura |
|---|---|---|
| Backend (unit + integración) | 1 053 aprobadas · **1 fallida** (tiempo > 5 s, `email-verification.test.js:140`) · 0 omitidas · 88 suites | 94,9 % sentencias · 88,3 % ramas |
| Backend lint y formato | Correctos | — |
| Frontend | 330/330 · 35 suites · 0 omitidas | 90,9 % sentencias · 83 % ramas |
| Frontend lint, formato, typecheck, build | Correctos | — |

## Hallazgos críticos

Ninguno de seguridad. Brechas de mayor impacto:

1. **RF-17 baja de cuenta:** solo registra la solicitud; faltan reautenticación, anonimización y aviso final.
2. **RF-25 auditoría:** inexistente.
3. **Base de datos:** sin `roles`/`user_roles`; DER desactualizado; diccionario parcial.
4. **GitHub:** sin `develop`, `feature/*`, `fix/*`; `main` 60 commits atrás.
5. **IA bloqueada en demo/producción** (`env.js:188-193`): decisión pendiente para el despliegue.

Agentes: 5 IA real, 3 cosméticos (CostAdvisor, DocumentCheck, FinancialInsights, por diseño).
Resend: aceptación registrada y entrega sintética confirmada; webhook sin eventos. n8n: 3 workflows en
local, inactivos.

## Imprescindible antes del 9 de diciembre

1. Completar la baja (C01) y la auditoría mínima (C02).
2. Decidir y ejecutar `roles`/`user_roles` o ADR (C03); actualizar DER y diccionario (C04).
3. Corregir la prueba con tiempo excedido (C06).
4. Ramas `develop`/`feature/*` y PR hacia `main`, con autorización (C05).
5. Guion de demostración por rol (C08) y decisión sobre el anteproyecto en el repositorio (C07).

El despliegue (15–16/12) **no** se clasifica como bloqueante del segundo avance.

## Documentos

| Documento | Contenido |
|---|---|
| [01 Evaluación académica FWD](2026-12-07-definitiva-01-evaluacion-academica-fwd.md) | Puntuación por área, evidencia, aviso |
| [02 Evaluación funcional SegurIA](2026-12-07-definitiva-02-evaluacion-funcional-seguria.md) | HU, módulos, fases, agentes, workflows |
| [03 Matriz de trazabilidad](2026-12-07-definitiva-03-matriz-trazabilidad.md) | 36 HU/RF y 14 RNF |
| [04 Matriz de brechas](2026-12-07-definitiva-04-matriz-brechas.md) | C01–C22 y destino de B01–B19 |
| [05 Plan acelerado](2026-12-07-definitiva-05-plan-cierre-acelerado.md) | P1–P3, bloques, decisiones |
