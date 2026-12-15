# Alineación estratégica de SegurIA · 2026-12-11

## Cambios

- Se documentó el autoservicio del asegurado como propósito principal, con modelo B2C y proyección B2B2C mediante consulta institucional agregada.
- Se aclaró la relación entre los 12 módulos base del anteproyecto y M13–M16 de la implementación (privacidad transversal, portal institucional, administración e integraciones).
- Se conservaron los tres perfiles y los cinco ramos; se documentó la interacción directa/guiada y el procesamiento interno de los ocho agentes, compatible con ADR 0038.
- Se dejó OCR para una versión futura, conforme a la respuesta de la responsable y ADR 0013. No se modificó código ni configuración.
- Se precisó que los hitos de despliegue de cronogramas antiguos eran metas previstas, no evidencia de despliegue. README conserva el estado local/no desplegado.

## Verificación

- `git diff --check`: sin errores de whitespace.
- No se ejecutaron pruebas, lint ni build: el cambio es documental.
- No se modificó el PDF original del anteproyecto.

## No verificado / pendiente

- Aprobación académica de la propuesta de RF/HU y del marco funcional.
- Validación del alcance contra el PDF original completo: la copia fuente no está incorporada al repositorio; se contrastó con la extracción disponible y la recomendación recibida.
- No se revalidó el funcionamiento de módulos ni se hizo una demostración de navegador en esta fase.
- OCR queda fuera de la versión actual y requiere una decisión y estimación propias si se programa para una versión posterior.
