// Firma de las llamadas de n8n (ADR 0025): HMAC-SHA256 de "<ts>.POST.<ruta sin query>".
// Una firma ya procesada se rechaza (automation-runs.service) y los avisos además se deduplican.
const crypto = require('node:crypto');

const TOLERANCE_SECONDS = 300;

const sign = (secret, timestamp, path) =>
  `sha256=${crypto.createHmac('sha256', secret).update(`${timestamp}.POST.${path}`).digest('hex')}`;

function verify({ secret, timestamp, signature, path, now = Date.now() }) {
  if (!secret || !/^\d{1,12}$/.test(timestamp ?? '') || typeof signature !== 'string') return false;
  if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > TOLERANCE_SECONDS) return false;
  const expected = Buffer.from(sign(secret, timestamp, path));
  const provided = Buffer.from(signature);
  return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
}

module.exports = { TOLERANCE_SECONDS, sign, verify };
