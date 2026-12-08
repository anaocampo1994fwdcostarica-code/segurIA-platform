// Contrato de la API: las peticiones CON CUERPO deben enviarse como JSON (decisión D1, ADR 0016).
// Responde 415 si llega un cuerpo con otro tipo de contenido (o sin Content-Type).
//
// No afecta a:
//   - GET, HEAD y OPTIONS (no deben llevar cuerpo; se dejan pasar siempre).
//   - Peticiones sin cuerpo (sin Content-Length/Transfer-Encoding, o Content-Length: 0),
//     aunque no tengan Content-Type (p. ej. un DELETE o un POST sin datos).
//
// Convivencia futura con multipart/form-data (carga de documentos): las rutas de carga
// se registrarán ANTES de este middleware en app.js, con su propio validador de tipos.
// No se implementa ninguna carga de documentos en esta tarea.

const METHODS_WITHOUT_BODY = new Set(['GET', 'HEAD', 'OPTIONS']);
const DEFAULT_TYPES = ['application/json', 'application/*+json'];

function hasBody(req) {
  if (req.headers['transfer-encoding'] !== undefined) return true;
  const length = req.headers['content-length'];
  return length !== undefined && Number(length) > 0;
}

function requireJsonBody({ types = DEFAULT_TYPES, allowMultipart = () => false } = {}) {
  return function requireJsonBodyMiddleware(req, res, next) {
    if (METHODS_WITHOUT_BODY.has(req.method) || !hasBody(req)) return next();
    // Excepción explícita para los dos endpoints de carga PDF; cada ruta aplica multer
    // con límites estrictos y valida el archivo antes de persistirlo.
    if (req.is('multipart/form-data') && allowMultipart(req)) return next();
    // req.is() devuelve false si no hay Content-Type o si no coincide con ningún tipo.
    if (req.is(types)) return next();
    return res.status(415).json({
      error: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'El cuerpo de la petición debe enviarse como application/json',
    });
  };
}

module.exports = requireJsonBody;
