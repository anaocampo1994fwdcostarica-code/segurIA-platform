// Bitácora técnica de los disparos de n8n (ADR 0026): anti-repetición, resultado y consulta.
// Solo conteos, códigos y tiempos: sin usuarios, destinatarios, contenido ni secretos.
const { createHash } = require('node:crypto');
const { Op, UniqueConstraintError } = require('sequelize');
const env = require('../../config/env');
const { AutomationRun } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');

const WORKFLOWS = Object.freeze(['policy-processing', 'claim-deadlines', 'policy-renewals']);
const STATUSES = Object.freeze(['running', 'succeeded', 'failed']);
const STALE_MS = 10 * 60 * 1000;
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
// Identificador de ejecución de n8n: no va firmado, solo sirve para correlacionar.
const CORRELATION_ID = /^[A-Za-z0-9_-]{1,64}$/;

async function start({ workflow, signature, correlationId }, now) {
  await AutomationRun.update(
    { status: 'failed', errorCode: 'INTERRUPTED', finishedAt: now },
    { where: { status: 'running', startedAt: { [Op.lt]: new Date(now.getTime() - STALE_MS) } } },
  );
  await AutomationRun.destroy({ where: { startedAt: { [Op.lt]: new Date(now.getTime() - RETENTION_MS) } } });
  const signatureHash = createHash('sha256').update(signature).digest('hex');
  try {
    return await AutomationRun.create({
      workflow,
      signatureHash,
      correlationId: CORRELATION_ID.test(correlationId ?? '') ? correlationId : null,
      startedAt: now,
    });
  } catch (error) {
    if (!(error instanceof UniqueConstraintError)) throw error;
    const previous = await AutomationRun.findOne({ where: { signatureHash, status: { [Op.ne]: 'failed' } } });
    if (previous?.status === 'running') throw new AppError(409, 'RUN_IN_PROGRESS', 'La ejecución sigue en curso');
    throw new AppError(409, 'REPLAY_REJECTED', 'Esta solicitud firmada ya se procesó');
  }
}

async function finish(run, values) {
  const finishedAt = new Date();
  // Solo cierra una ejecución abierta: no revive una ya marcada como interrumpida.
  await AutomationRun.update(
    { ...values, finishedAt, durationMs: Math.max(0, finishedAt.getTime() - run.startedAt.getTime()) },
    { where: { id: run.id, status: 'running' } },
  );
}

/** Registra la ejecución alrededor del trabajo y devuelve su resultado con el identificador. */
async function execute(meta, work, now = new Date()) {
  const run = await start(meta, now);
  let result;
  try {
    result = await work();
  } catch (error) {
    await finish(run, { status: 'failed', errorCode: 'DISPATCH_FAILED' });
    throw error;
  }
  await finish(run, {
    status: 'succeeded',
    selected: result.selected,
    created: result.created,
    duplicates: result.duplicates,
    emailsSent: result.emails.sent,
    emailsFailed: result.emails.failed,
    emailsSkipped: result.emails.skipped,
    emailMode: result.emailMode,
  });
  return { runId: run.id, ...result };
}

const serialize = (row) => ({
  id: row.id,
  workflow: row.workflow,
  status: row.status,
  startedAt: row.startedAt,
  finishedAt: row.finishedAt,
  durationMs: row.durationMs,
  correlationId: row.correlationId,
  errorCode: row.errorCode,
  result:
    row.status === 'succeeded'
      ? {
          selected: row.selected,
          created: row.created,
          duplicates: row.duplicates,
          emails: { sent: row.emailsSent, failed: row.emailsFailed, skipped: row.emailsSkipped },
          emailMode: row.emailMode,
        }
      : null,
});

async function list({ workflow, status, page, pageSize }) {
  const where = { ...(workflow && { workflow }), ...(status && { status }) };
  const { rows, count } = await AutomationRun.findAndCountAll({
    where,
    order: [
      ['startedAt', 'DESC'],
      ['id', 'DESC'],
    ],
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  return { items: rows.map(serialize), page, pageSize, total: count };
}

/** Estado agregado de la integración para el resumen de plataforma. */
async function getStatus() {
  if (!env.AUTOMATION_HMAC_SECRET) return 'not_configured';
  const last = await AutomationRun.findOne({
    where: { status: { [Op.ne]: 'running' } },
    order: [['startedAt', 'DESC']],
  });
  if (!last) return 'configured_without_runs';
  return last.status === 'succeeded' ? 'last_run_succeeded' : 'last_run_failed';
}

module.exports = { STATUSES, WORKFLOWS, execute, getStatus, list };
