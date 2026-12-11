# 09 · Decisiones arquitectónicas

> Índice de los ADR (Architecture Decision Records) de SegurIA. Cada decisión vive en `docs/adr/`.
> Un ADR aceptado **no se edita**: si la decisión cambia, se escribe uno nuevo que lo reemplaza y se actualiza este índice.
>
> Responsable: Ana María Ocampo Esquivel · FWD Costa Rica · 2026

## Índice

| ADR | Título | Estado | Fecha | Origen |
|---|---|---|---|---|
| [0001](../adr/0001-modelo-y-proveedor-de-ia.md) | Modelo y proveedor de IA | Aceptado (con pendientes) | 2026-11-27 | Requerido por FWD (doc 06 §14) |
| [0002](../adr/0002-que-decide-la-ia.md) | Qué decide la IA | Aceptado | 2026-11-27 | Requerido por FWD |
| [0003](../adr/0003-donde-viven-los-datos.md) | Dónde viven los datos | Aceptado (con pendientes) | 2026-11-27 | Requerido por FWD |
| [0004](../adr/0004-monolito-modular-hibrido.md) | Monolito modular híbrido | Aceptado | 2026-11-27 | SegurIA |
| [0005](../adr/0005-postgresql-y-sequelize.md) | PostgreSQL + Sequelize | Aceptado | 2026-11-27 | SegurIA (desviación doc 02) |
| [0006](../adr/0006-javascript-backend-typescript-frontend.md) | JavaScript en backend, TypeScript en frontend | Aceptado | 2026-11-27 | SegurIA (desviación doc 04) |
| [0007](../adr/0007-identificadores-uuid.md) | Identificadores UUID | Aceptado | 2026-11-27 | SegurIA (desviación doc 02) |
| [0008](../adr/0008-clasificacion-documental-y-aislamiento.md) | Clasificación documental y aislamiento | Aceptado | 2026-11-27 | SegurIA |
| [0009](../adr/0009-almacenamiento-de-archivos.md) | Almacenamiento de archivos | Aceptado (producción pendiente) | 2026-11-27 | SegurIA |
| [0010](../adr/0010-sesion-jwt-refresh-csrf.md) | Sesión: JWT, refresh y CSRF | Aceptado | 2026-11-27 | SegurIA |
| [0011](../adr/0011-n8n-solo-orquesta.md) | n8n solo orquesta | Aceptado | 2026-11-27 | SegurIA |
| [0012](../adr/0012-monedas-sin-conversion.md) | CRC y USD sin conversión | Aceptado | 2026-11-27 | SegurIA |
| [0013](../adr/0013-pdf-con-texto-y-ocr.md) | PDF con texto; OCR fuera del alcance inicial | Aceptado (sujeto al anteproyecto) | 2026-11-27 | SegurIA |
| [0014](../adr/0014-usuarios-de-base-de-datos-y-credenciales.md) | Usuarios de base de datos y separación de credenciales | Aceptado | 2026-11-27 | Doc FWD 06 §13 + tarea 0.5 |
| [0016](../adr/0016-calidad-y-pruebas-automatizadas.md) | Calidad de código y pruebas automatizadas | Aceptado | 2026-11-28 | Tarea 0.7 |
| [0015](../adr/0015-version-de-typescript.md) | Versión de TypeScript del frontend (6.0.3) | Aceptado | 2026-11-27 | Tarea 0.6 |
| [0017](../adr/0017-politica-tratamiento-datos.md) | Política de tratamiento de datos y privacidad | Aceptado como gobernanza; implementación pendiente | 2026-11-28 | Consolidación documental |
| [0019](../adr/0019-entorno-validacion-manual.md) | Entorno aislado de validación manual | Aceptado; implementado para una instancia local | 2026-12-03 | Tarea 1.4.5 |

| [0021](../adr/0021-almacenamiento-y-politicas-m02-m09.md) | Implementación inicial de pólizas y documentos (M02/M09) | Aceptado con límites | 2026-12-07 | Fase 2 |
| [0038](../adr/0038-clasificacion-funcional-ocho-agentes.md) | Clasificación funcional de los ocho agentes | Aceptado; complementa ADR 0034 | 2026-12-11 | Fase 3 / M05 |

## Desviaciones respecto a los documentos de FWD

| Documento FWD | Indica | SegurIA usa | ADR |
|---|---|---|---|
| 01 / 02 | MySQL | PostgreSQL | 0005 |
| 02 | `id INT AUTO_INCREMENT` | UUID | 0007 |
| 01 / 04 | Frontend en JSX | TypeScript (`.tsx`) | 0006 |
| 01 | Carpetas por capa técnica | Carpetas por dominio con capas internas | 0004 |
| 01 | `utils/` | `shared/<responsabilidad>/` | 0004 |
| 03 | Argon2id preferido | bcrypt factor 12 (alternativa aceptada por el doc 03) | 0010 |

## Decisiones pendientes

| Tema | Estado | Dónde se resolverá |
|---|---|---|
| Alojamiento de producción (Supabase u otro) | Pendiente | ADR nuevo que complemente 0009 |
| Uso de datos personales reales | **No autorizado**; requiere revisar términos de DeepSeek y política de tratamiento | ADR 0001 / 0003 |
| Retención definitiva (chats, interacciones de IA, documentos) | Propuesta inicial: 90 días para conversaciones | ADR 0003 + inventario de datos |
| Librería CSRF concreta | Por seleccionar y aprobar antes de instalar | ADR 0010 |
| Compatibilidad de PDF.js con CommonJS en el backend | Por verificar antes de instalar | ADR 0013 |
| OCR | Fuera del alcance inicial, sujeto al anteproyecto | ADR 0013 |
