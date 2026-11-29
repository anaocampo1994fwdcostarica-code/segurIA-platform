# Auditoría npm posterior a Swagger UI — 2026-11-29

## Procedencia

Ejecutada en `backend` después de instalar exclusivamente
`swagger-ui-express@5.0.1`, con `SCARF_ANALYTICS=false`. No se ejecutaron
`npm audit fix`, `npm update`, overrides ni downgrades.

## Árbol incorporado

```text
swagger-ui-express@5.0.1
└── swagger-ui-dist@5.36.0
    └── @scarf/scarf@1.4.0
```

`swagger-ui-express` se incorporó como dependencia de producción exacta. La
telemetría de Scarf quedó deshabilitada mediante `scarfSettings.enabled=false`
en `package.json` y `SCARF_ANALYTICS=false` durante la instalación. La fuente
oficial de este mecanismo es la documentación de Scarf.

Fuente consultada: https://docs.scarf.sh/package-analytics/

## Resultados reales

| Proyecto | Auditoría completa | `--omit=dev` |
|---|---:|---:|
| Backend después de Swagger UI | 23 moderadas; 0 bajas/altas/críticas | 2 moderadas; 0 bajas/altas/críticas |
| Frontend | Se conserva evidencia anterior: 18 moderadas | Se conserva evidencia anterior: 0 |

Las vulnerabilidades permanecen en las cadenas previamente conocidas: `glob`,
`minimatch` y `uuid`. La nueva dependencia de Swagger UI no añadió una alerta
alta o crítica ni cambió el conteo reportado. `uuid` continúa asociado
transitivamente a Sequelize en producción; el riesgo residual se mantiene.

## Decisión

Se mantienen las versiones actuales. No se aplican correcciones automáticas,
porque las alternativas sugeridas por npm implican cambios mayores o degradar
Sequelize/Sequelize CLI. La revisión de `uuid` sigue siendo obligatoria antes
de datos reales.
