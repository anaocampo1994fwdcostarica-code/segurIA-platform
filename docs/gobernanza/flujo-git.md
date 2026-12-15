# Flujo de trabajo con Git (C05)

Adoptado el 2026-12-08 según el enunciado FWD (§12) y el anteproyecto: `main`, `develop`,
`feature/*` y `fix/*` con pull requests.

## Ramas

| Rama | Propósito | Cómo recibe cambios |
| ---- | --------- | ------------------- |
| `main` | Versión estable y presentable | Solo PR desde `develop`, revisado y con CI en verde |
| `develop` | Integración | PR desde `feature/*` o `fix/*` con CI en verde |
| `feature/*`, `fix/*` | Un cambio real cada una | Commits Conventional Commits en español |
| `Ana` | Rama de trabajo para cambios agrupados | Commits propios; *fast-forward* desde `develop` tras integrar |

El historial anterior al 2026-12-08 se desarrolló en `Ana` y llegó a `main` en dos PR. No se
reescribe ni se fabrica actividad retroactiva.

## Flujo simplificado (desde el 2026-12-08)

Los cambios se agrupan por avance y se integran `Ana` → `develop` → `main` mediante pull requests.
`feature/*` y `fix/*` se usan cuando un cambio conviene revisarlo por separado. No se fragmenta cada
avance ni se crean commits documentales sueltos.

## Ciclo de una rama `feature/*` o `fix/*`

```powershell
git fetch origin
git switch develop; git merge --ff-only origin/develop
git switch -c fix/descripcion-corta
# ... cambios y pruebas ...
git add <rutas concretas>      # nunca `git add .`
git diff --cached
git commit
git push -u origin fix/descripcion-corta
```

En GitHub: *Pull requests → New pull request*, **base** `develop`, **compare** la rama. Descripción
con qué cambia, por qué, evidencia de pruebas y riesgos. Esperar la CI y usar **Create a merge
commit** (no *squash* ni *rebase*, para conservar los commits).

Cuando una rama parte de otra aún sin integrar, los PR se crean y fusionan en ese orden.

Para actualizar `main`: PR **base** `main`, **compare** `develop`. Después, sincronizar `Ana`:

```powershell
git fetch origin
git switch Ana
git merge --ff-only origin/develop
git push origin Ana
```

Si `--ff-only` falla, detenerse: revisar la divergencia antes de decidir.

## Excepciones autorizadas

| Fecha | Excepción | Motivo |
|---|---|---|
| 2026-12-14 | Push directo a `develop`: *fast-forward* sin contenido nuevo (`658e0fa` → `295092d`), autorizado por la responsable | Reconciliar `develop` con el merge del PR #9 en `main` |

La excepción no autoriza otros push directos.

## Prohibido

`push --force`, `reset --hard` sobre trabajo publicado, reescritura de historial, borrar ramas sin
autorización, commits directos en `main` y versionar secretos, `.env`, respaldos o datos reales.

## CI

`.github/workflows/ci.yml` se ejecuta en cada push a `main`, `develop`, `Ana`, `feature/**` y
`fix/**`, y en los PR hacia `main`, `develop` y `Ana`. No despliega.

La protección de ramas de GitHub no está activada; se recomienda exigir PR y CI en `main`.
