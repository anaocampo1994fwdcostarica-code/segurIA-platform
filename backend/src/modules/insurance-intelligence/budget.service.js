// Presupuesto global de IA (ADR 0024): reserva atómica antes de llamar y reconciliación después.
// El bloqueo de la fila única de ai_budget serializa las reservas simultáneas.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../database/models');
const env = require('../../config/env');
const AppError = require('../../shared/errors/AppError');
const { costNano, estimateNano, usdToNano } = require('../../config/ai-pricing');

const exhausted = () =>
  new AppError(429, 'AI_BUDGET_EXHAUSTED', 'Se agotó el presupuesto de IA configurado. No se consultó al proveedor');

const select = (sql, replacements, transaction) =>
  sequelize.query(sql, { replacements, transaction, type: QueryTypes.SELECT });

/** Reserva el costo máximo del intento. Sin saldo suficiente no se registra nada. */
async function reserve({ operationId, attempt, agent, model, thinking, amountNano }) {
  const amount = amountNano.toString();
  return sequelize.transaction(async (transaction) => {
    const updated = await select(
      `UPDATE ai_budget SET committed_nano = committed_nano + CAST(:amount AS bigint), updated_at = now()
       WHERE id = 1 AND committed_nano + CAST(:amount AS bigint) <= CAST(:limit AS bigint) RETURNING id`,
      { amount, limit: usdToNano(env.AI_BUDGET_USD).toString() },
      transaction,
    );
    if (updated.length === 0) throw exhausted();
    const [row] = await select(
      `INSERT INTO ai_provider_attempts (operation_id, attempt, agent, model, thinking, reserved_nano, charged_nano)
       VALUES (:operationId, :attempt, :agent, :model, :thinking, CAST(:amount AS bigint), CAST(:amount AS bigint))
       RETURNING id`,
      { operationId, attempt, agent, model, thinking, amount },
      transaction,
    );
    return { id: row.id, model, amountNano };
  });
}

/**
 * Cierra una reserva. `status`: settled (consumo informado), released (rechazo no facturado) o
 * uncertain (se cobra la reserva completa). Repetir la llamada no vuelve a ajustar el saldo.
 * Devuelve cómo quedó, para que el medidor de la ejecución use la misma cifra.
 */
async function settle(reservation, { status, outcome, usage }) {
  let final = status;
  let charged = reservation.amountNano;
  if (status === 'released') charged = 0n;
  if (status === 'settled') {
    const cost = costNano(reservation.model, usage);
    if (cost === null) final = 'uncertain';
    else charged = cost;
  }
  const known = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : null);
  await sequelize.transaction(async (transaction) => {
    const closed = await select(
      `UPDATE ai_provider_attempts SET status = :final, outcome = :outcome, charged_nano = CAST(:charged AS bigint),
         input_tokens = :input, cached_input_tokens = :cached, output_tokens = :output,
         reasoning_tokens = :reasoning, settled_at = now()
       WHERE id = :id AND status = 'reserved' RETURNING reserved_nano::text AS reserved`,
      {
        id: reservation.id,
        final,
        outcome: outcome.slice(0, 24),
        charged: charged.toString(),
        input: known(usage?.prompt_tokens),
        cached: known(usage?.prompt_cache_hit_tokens),
        output: known(usage?.completion_tokens),
        reasoning: known(usage?.completion_tokens_details?.reasoning_tokens),
      },
      transaction,
    );
    if (closed.length === 0) return;
    await select(
      `UPDATE ai_budget SET committed_nano = committed_nano + CAST(:delta AS bigint), updated_at = now()
       WHERE id = 1 RETURNING id`,
      { delta: (charged - BigInt(closed[0].reserved)).toString() },
      transaction,
    );
  });
  return { status: final, chargedNano: charged };
}

/** ¿Queda saldo para al menos una consulta corta? Solo informativo: la reserva decide. */
async function hasFunds() {
  const smallest = estimateNano(env.LLM_MODEL, { inputTokens: 1000, maxTokens: 2048 });
  const [row] = await select('SELECT committed_nano::text AS committed FROM ai_budget WHERE id = 1', {});
  return BigInt(row.committed) + smallest <= usdToNano(env.AI_BUDGET_USD);
}

module.exports = { hasFunds, reserve, settle };
