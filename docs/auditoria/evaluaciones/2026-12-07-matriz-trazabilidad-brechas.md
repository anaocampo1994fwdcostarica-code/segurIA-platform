# Matriz de trazabilidad de brechas · 2026-12-07

Consolida, sin duplicar, las brechas de `2026-12-07-evaluacion-academica-fwd.md` (FWD) y
`2026-12-07-evaluacion-funcional-seguria.md` (SEG). Commit base `cee3d53`.

| ID  | Brecha                                                     | Origen    | Módulo / fase    | Riesgo       | Prioridad |
| --- | ---------------------------------------------------------- | --------- | ---------------- | ------------ | --------- |
| B01 | Skill oficial `verificar-avance-proyecto-fwd` no instalada | FWD       | Evaluación       | —            | P0        |
| B02 | Despliegue HTTPS público (Vercel + Render + Supabase)       | FWD, SEG  | Fase 9, M16      | R99          | P1        |
| B03 | `TRUST_PROXY`, rewrites y seeders demo para despliegue     | SEG       | Fase 9           | —            | P1        |
| B04 | Guion y datos de demostración por rol                      | FWD, SEG  | Fase 9           | —            | P1        |
| B05 | Anteproyecto no legible por el evaluador (RF/RNF/HU NV)    | SEG       | Trazabilidad     | —            | P1        |
| B06 | Ponderación funcional no aprobada                           | SEG       | Metodología      | —            | P1        |
| B07 | Webhook de Resend sin recibir eventos                      | SEG       | M12, M16         | R99          | P2        |
| B08 | Publicación de los tres workflows y respaldo de clave n8n   | SEG       | M16, fase 3/5    | R97          | P2        |
| B09 | Pruebas E2E del recorrido principal                        | FWD, SEG  | Fase 9           | —            | P2        |
| B10 | Evaluación sistemática de los agentes con el modelo real   | FWD, SEG  | M05, fase 4.8    | —            | P2        |
| B11 | Auditoría consultable en administración                     | SEG       | M15, fase 8      | R101         | P2        |
| B12 | Saltos de línea del correo en texto (posible defecto)       | SEG       | M12              | R90          | P2        |
| B13 | Validación jurídica/contractual DeepSeek y Resend           | SEG       | Gobernanza       | R43, R89     | P2        |
| B14 | Secreto de automatización en carpeta OneDrive               | SEG       | Seguridad        | R95          | P2        |
| B15 | Correos con token por Resend                                | SEG       | M12              | R43, R89     | P3        |
| B16 | OCR y almacenamiento documental remoto                      | SEG       | M09, fase 2      | —            | P3        |
| B17 | Notificaciones para gestores y administradores              | SEG       | M12              | —            | P3        |
| B18 | Verificación independiente de fuentes de proveedores        | SEG       | M11              | —            | P3        |
| B19 | Derechos del titular completos (exportación, supresión)     | SEG       | M13              | —            | P3        |
