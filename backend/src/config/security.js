const { z } = require('zod');
const { parseTrustProxy } = require('./trust-proxy');

const schema = z.object({
  CORS_ALLOWED_ORIGINS: z
    .string()
    .default('http://localhost:5173,http://127.0.0.1:5173')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().url()).min(1)),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(86_400_000).default(900_000),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).optional(),
});

// Límite global por IP. El entorno manual (solo loopback) concentra en una IP el recorrido de los
// tres perfiles y agotaba 100 peticiones en pocas pantallas; los demás entornos conservan 100.
const DEFAULT_RATE_LIMIT_MAX = process.env.APP_ENV === 'manual' ? 1000 : 100;

const result = schema.safeParse(process.env);
if (!result.success) {
  throw new Error(`Configuración de seguridad inválida: ${result.error.message}`);
}

// TRUST_PROXY: política explícita (false | saltos 0-3 | lista IP/CIDR); nunca `true` (ADR 0020).
const trustProxy = parseTrustProxy(process.env.TRUST_PROXY, process.env.APP_ENV);
if (trustProxy.problem) throw new Error(`Configuración de seguridad inválida: ${trustProxy.problem}`);

module.exports = Object.freeze({
  ...result.data,
  RATE_LIMIT_MAX: result.data.RATE_LIMIT_MAX ?? DEFAULT_RATE_LIMIT_MAX,
  TRUST_PROXY: trustProxy.value,
});
