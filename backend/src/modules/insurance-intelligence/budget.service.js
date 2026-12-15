// Presupuesto global de IA (ADR 0024): reserva atómica antes de llamar y reconciliación después.
// El bloqueo de la fila única de ai_budget serializa las reservas simultáneas.
const fs = require('node:fs');
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../database/models');
const env = require('../../config/env');
const AppError = require('../../shared/errors/AppError');
const { costNano, estimateNano, usdToNano } = require('../../config/ai-pricing');
const sharedLedger = require('./shared-ledger');

// A la persona siempre le llega el mismo error; el motivo real va al registro del servidor, sin rutas
// ni valores, para distinguir un tope agotado de un libro de gasto que falla cerrado.
function exhausted(reason) {
  // eslint-disable-next-line no-console -- motivo sin rutas, valores ni datos del titular
  if (reason) console.warn(`Presupuesto de IA rechazado: ${reason}`);
  return new AppError(
    429,
    'AI_BUDGET_EXHAUSTED',
    'Se agotó el presupuesto de IA configurado. No se consultó al proveedor',
  );
}

/** Motivo apto para el registro: los problemas del libro ya son mensajes sin rutas; el resto, solo el código. */
const ledgerReason = (error) =>
  error?.code === 'LEDGER_UNAVAILABLE' ? error.message : `error ${error?.code ?? error?.name ?? 'desconocido'}`;

/**
 * Gasto de OTRAS bases conocido por el libro local de la evaluación real (nano-USD). Sin archivo
 * configurado o inexistente: 0. Ilegible: falla cerrado (se trata como presupuesto agotado).
 */
function externalSpentNano() {
  const file = env.AI_EXTERNAL_LEDGER_FILE;
  if (!file || !fs.existsSync(file)) return 0n;
  try {
    const { usd } = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Number.isFinite(usd) || usd < 0) throw new Error('libro inválido');
    return BigInt(Math.round(usd * 1e9));
  } catch {
    throw exhausted('el libro de gasto externo (AI_EXTERNAL_LEDGER_FILE) no es legible');
  }
}

/** Tope efectivo de ESTA base: el presupuesto menos lo ya gastado en otras (nunca negativo). */
function effectiveLimitNano() {
  const limit = usdToNano(env.AI_BUDGET_USD);
  const external = externalSpentNano();
  return limit > external ? limit - external : 0n;
}

const select = (sql, replacements, transaction) =>
  sequelize.query(sql, { replacements, transaction, type: QueryTypes.SELECT });

/** Anota primero en el libro compartido: si la base falla después, el gasto queda contado de más. */
async function reserveShared(id, amountNano) {
  const file = env.AI_SHARED_LEDGER_FILE;
  if (!file) return null;
  let fits;
  try {
    const capNano = usdToNano(env.AI_TOTAL_CAP_USD);
    fits = await sharedLedger.reserve(file, { id, amountNano, capNano, database: env.DB_NAME });
  } catch (error) {
    throw exhausted(`libro de gasto compartido (AI_SHARED_LEDGER_FILE): ${ledgerReason(error)}`);
  }
  if (!fits) throw exhausted('se alcanzó el tope total del libro de gasto compartido (AI_TOTAL_CAP_USD)');
  return id;
}

/** Si la anotación falla, la reserva completa sigue contando: nunca se subestima. */
async function settleShared(id, chargedNano) {
  if (id) await sharedLedger.settle(env.AI_SHARED_LEDGER_FILE, { id, chargedNano }).catch(() => {});
}

/** Reserva el costo máximo del intento. Sin saldo suficiente no se registra nada. */
async function reserve({ operationId, attempt, agent, model, thinking, amountNano }) {
  const amount = amountNano.toString();
  const limit = effectiveLimitNano().toString();
  const sharedId = await reserveShared(`${operationId}:${attempt}`, amountNano);
  const local = sequelize.transaction(async (transaction) => {
    const updated = await select(
      `UPDATE ai_budget SET committed_nano = committed_nano + CAST(:amount AS bigint), updated_at = now()
       WHERE id = 1 AND committed_nano + CAST(:amount AS bigint) <= CAST(:limit AS bigint) RETURNING id`,
      { amount, limit },
      transaction,
    );
    if (updated.length === 0) throw exhausted('la reserva no cabe bajo AI_BUDGET_USD en la tabla ai_budget');
    const [row] = await select(
      `INSERT INTO ai_provider_attempts (operation_id, attempt, agent, model, thinking, reserved_nano, charged_nano)
       VALUES (:operationId, :attempt, :agent, :model, :thinking, CAST(:amount AS bigint), CAST(:amount AS bigint))
       RETURNING id`,
      { operationId, attempt, agent, model, thinking, amount },
      transaction,
    );
    return { id: row.id, model, amountNano, ...(sharedId && { sharedId }) };
  });
  try {
    return await local;
  } catch (error) {
    // La base rechazó la reserva: no se envió nada, así que no cuenta en el libro.
    if (error?.code === 'AI_BUDGET_EXHAUSTED') await settleShared(sharedId, 0n);
    throw error;
  }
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
  await settleShared(reservation.sharedId, charged);
  return { status: final, chargedNano: charged };
}

/** ¿Queda saldo para al menos una consulta corta? Solo informativo: la reserva decide. */
async function hasFunds() {
  const smallest = estimateNano(env.LLM_MODEL, { inputTokens: 1000, maxTokens: 2048 });
  const [row] = await select('SELECT committed_nano::text AS committed FROM ai_budget WHERE id = 1', {});
  let limit;
  try {
    limit = effectiveLimitNano();
  } catch {
    return false;
  }
  return BigInt(row.committed) + smallest <= limit;
}

/** Saldo del presupuesto global, para decidir si una activación automática puede gastar. */
async function snapshot() {
  const [row] = await select('SELECT committed_nano::text AS committed FROM ai_budget WHERE id = 1', {});
  const limitNano = effectiveLimitNano();
  const committedNano = BigInt(row?.committed ?? '0');
  return { limitNano, committedNano, remainingNano: limitNano > committedNano ? limitNano - committedNano : 0n };
}

module.exports = { hasFunds, reserve, settle, snapshot };
