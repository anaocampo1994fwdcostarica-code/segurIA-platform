// Cuota diaria por titular (ADR 0024). Un candado consultivo por usuario hace atómico
// "contar y anotar": dos solicitudes simultáneas no pueden superar el límite.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../database/models');
const env = require('../../config/env');
const AppError = require('../../shared/errors/AppError');

const exceeded = () => new AppError(429, 'AI_QUOTA_EXCEEDED', 'Alcanzó el límite diario de consultas con IA');

const select = (sql, replacements, transaction) =>
  sequelize.query(sql, { replacements, transaction, type: QueryTypes.SELECT });

async function used(userId, transaction) {
  const [row] = await select(
    `SELECT count(*)::int AS total FROM ai_quota_usage
     WHERE user_id = :userId AND created_at >= now() - interval '24 hours'`,
    { userId },
    transaction,
  );
  return row.total;
}

/** Comprobación temprana (no atómica) para no leer documentos cuando ya no queda cuota. */
async function assertAvailable(ctx) {
  if ((await used(ctx.userId)) >= env.AI_DAILY_LIMIT) throw exceeded();
}

/** Consume un cupo por operación que llama al modelo. No se devuelve si la llamada falla. */
async function consume(ctx) {
  const { userId } = ctx;
  await sequelize.transaction(async (transaction) => {
    await select("SELECT pg_advisory_xact_lock(hashtextextended('ai-quota:' || :userId, 0))", { userId }, transaction);
    await select(
      `DELETE FROM ai_quota_usage WHERE user_id = :userId AND created_at < now() - interval '24 hours' RETURNING id`,
      { userId },
      transaction,
    );
    if ((await used(userId, transaction)) >= env.AI_DAILY_LIMIT) throw exceeded();
    await select('INSERT INTO ai_quota_usage (user_id) VALUES (:userId) RETURNING id', { userId }, transaction);
  });
}

module.exports = { assertAvailable, consume };
