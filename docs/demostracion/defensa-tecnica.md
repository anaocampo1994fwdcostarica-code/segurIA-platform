# Guía de defensa técnica · SegurIA

Preguntas probables y respuestas apoyadas en el código. Estados usados:

- **Implementado:** existe y tiene pruebas automatizadas.
- **Validado en local:** además se recorrió o ejecutó en este equipo.
- **Simulado:** funciona con un sustituto identificado como tal.
- **Pendiente de despliegue:** no probado fuera del equipo.

Solo hay datos sintéticos y **nada está desplegado**.

## Arquitectura modular

**¿Qué arquitectura usa y por qué no microservicios?** Un monolito modular por dominio
(`backend/src/modules/`), con capas rutas → middlewares → servicios → modelos (ADR 0004). Un equipo
de una persona y un solo despliegue no justifican la operación distribuida. Una regla propia de
ESLint (`backend/eslint-rules/module-boundaries.js`) impide que un módulo use los modelos de otro:
solo puede usar su `*.service.js`.

**¿Todas las capas tienen controladores?** No. Identidad usa controladores; el resto resuelve la
petición en el manejador de la ruta y delega en el servicio. Es una desviación conocida (C21).

## Agentes de IA

**¿Son agentes?** Sí por arquitectura (ADR 0032): modelo, herramientas, memoria y bucle con
condiciones de parada. **Simulado:** hasta ahora las decisiones las toma un simulador; falta validar
con DeepSeek. Matriz, diagramas y demostración en `docs/arquitectura/23-motor-de-agentes.md`.

**¿Cómo demuestran que funciona?** 64 casos sintéticos (8 por agente) con resultados esperados fijados
antes de ejecutar y 17 métricas deterministas: `docs/arquitectura/24-evaluacion-de-agentes.md`. En
simulado aprueban los 64 (la línea base fue 61/64; los tres casos de abstención se corrigieron con
barreras deterministas y una regla del simulador). No son resultados de DeepSeek.

**¿Cuánto puede gastar una consulta?** Como máximo 10 llamadas, 24 576 tokens de salida y USD 0,10,
compartidos con delegaciones y reintentos, además del presupuesto global.

**¿Y si borro mi memoria mientras un agente responde?** No la recrea: cada borrado cambia la generación
de memoria del titular y la escritura la comprueba bajo bloqueo.

## Decisiones tecnológicas

| Pregunta | Respuesta |
| -------- | --------- |
| ¿Por qué PostgreSQL? | Relaciones, restricciones, disparadores y transacciones protegen invariantes (ADR 0005) |
| ¿Por qué JavaScript en backend y TypeScript en frontend? | Alineado con el curso y tipado donde hay más contratos de interfaz (ADR 0006) |
| ¿Por qué UUID? | No revelan volumen ni permiten adivinar recursos (ADR 0007) |
| ¿Por qué `fetch` y no SDK para DeepSeek y Resend? | Menos dependencias y control explícito de tiempos y errores |

## Modelo de datos

42 tablas; diagrama y diccionario generados desde el catálogo real
(`docs/arquitectura/22-modelo-de-datos.md`) y una prueba falla si quedan desfasados.

**¿Cómo garantiza integridad?** Claves foráneas compuestas con propietario y moneda, versiones de
póliza inmutables con SHA-256 y restricciones `CHECK`. **¿Dinero?** Decimales exactos; pendiente =
solicitado − recibido − no reconocido, sin saldo negativo.

## Seguridad

| Pregunta | Respuesta |
| -------- | --------- |
| ¿Contraseñas y sesión? | bcrypt 12; JWT corto en memoria y *refresh* rotado en cookie `HttpOnly`; reutilizar uno revoca la sesión (ADR 0010) |
| ¿CSRF y origen? | Token firmado ligado a la sesión, `SameSite=Strict` y origen exacto |
| ¿Fuerza bruta? | Por 15 min: 30 por IP, 10 fallidos por IP, 5 fallidos por cuenta |
| ¿Datos sensibles en reposo? | Número de póliza y resultados de IA con AES-256-GCM |
| ¿Y si hay inyección SQL? | Rol de base sin DDL; auditoría de solo inserción; no puede crear, ascender, degradar ni borrar administradores |
| ¿Eso lo cubre todo? | **No** (R110): podría cambiar su contraseña o crear sesiones, porque esos flujos son legítimos |
| ¿Errores? | Un solo manejador; sin trazas al cliente; en producción solo el tipo |

