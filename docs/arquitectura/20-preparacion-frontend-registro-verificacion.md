# Preparación del frontend de registro y verificación — tarea 1.4.5

Estado: preparación documental. No implementa pantallas, rutas funcionales ni
integración frontend con el backend.

## 1. Alcance

La tarea 1.4.5 cubrirá únicamente el frontend del registro público de
asegurados y la verificación explícita del correo. El servidor seguirá fijando
el rol `insured`, validando los datos, consultando los documentos legales y
activando la cuenta. No se incluye login, JWT, sesiones, recuperación de
contraseña, rutas privadas, registro de gestores o administradores, pagos ni
datos de pólizas.

La landing pública y el sistema de diseño existente quedan fuera de cambios.

## 2. Mockups e insumos visuales

La documentación versionada identifica como relevantes los mockups ST-013,
ST-072 y ST-074 para registro, consentimiento y verificación. El inventario
documental también identifica la carpeta `02-autenticacion` con diez registros.

No fue posible inspeccionar directamente los archivos originales, `screen.png`
ni `code.html`: `docs/mockups/` no contiene archivos disponibles en este
checkout y el inventario indica que los originales permanecen fuera de Git.
Por ello, los mockups son referencias documentales, no especificaciones
visuales aprobadas. Antes de implementar, la responsable debe proporcionar o
revisar visualmente los tres mockups pertinentes.

No se incorporarán diseños históricos de cotización, emisión, pagos,
telemedicina, correduría, roles empresariales ni funciones fuera del alcance.

## 3. Identidad visual y componentes reutilizables

Se reutilizarán los tokens existentes en `frontend/src/styles/tokens.css`:

- Ocean Breeze: `#07075C`, `#0077AA`, `#00B4D4`, `#90E0EF`, `#CAF0F8` y blanco.
- Manrope para títulos e Inter para contenido y controles.
- Componentes: `Button`, `FormField`, `Alert`, `Card`, `Logo`, `IconButton` y
  `Spinner`.
- Estados ya contemplados: foco visible, error, éxito, carga, deshabilitado,
  `aria-live` mediante `Alert` y respeto de `prefers-reduced-motion`.

No se rediseñarán tokens, logotipo, isotipo, landing ni componentes base.

## 4. Inventario de pantallas y rutas propuestas

| Vista | Ruta propuesta | Tipo | Estados principales |
|---|---|---|---|
| Registro de asegurado | `/registro` | Pantalla | inicial, carga, validación, error, éxito genérico |
| Verificación de correo | `/verificar-correo` | Pantalla | token presente, confirmación, carga, válido, inválido, vencido, usado, ausente |
| Reenvío | `/verificar-correo` | Estado de la vista | formulario de correo, carga, confirmación genérica, error de red |
| Documentos legales | `/registro` o diálogo accesible | Estado/consulta | documentos cargando, disponibles, ausentes, error |

No se propone una ruta frontend para `GET /api/auth/verify-email`: el consumo
del token será siempre una acción explícita mediante `POST`.

## 5. Contratos API verificados

### `GET /api/legal-documents/registration`

Devuelve `{ documents: [...] }` con documentos vigentes. Cada documento
incluye `id`, `documentType`, `slug`, `version`, `content`, `contentHash`,
`effectiveFrom`, `effectiveTo`, `required` y `purpose`. Un `503` significa que
no hay documentos aplicables o que su integridad no es válida.

### `POST /api/auth/register`

Payload estricto:

```json
{
  "fullName": "Persona Sintética",
  "email": "persona@example.test",
  "password": "mínimo de quince caracteres",
  "legalDecisions": [
    { "legalDocumentVersionId": "uuid", "decision": "granted" }
  ]
}
```

`fullName` acepta 2–150 caracteres; `email` se normaliza a minúsculas y admite
hasta 320 caracteres; `password` exige 15–64 caracteres y máximo 72 bytes
UTF-8; `legalDecisions` exige 1–10 decisiones y rechaza propiedades extra.
Las decisiones permitidas son `granted`, `declined` y `acknowledged`.

La respuesta válida es `202` con mensaje genérico, tanto si la cuenta se crea
como si el correo ya existe. Los errores de validación son `400`, el límite es
5 solicitudes por IP cada 15 minutos y la indisponibilidad de documentos es
`503`.

### `POST /api/auth/verify-email`

Payload estricto `{ "token": "..." }`. El token debe tener exactamente 43
caracteres base64url. La respuesta válida es `200`; un token inválido, vencido,
usado o incompatible produce `400`; el límite es 10 intentos por IP cada 15
minutos. El frontend debe solicitar confirmación antes del POST.

### `POST /api/auth/resend-verification`

Payload estricto `{ "email": "persona@example.test" }`. El correo se normaliza
a minúsculas. La respuesta pública es siempre `202` y genérica; el límite es 3
solicitudes por IP cada 15 minutos. El servidor añade además cooldown por cuenta
de 60 segundos y cinco emisiones totales por cuenta en 24 horas.

### Discrepancias documentales

La preparación histórica `docs/arquitectura/17-preparacion-tarea-1-4-registro-consentimiento.md`
describe el registro como `201`, pero la implementación y OpenAPI vigente usan
`202`. La tarea 1.4.5 debe seguir el contrato vigente (`202`). El contrato
OpenAPI no publica un endpoint GET consumidor de tokens y la implementación
solo registra `POST /api/auth/verify-email`; la pantalla no debe inventar ese
GET.

