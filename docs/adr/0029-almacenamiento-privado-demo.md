# ADR 0029 · Almacenamiento privado de documentos en la demostración

- Estado: Propuesto (implementado en local con pruebas simuladas; **sin probar contra Supabase**)
- Fecha: 2026-12-08 · Complementa ADR 0009 y 0021

## Contexto

En `demo` y `production` las cargas de PDF responden 503. El disco de Render Free es efímero y un
disco persistente es de pago, así que no hay almacenamiento local durable gratuito.

## Opciones

| Opción | Resultado |
| ------ | --------- |
| Disco de Render Free | Descartada: se pierde en cada despliegue o reinicio |
| Disco persistente de Render | Válida, pero de pago; no se contrata |
| PostgreSQL (`bytea`) | Descartada: consume la cuota de 500 MB y cambia el modelo |
| **Supabase Storage, bucket privado** | Elegida: ya contemplada en el ADR 0009 y disponible en el plan gratuito |

## Decisión

- Adaptador `supabase-storage.js` con `fetch` nativo contra la API de **Storage** (no la Data API,
  que sigue deshabilitada). Sin dependencias nuevas.
- Cada PDF se cifra con AES-256-GCM antes de salir, con el nombre del objeto autenticado. El
  proveedor solo almacena texto cifrado.
- Solo el backend conoce la clave secreta; no hay URL públicas ni firmadas. La autorización, el
  hash SHA-256 y la validación del PDF no cambian.
- Apagado por defecto (`DOCUMENT_STORAGE_DRIVER=local`, que en demo mantiene el 503). Solo se admite
  con `APP_ENV=demo`, configuración completa y bucket **privado verificado al arrancar**.
- Borrado: solo «Object not found» cuenta como borrado; cualquier otra respuesta deja la baja de
  cuenta pendiente de reintento.

## Condiciones antes de activarlo

1. Autorización para crear el bucket privado en el proyecto demo.
2. Prueba real de subir, descargar y borrar un PDF sintético, y comprobar que no hay acceso anónimo.
3. Respaldo de los objetos **y** de `DOCUMENT_ENCRYPTION_KEY` (sin ella los PDF son irrecuperables).
4. Confirmar los límites vigentes del plan gratuito.

## Riesgos

La clave secreta del proyecto omite las políticas de Supabase: su filtración daría acceso a los
objetos (cifrados) y a las API habilitadas. `integration_logs` no registra esta integración.
