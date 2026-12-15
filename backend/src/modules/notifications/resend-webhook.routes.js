// HU-28 (ADR 0026): estados reales de entrega informados por Resend (firma Svix).
// Sin RESEND_WEBHOOK_SECRET la ruta no existe (404); no está activado en ningún entorno.
const crypto = require('node:crypto');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const env = require('../../config/env');
const AppError = require('../../shared/errors/AppError');
const transactional = require('./transactional.service');
const integrations = require('../platform-administration/integration-log.service');

const FAILED_EVENTS = new Set(['email.bounced', 'email.complained', 'email.failed', 'email.suppressed']);

const TOLERANCE_SECONDS = 300;

function verifySvix({ secret, id, timestamp, signatures, body, now = Date.now() }) {
  if (!secret || !id || !/^\d{1,12}$/.test(timestamp ?? '') || typeof signatures !== 'string') return false;
  if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > TOLERANCE_SECONDS) return false;
  const expected = crypto
    .createHmac('sha256', Buffer.from(secret.replace(/^whsec_/, ''), 'base64'))
    .update(`${id}.${timestamp}.`)
    .update(body)
    .digest();
  // La cabecera admite varias firmas "v1,<base64>" separadas por espacios.
  return signatures.split(' ').some((entry) => {
    const [version, value] = entry.split(',');
    if (version !== 'v1' || !value) return false;
    const provided = Buffer.from(value, 'base64');
    return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
  });
}

function parseEvent(body) {
  try {
    const { type, data } = JSON.parse(body.toString('utf8'));
    const tags = Array.isArray(data?.tags)
      ? Object.fromEntries(data.tags.map((tag) => [tag.name, tag.value]))
      : (data?.tags ?? {});
    return { type, providerMessageId: data?.email_id, notificationId: tags.notification_id };
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', 'Evento no válido');
  }
}

const router = express.Router();
router.use((req, res, next) => (env.RESEND_WEBHOOK_SECRET ? next() : next('router')));
router.post(
  '/resend',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 600,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ error: 'RATE_LIMITED', message: 'Demasiadas solicitudes' }),
  }),
  express.raw({ type: 'application/json', limit: '20kb' }),
  async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    try {
      const authentic =
        Buffer.isBuffer(req.body) &&
        verifySvix({
          secret: env.RESEND_WEBHOOK_SECRET,
          id: req.get('svix-id'),
          timestamp: req.get('svix-timestamp'),
          signatures: req.get('svix-signature'),
          body: req.body,
        });
      if (!authentic) throw new AppError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
      // Eventos de correos que no son avisos (verificación, recuperación) se aceptan sin efecto.
      const event = parseEvent(req.body);
      await transactional.recordProviderEvent(event);
      // Aperturas, retrasos y otros eventos no dicen si la integración funciona.
      const failed = FAILED_EVENTS.has(event.type);
      if (failed || event.type === 'email.delivered') {
        await integrations.record({
          service: 'resend',
          operation: 'delivery_event',
          mode: 'live',
          outcome: failed ? 'failure' : 'success',
          errorCode: failed ? event.type.replace('email.', 'provider_') : null,
        });
      }
      return res.status(204).end();
    } catch (error) {
      return next(error);
    }
  },
);

module.exports = router;
module.exports.verifySvix = verifySvix;
