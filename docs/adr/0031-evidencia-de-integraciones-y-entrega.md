# ADR 0031 · Evidencia de integraciones, estado de entrega y perfil propio

- Estado: Aceptado para datos sintéticos · Fecha: 2026-12-08
- Alcance: RF-26/HU-26, RF-14/HU-14 y RF-15/HU-15

## Integraciones (RF-26)

- Tabla `integration_logs` (entidad prevista en el anteproyecto): servicio, operación, modo,
  resultado, código saneado, correlación y fecha. Sin usuarios, destinatarios, contenido, enlaces ni
  tokens. La aplicación no la modifica; se purga a los 90 días.
- El estado se deriva de la configuración y de la **última ejecución real**: `disabled`, `simulated`,
  `no_evidence`, `operational`, `error` o `unknown`. Una variable de entorno nunca basta para decir
  «operativo» y consultar el estado no llama a ningún proveedor.
- `success` en correo significa aceptado por el proveedor, no entregado. `blocked` indica que no hubo
  salida (apagado, sin presupuesto, destinatario no autorizado, repetición).
- Límite: el estado no detecta una caída hasta la siguiente ejecución. n8n aparece solo cuando llega
  al backend, y el registro no distingue n8n del script de disparo manual.

## Entrega de avisos (RF-14)

El titular ve el estado del correo gemelo de cada aviso: pendiente, aceptado, entregado, fallido, no
enviado (con motivo) o desconocido. «Entregado» solo llega por el webhook firmado, que sigue
deshabilitado; hoy se valida con eventos sintéticos.

## Perfil (RF-15)

Los tres roles actualizan su nombre en `/api/account/profile`. Es el único dato personal no
contractual del modelo: el correo es la credencial (exigiría nueva verificación, fuera del alcance)
y rol y organización solo los asigna la administración.