## Roles

`insured`, `insurer_manager`, `platform_admin`; `user_roles` es la fuente de verdad (ADR 0028). El rol
se lee de la base en cada petición, no solo del token. Un recurso ajeno responde **404** para no
revelar que existe. El administrador no accede a pólizas, documentos ni conversaciones.

## Inteligencia artificial

**¿Qué puede decidir la IA?** Nada contractual: no aprueba, no garantiza, no diagnostica y no calcula
montos (ADR 0002). Toda salida se valida con Zod y las citas deben existir en el texto; si no, se
abstiene. **¿Prompt injection?** El contenido del documento se envía como datos delimitados, con
filtros (`text-safety.js`) y la salida se valida; ningún mensaje ejecuta acciones.
**¿Costos?** Presupuesto global reservado antes de cada llamada, cuota diaria, concurrencia y un
reintento como máximo (ADR 0024).

**Estado:** validado en local con DeepSeek el 2026-12-07; hoy el entorno manual está **simulado**;
en demo está apagado (ADR 0030); producción bloqueada.

## Agentes deterministas e híbridos

| Agente | Tipo |
| ------ | ---- |
| PolicyReader, CoverageAI, ExclusionAI, ClaimAssistant, SeguroChat | La IA interpreta texto; el código valida citas y limita la respuesta |
| CostAdvisor, DocumentCheck, FinancialInsights | El resultado se **calcula en código**; la IA solo lo explica |

Si preguntan «¿es IA de verdad en los tres últimos?»: la decisión y las cifras no; es deliberado para
que sean exactas y reproducibles.

## Integraciones y automatizaciones

- **Resend:** correo solo texto (ADR 0025). Un envío real sintético fue aceptado; hoy deshabilitado.
  «Aceptado» no es «entregado»: eso solo lo confirma el webhook firmado, no activado.
- **n8n:** tres workflows que llaman endpoints firmados con HMAC y protegidos contra repetición
  (ADR 0011 y 0026). Ejecutados en local; **sin publicar**.
- **¿Cómo sabe el administrador si funcionan?** `integration_logs` guarda resultado y código saneado
  de cada ejecución. Sin evidencia real se muestra «Sin evidencia», nunca «operativo» (ADR 0031).

## Pruebas

Jest y Supertest contra una base aislada (`seguria_test`) y Testing Library en el frontend, con
proveedores simulados. Cifras de la última ronda en
`docs/auditoria/calidad/2026-12-08-bloque-ampliado.md`. **¿E2E?** Hay recorridos automatizados en
navegador como evidencia, no una batería versionada. **¿Rendimiento?** p95 local de 104 ms con 10
usuarios; no representa producción.

## GitHub

`main`, `develop`, `Ana`, `feature/*` y `fix/*`, con pull requests y CI en cada push. El historial
anterior se desarrolló en `Ana`, con commits grandes y concentrados; no se reescribió. Las ramas
`main` y `develop` no tienen protección activada (R113).

## Privacidad

Consentimiento versionado y separado para IA, exportación, rectificación y baja con reautenticación
que borra y anonimiza (ADR 0027). **¿Cumple la Ley 8968?** No se puede afirmar: la validación jurídica
está pendiente y por eso solo hay datos sintéticos.

## Recuperación de respaldos

Respaldo cifrado de base y PDF, claves protegidas aparte y simulacro que restaura en un clúster
desechable y arranca la aplicación. **RNF-14 es parcial:** falta copia externa, periodicidad y
probarlo desplegado.

## Limitaciones

Sin despliegue; correo y webhook inactivos; workflows sin publicar; almacenamiento remoto sin probar
contra Supabase (ADR 0029); sin OCR; sin auditoría AA; contenido legal sintético.

## Escalabilidad

**¿Qué pasa con diez veces más usuarios?** Primero, los límites en memoria (R121): limitadores y
concurrencia de IA exigirían un almacén compartido antes de añadir instancias. Segundo, mover los
trabajos largos a una cola. Tercero, almacenamiento de objetos (ya previsto en el adaptador). El
monolito permite separar un módulo cuando haya una razón medida, no antes.
