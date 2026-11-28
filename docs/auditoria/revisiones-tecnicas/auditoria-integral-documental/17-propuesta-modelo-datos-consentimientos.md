# Propuesta técnica de modelo de datos

No se crean migraciones ni modelos. La propuesta preliminar es:

- `legal_documents`: identidad estable del documento, tipo y clasificación.
- `legal_document_versions`: contenido o referencia, versión, publicación,
  vigencia, estado e integridad.
- `user_consents`: usuario, versión, finalidad, estado, aceptación y revocación.
- `privacy_requests`: titular, tipo de solicitud, estado, fechas y respuesta.

La evidencia histórica debe ser inmutable después de aceptada. Usar UUID y
relaciones a organizaciones cuando aplique. No registrar IP, ubicación ni huellas
de dispositivo automáticamente: su necesidad y proporcionalidad requieren decisión.

Reutilizar entidades existentes solo si sus semánticas separan documentos legales
de pólizas y documentos personales; de lo contrario, separar para evitar mezcla de
clasificaciones. Añadir auditoría y retención únicamente tras validación jurídica.