## 6. Estructura propuesta de componentes

```text
src/pages/public/RegistrationPage.tsx
src/pages/public/EmailVerificationPage.tsx
src/components/auth/RegistrationForm.tsx
src/components/auth/LegalDocumentsPanel.tsx
src/components/auth/PasswordRequirements.tsx
src/components/auth/VerificationStatus.tsx
src/components/auth/ResendVerificationForm.tsx
src/services/authService.ts
src/types/auth.ts
```

Los nombres son una propuesta y requieren aprobación antes de crear archivos.
El servicio debe reutilizar el cliente HTTP existente y nunca registrar
contraseñas, correos completos innecesarios ni tokens.

## 7. Estados de interfaz

Registro: inicial, documentos cargando, documentos ausentes, formulario
inválido, envío en curso, respuesta genérica aceptada, error de validación,
error de red y servicio temporalmente no disponible.

Verificación: token ausente, token capturado, confirmación pendiente, POST en
curso, cuenta activada, token inválido/vencido/usado, error de red y reenvío
aceptado genéricamente. La cuenta no se considera activa por mostrar una vista;
solo por la respuesta exitosa del POST.

## 8. Consentimientos y documentos

El frontend consumirá los documentos vigentes desde la API y mostrará cada
finalidad de forma independiente. Las casillas no estarán preseleccionadas.
Los enlaces deberán ser accesibles y el formulario bloqueará el envío si faltan
documentos obligatorios o decisiones requeridas. No se escribirán textos legales
en componentes y no se publicarán borradores pendientes de validación jurídica.

Fixtures visuales, pruebas frontend, pruebas de integración y flujo real deben
mantenerse separados. Los fixtures serán sintéticos, identificables y no se
ejecutarán contra `seguria_dev`.

## 9. Protección del token

1. Leer el fragmento `#token=...` una sola vez al montar la vista.
2. Validar únicamente el formato local; el backend decide validez y consumo.
3. Copiar el valor a memoria de componente y eliminar el fragmento con
   `history.replaceState` sin redirección externa.
4. No usar `localStorage`, `sessionStorage`, cookies, analytics ni logs.
5. No consumir automáticamente: exigir una acción explícita de confirmación.
6. Deshabilitar el botón durante el POST y hacer idempotente la interacción.
7. No crear sesión, JWT ni redirección abierta después de verificar.
8. Mantener una política de referencia que no reenvíe la URL de verificación.

La implementación deberá considerar React StrictMode, recarga, navegación
atrás, pérdida del fragmento y doble clic. El fragmento se conserva solamente
en memoria hasta concluir la acción o abandonar la vista.

## 10. Accesibilidad y responsive

Se usará WCAG 2.2 AA como objetivo, sin declarar conformidad hasta validarla.
La aceptación deberá comprobar teclado, foco inicial y de error, etiquetas
asociadas, mensajes `role=alert`/`status`, contraste, zoom, lector de pantalla,
reduced motion, gestores de contraseñas y ausencia de desbordamiento.

Viewports mínimos: 320, 375, 390, 768, 1024 y 1440 px. Se revisarán campos,
consentimientos, botones, errores, enlaces legales y estados de carga en cada
grupo móvil, tablet y escritorio.

## 11. Matriz de pruebas futura

| Área | Casos mínimos |
|---|---|
| Registro | render, campos obligatorios, trim, correo normalizado, contraseña 15/64/72 bytes, confirmación local, doble envío |
| Legal | carga, documentos ausentes, documento obligatorio, casillas independientes, enlaces accesibles |
| API | `202` genérico, `400`, `429`, `503`, error de red, respuesta inesperada |
| Verificación | fragmento, limpieza de URL, token ausente/formato inválido, confirmación, POST único, `200`, `400`, reenvío |
| Seguridad | no persistencia de token/contraseña, no logs, no GET consumidor, StrictMode, recarga, referencia |
| Accesibilidad | teclado, foco, lector, `aria-live`, contraste, zoom, reduced motion |
| Responsive | 320–1440 px y ausencia de scroll horizontal |
| Regresión | landing, componentes públicos, rutas privadas bloqueadas, lint, typecheck, build y cobertura |

## 12. Secuencia posterior

1. Aprobación visual de esta preparación y revisión directa de ST-013, ST-072
   y ST-074.
2. Construcción visual aislada con fixtures sintéticos, sin API real.
3. Revisión visual de la responsable y ajustes aprobados.
4. Integración con los contratos existentes, sin alterar backend.
5. Pruebas funcionales, seguridad, accesibilidad y responsive.
6. Regresión de landing y rutas privadas bloqueadas.
7. Documentación, revisión de diff, commit y push.

No se publicarán pantallas sin aprobación visual expresa.

## 13. Riesgos y decisiones pendientes

- Los mockups originales no están disponibles en el checkout para revisión
  visual directa.
- Los textos legales son preliminares y requieren validación jurídica.
- La reescritura de enlaces de Resend impide usar el remitente de pruebas con
  tokens válidos mientras no exista dominio propio y tracking controlado.
- `EMAIL_PROVIDER=disabled` y el proveedor simulado permanecen como valores de
  desarrollo; la tarea 1.4.5 no habilita Resend.
- No existe un entorno sandbox adicional ni se creará en esta preparación.
- Debe aprobarse el comportamiento exacto cuando faltan documentos legales.
- Debe aprobarse visualmente la composición antes de implementar.
