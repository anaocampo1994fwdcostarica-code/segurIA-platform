// RF-26 / HU-26: registro y consulta del estado de las integraciones a partir de la EVIDENCIA
// guardada. Nunca llama a un proveedor para averiguar su estado y una variable de entorno nunca
// basta para declarar «operativo». No depende de otros módulos para que todos puedan usarlo.
const { randomUUID } = require('node:crypto');
const { Op, fn, col } = require('sequelize');
const env = require('../../config/env');
const { IntegrationLog } = require('../../database/models');
const requestContext = require('../../shared/context/request-context');

const SERVICES = Object.freeze(['deepseek', 'resend', 'n8n']);
const OUTCOMES = Object.freeze(['success', 'failure', 'blocked']);
const MODES = Object.freeze(['disabled', 'simulated', 'live']);
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const SUMMARY_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const CODE = /^[a-z0-9_]{1,40}$/;

/** Solo códigos cortos y conocidos: un mensaje o dato arbitrario nunca se guarda. */
function sanitizeCode(value) {
  if (value === undefined || value === null || value === '') return null;
  const code = String(value).toLowerCase().replaceAll('-', '_');
  return CODE.test(code) ? code : 'unclassified';
}

/** Registra un evento. Nunca lanza: la evidencia no puede interrumpir la operación observada. */
async function record({ service, operation, mode, outcome, errorCode }) {
  try {
    await IntegrationLog.create({
      service,
      operation,
      mode,
      outcome,
      errorCode: outcome === 'success' ? null : (sanitizeCode(errorCode) ?? 'unclassified'),
      correlationId: requestContext.current()?.correlationId ?? randomUUID(),
    });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error(`Evento de integración no registrado (${service}): ${error.name}`);
  }
}

/** Modo configurado hoy. `live` significa «apunta al proveedor», no que funcione. */
function configuration(service) {
  if (service === 'deepseek')
    return {
      mode: env.LLM_PROVIDER === 'deepseek' ? 'live' : env.LLM_PROVIDER,
      credentialPresent: Boolean(env.DEEPSEEK_API_KEY),
    };
  if (service === 'resend')
    return {
      mode: env.EMAIL_PROVIDER === 'resend' ? 'live' : env.EMAIL_PROVIDER,
      credentialPresent: Boolean(env.RESEND_API_KEY),
      deliveryWebhookEnabled: Boolean(env.RESEND_WEBHOOK_SECRET),
    };
  return {
    mode: env.AUTOMATION_HMAC_SECRET ? 'live' : 'disabled',
    credentialPresent: Boolean(env.AUTOMATION_HMAC_SECRET),
  };
}

function deriveState(mode, lastAttempt) {
  if (mode !== 'live') return mode;
  if (!lastAttempt) return 'no_evidence';
  return lastAttempt.outcome === 'success' ? 'operational' : 'error';
}

const latest = (where) =>
  IntegrationLog.findOne({
    where,
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC'],
    ],
  });

async function describe(service, since) {
  const config = configuration(service);
  const base = { service, configured: config.mode !== 'disabled', ...config };
  try {
    const live = { service, mode: 'live' };
    const [lastAttempt, lastSuccess, lastIssue, rows] = await Promise.all([
      latest({ ...live, outcome: ['success', 'failure'] }),
      latest({ ...live, outcome: 'success' }),
      latest({ service, outcome: ['failure', 'blocked'] }),
      IntegrationLog.findAll({
        attributes: ['outcome', [fn('count', col('id')), 'total']],
        where: { service, createdAt: { [Op.gte]: since } },
        group: ['outcome'],
        raw: true,
      }),
    ]);
    const counts = { success: 0, failure: 0, blocked: 0 };
    for (const row of rows) counts[row.outcome] = Number(row.total);
    return {
      ...base,
      state: deriveState(config.mode, lastAttempt),
      lastSuccessAt: lastSuccess?.createdAt ?? null,
      lastIssue: lastIssue
        ? {
            at: lastIssue.createdAt,
            outcome: lastIssue.outcome,
            errorCode: lastIssue.errorCode,
            operation: lastIssue.operation,
            mode: lastIssue.mode,
          }
        : null,
      last30Days: counts,
    };
  } catch (error) {
    // Sin poder leer la evidencia no se afirma nada.
    // eslint-disable-next-line no-console
    console.error(`Estado de integración no disponible (${service}): ${error.name}`);
    return { ...base, state: 'unknown', lastSuccessAt: null, lastIssue: null, last30Days: null };
  }
}

async function getStatus(now = new Date()) {
  const since = new Date(now.getTime() - SUMMARY_WINDOW_MS);
  return Promise.all(SERVICES.map((service) => describe(service, since)));
}

async function list({ service, outcome, page, pageSize }) {
  const { rows, count } = await IntegrationLog.findAndCountAll({
    // Lista explícita: una columna nueva no se publica sin decidirlo.
    attributes: ['id', 'service', 'operation', 'mode', 'outcome', 'errorCode', 'correlationId', 'createdAt'],
    where: { ...(service && { service }), ...(outcome && { outcome }) },
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC'],
    ],
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  return { items: rows.map((row) => row.get({ plain: true })), page, pageSize, total: count };
}

/** Retención técnica de 90 días. */
const purge = (now = new Date()) =>
  IntegrationLog.destroy({ where: { createdAt: { [Op.lt]: new Date(now.getTime() - RETENTION_MS) } } });

module.exports = { MODES, OUTCOMES, SERVICES, deriveState, getStatus, list, purge, record, sanitizeCode };
