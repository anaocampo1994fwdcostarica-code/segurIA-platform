// TLS y pool de PostgreSQL (ADR 0020). Solo existen dos modos:
//   disable     → local (loopback); comportamiento idéntico al anterior.
//   verify-full → remoto: CA obligatoria, rejectUnauthorized SIEMPRE true y servername = host.
// No existe ninguna opción para desactivar la verificación del certificado.
const fs = require('node:fs');
const path = require('node:path');

const SSL_MODES = Object.freeze(['disable', 'verify-full']);
// Uno o más bloques CERTIFICATE en base64 (no acepta claves privadas ni texto arbitrario).
const PEM_CERTIFICATES = /^(?:-----BEGIN CERTIFICATE-----\n(?:[A-Za-z0-9+/=]{1,76}\n)+-----END CERTIFICATE-----\n)+$/;
const POOL_LIMITS = Object.freeze({ max: [1, 50], idle: [1000, 60_000], acquire: [1000, 60_000] });
const DEMO_POOL_MAX = 10;

/** Normaliza saltos de línea (CRLF o "\n" literales de un panel de variables). */
function normalizePem(value) {
  const text = value.replace(/\\n/g, '\n').replace(/\r\n/g, '\n').trim();
  return `${text}\n`;
}

const isPemCertificate = (value) => typeof value === 'string' && PEM_CERTIFICATES.test(normalizePem(value));

/**
 * Resuelve la CA a partir de DB_SSL_CA_FILE o DB_SSL_CA_PEM (exactamente uno).
 * @returns {{ ca?: string, problems: string[] }} los problemas nombran variables, nunca contenido.
 */
function resolveCa({ file, pem, baseDir = process.cwd() }, readFile = fs.readFileSync) {
  const hasFile = typeof file === 'string' && file.trim() !== '';
  const hasPem = typeof pem === 'string' && pem.trim() !== '';
  if (hasFile && hasPem) return { problems: ['defina solo uno: DB_SSL_CA_FILE o DB_SSL_CA_PEM'] };
  if (!hasFile && !hasPem) return { problems: ['DB_SSL_MODE=verify-full requiere DB_SSL_CA_FILE o DB_SSL_CA_PEM'] };
  let raw = pem;
  if (hasFile) {
    try {
      raw = readFile(path.resolve(baseDir, file), 'utf8');
    } catch {
      return { problems: ['DB_SSL_CA_FILE no se pudo leer'] };
    }
  }
  if (!isPemCertificate(raw)) return { problems: ['la CA no tiene forma PEM de certificado'] };
  return { ca: normalizePem(raw), problems: [] };
}

/** Opciones TLS de node-postgres; undefined en modo disable (comportamiento local intacto). */
function buildSslOptions({ mode, ca, host }) {
  if (mode !== 'verify-full') return undefined;
  if (!ca) throw new Error('verify-full sin CA: configuración rechazada');
  return { ca, rejectUnauthorized: true, servername: host };
}

/** Pool acotado. Los valores llegan ya validados por zod; esto es una segunda barrera. */
// Valores ausentes → los predeterminados históricos (10 conexiones, 10 s, 10 s).
function buildPoolOptions({ max = 10, idle = 10_000, acquire = 10_000 }) {
  const clamp = (value, [min, top]) => Math.min(Math.max(value, min), top);
  return {
    max: clamp(max, POOL_LIMITS.max),
    min: 0,
    idle: clamp(idle, POOL_LIMITS.idle),
    acquire: clamp(acquire, POOL_LIMITS.acquire),
  };
}

module.exports = {
  DEMO_POOL_MAX,
  POOL_LIMITS,
  SSL_MODES,
  buildPoolOptions,
  buildSslOptions,
  isPemCertificate,
  normalizePem,
  resolveCa,
};
