// Exigencias del SERVIDOR en APP_ENV=demo (ADR 0020). Funciones puras: devuelven problemas
// que nombran variables, nunca valores. env.js decide abortar.
const { DEMO_POOL_MAX } = require('./db-tls');

function httpsOrigin(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * @param {object} data configuración ya validada por zod (env.js)
 * @param {NodeJS.ProcessEnv} rawEnv entorno crudo (para CORS_ALLOWED_ORIGINS)
 * @returns {string[]}
 */
function checkDemoServerConfig(data, rawEnv) {
  const problems = [];
  if (data.NODE_ENV !== 'production') problems.push('NODE_ENV debe ser production');
  if (!data.COOKIE_SECURE) problems.push('COOKIE_SECURE debe ser true');
  if (data.MANUAL_CAPTURE_ENABLED) problems.push('MANUAL_CAPTURE_ENABLED debe ser false');
  if (data.DB_SSL_MODE !== 'verify-full') problems.push('DB_SSL_MODE debe ser verify-full');
  if (data.DB_POOL_MAX > DEMO_POOL_MAX) problems.push(`DB_POOL_MAX no puede superar ${DEMO_POOL_MAX}`);

  const publicOrigin = httpsOrigin(data.APP_PUBLIC_URL);
  if (!publicOrigin) problems.push('APP_PUBLIC_URL debe ser https');

  const rawOrigins = (rawEnv.CORS_ALLOWED_ORIGINS ?? '').split(',').map((item) => item.trim());
  const origins = rawOrigins.filter(Boolean);
  if (origins.length === 0) {
    problems.push('CORS_ALLOWED_ORIGINS es obligatorio');
  } else if (!origins.every((origin) => httpsOrigin(origin) === origin)) {
    problems.push('CORS_ALLOWED_ORIGINS solo admite orígenes https exactos');
  } else if (publicOrigin && !origins.includes(publicOrigin)) {
    problems.push('CORS_ALLOWED_ORIGINS debe incluir el origen de APP_PUBLIC_URL');
  }
  return problems;
}

module.exports = { checkDemoServerConfig, httpsOrigin };
