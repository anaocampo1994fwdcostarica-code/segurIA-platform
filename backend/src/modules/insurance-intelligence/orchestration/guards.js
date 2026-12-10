// Guardas previas a gastar (ADR 0034 §6). Todas se evalúan ANTES de llamar al modelo y devuelven un
// motivo de la lista cerrada de omisión, o null si el trabajo puede continuar.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../../database/models');
const env = require('../../../config/env');
const consent = require('../../identity-access/ai-consent.service');
const provider = require('../deepseek.service');
const quota = require('../quota.service');
const budget = require('../budget.service');
const queue = require('./job-queue');

/** La cuenta sigue activa y es de un asegurado: tras la baja no se ejecuta nada. */
async function accountIsOpen(userId) {
  const rows = await sequelize.query(
    "SELECT 1 FROM users WHERE id = :userId AND status = 'active' AND role = 'insured'",
    { replacements: { userId }, type: QueryTypes.SELECT },
  );
  return rows.length > 0;
}

/** Consentimiento vigente. `fallback`: motivo si no lo hay (REQUIRED al encolar, REVOKED al ejecutar). */
async function consentReason(ctx, fallback) {
  try {
    await consent.assertGranted(ctx);
    return null;
  } catch (error) {
    if (error?.code === 'AI_CONSENT_REQUIRED') return fallback;
    if (error?.code === 'AI_DEMO_SYNTHETIC_ONLY') return 'AI_DISABLED';
    throw error;
  }
}

/** Al encolar: IA disponible y consentimiento. Sin esto no se crea trabajo ejecutable. */
async function enqueueGuard(ctx) {
  if (provider.mode() === 'disabled') return 'AI_DISABLED';
  return consentReason(ctx, 'CONSENT_REQUIRED');
}

/** Cuota de activaciones automáticas y reserva de presupuesto para el Asistente y lo explícito. */
async function automaticReason(job) {
  if ((await queue.countAutomaticStarted(job.userId, job.id)) >= env.AGENT_AUTO_DAILY_LIMIT) return 'AUTO_LIMIT';
  // El proveedor simulado no gasta: la reserva solo importa con el proveedor real.
  if (provider.mode() !== 'live') return null;
  const { limitNano, remainingNano } = await budget.snapshot();
  const reserve = (limitNano * BigInt(env.AGENT_AUTO_BUDGET_RESERVE_PCT)) / 100n;
  return remainingNano === 0n || remainingNano < reserve ? 'BUDGET' : null;
}

/**
 * Al reclamar. `noCall`: el resultado es determinista y no usará el modelo, por lo que no consume
 * cuota ni presupuesto (solo exige cuenta abierta y consentimiento).
 */
async function runGuard(ctx, job, { noCall = false } = {}) {
  if (!(await accountIsOpen(job.userId))) return 'CONSENT_REVOKED';
  if (provider.mode() === 'disabled' && !noCall) return 'AI_DISABLED';
  const consentProblem = await consentReason(ctx, 'CONSENT_REVOKED');
  if (consentProblem) return consentProblem;
  if (noCall) return null;
  if (job.triggerMode === 'automatic') return automaticReason(job);
  try {
    await quota.assertAvailable(ctx);
  } catch (error) {
    if (error?.code === 'AI_QUOTA_EXCEEDED') return 'QUOTA';
    throw error;
  }
  return null;
}

module.exports = { accountIsOpen, enqueueGuard, runGuard };
