# ADR 0027 · Baja de cuenta y auditoría técnica

- Estado: **Ratificado técnicamente por la responsable el 2026-12-08, solo para datos sintéticos**;
  la política de conservación de datos reales sigue pendiente de validación jurídica · Fecha: 2026-12-07
- Cubre RF-17/HU-17 y RF-25/HU-25 · Sigue `08-arquitectura.md` §9.2 y §11.4
- Modifica el ADR 0017 (las solicitudes no ejecutaban eliminaciones) y precisa el ADR 0023
  (no habrá borrado **automático**: solo lo dispara el titular, y solo con datos sintéticos)

## Decisión: baja de cuenta

`POST /api/auth/account/delete` para los tres roles, con Bearer, cookie de la misma sesión, CSRF,
origen de confianza, contraseña actual y la frase `ELIMINAR MI CUENTA`. Tres fases reanudables:

1. Cuenta a `pending_deletion`; se borran sesiones y tokens; se registra la solicitud.
2. Se eliminan los archivos privados. Si falla, responde 202 y se reanuda al arrancar el
   servidor y cada diez minutos.
3. En una transacción se borran los datos privados y la cuenta se anonimiza (`deleted`).

El aviso final sale después, en texto genérico y sin persistir el destinatario. Una contraseña
errónea responde 403 (no 401) para que el cliente no confunda el fallo con una sesión vencida.
Un disparador (`SG001`) impide que una petición en vuelo escriba datos de una cuenta en baja.
No puede darse de baja la única cuenta `platform_admin` activa.

## Conservación (criterio prudente, sin plazos)

| Se borra | Se conserva | Motivo |
|---|---|---|
| Pólizas, versiones, cláusulas, documentos y archivos privados | Fila de `users` anonimizada | Las claves foráneas de contenido institucional la referencian |
| Trámites, abonos, gastos | `user_consents` | Evidencia de aceptación (HU-01) |
| Conversaciones, resultados y cupo de IA | `privacy_requests` | Registro de la baja (HU-17) |
| Avisos, preferencias, membresías, sesiones y tokens | `audit_logs` | Trazabilidad (HU-25) |
| | Contenido institucional que cargó o verificó | Pertenece a la organización |

No se fija ningún plazo de conservación ni purga. Es **seudonimización dentro de la base**, no una
declaración de anonimización jurídica.

## Decisión: auditoría

Tabla `audit_logs` de solo inserción (privilegios revocados y disparadores contra `UPDATE`, `DELETE`
y `TRUNCATE`). Catálogo cerrado de acciones; actor como referencia sin clave foránea; correlación
generada por el servidor. Sin IP, correo, texto libre, contraseñas, tokens, documentos, prompts ni
datos médicos o financieros. Consulta paginada solo para `platform_admin`.

## Limitaciones

- No cubre copias de respaldo, registros del proveedor de correo ni exportaciones ya descargadas.
- El reintento de bajas pendientes depende de que el servidor esté en ejecución; no hay alerta.
- Si el proceso cae entre el commit y el envío, el aviso no se reintenta.
- El aviso real solo podría salir hacia `EMAIL_TEST_RECIPIENT`; no se ha probado con Resend.
- Algunos eventos de auditoría se escriben sin transacción: un fallo se anota y no interrumpe.
- La reversión de la migración se detiene si ya existe una cuenta eliminada.
