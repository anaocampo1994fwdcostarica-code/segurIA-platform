// Panel «Motor de inteligencia artificial» (ADR 0034 §10). Lee SOLO datos reales y agregados:
// agent_runs, agent_jobs, ai_provider_attempts y ai_budget. Ninguna consulta selecciona contenido
// cifrado, conversaciones, memoria, prompts ni identificadores de titular; los códigos de error se
// filtran contra una lista blanca y de `steps` solo se lee herramienta + resultado de las llamadas.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../../database/models');
const env = require('../../../config/env');
const AppError = require('../../../shared/errors/AppError');
const { usdToNano } = require('../../../config/ai-pricing');
const { AGENT_IDS } = require('../agents/ids');
const provider = require('../deepseek.service');
const { KNOWN_ERROR_CODES } = require('./constants');

const WINDOWS = new Set([1, 7, 30]);
const LABELS = Object.freeze({
  policy_reader: 'PolicyReader',
  coverage_ai: 'CoverageAI',
  exclusion_ai: 'ExclusionAI',
  cost_advisor: 'CostAdvisor',
  document_check: 'DocumentCheck',
  seguro_chat: 'SeguroChat',
  claim_assistant: 'ClaimAssistant',
  financial_insights: 'FinancialInsights',
});
// Cálculo y verificación en código; el modelo solo explica (23 §10 bis).
const HYBRID = new Set(['cost_advisor', 'document_check', 'financial_insights']);
const SUCCEEDED_STOPS = ['final', 'clarification', 'abstention'];
const PRIVACY = 'Sin contenido de documentos, conversaciones, memoria ni prompts. Solo conteos y códigos técnicos.';

const select = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

/** nano-USD (entero) -> cadena decimal exacta con 9 decimales. */
function nanoToUsd(nano) {
  const value = BigInt(nano ?? 0);
  return `${value / 1_000_000_000n}.${(value % 1_000_000_000n).toString().padStart(9, '0')}`;
}

const byAgent = (rows, pick) => {
  const map = new Map();
  for (const row of rows) {
    const list = map.get(row.agent) ?? [];
    list.push(pick(row));
    map.set(row.agent, list);
  }
  return map;
};

const countMap = (entries = []) => Object.fromEntries(entries);

async function getEngineOverview(ctx, { days = 7 } = {}) {
  if (ctx?.role !== 'platform_admin') throw new AppError(403, 'FORBIDDEN', 'Acceso no permitido');
  if (!WINDOWS.has(days)) throw new AppError(400, 'VALIDATION_ERROR', 'La ventana debe ser 1, 7 o 30 días');
  const window = { days };
  const since = 'created_at >= now() - make_interval(days => :days)';

  const [runs, stops, errors, tools, costs, jobStatus, jobSkips, jobTriggers, queueRows, budgetRows] =
    await Promise.all([
      select(
        `SELECT agent, count(*)::int AS runs,
         count(*) FILTER (WHERE stop_reason = ANY(CAST(:ok AS text[])))::int AS succeeded,
         count(*) FILTER (WHERE is_simulated)::int AS simulated,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY latency_ms) AS p50,
         percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms) AS p95,
         coalesce(sum(input_tokens), 0)::bigint AS input_tokens, coalesce(sum(output_tokens), 0)::bigint AS output_tokens
       FROM agent_runs WHERE ${since} GROUP BY agent`,
        { ...window, ok: `{${SUCCEEDED_STOPS.join(',')}}` },
      ),
      select(
        `SELECT agent, stop_reason, count(*)::int AS total FROM agent_runs WHERE ${since} GROUP BY agent, stop_reason`,
        window,
      ),
      select(
        `SELECT agent, error_code, count(*)::int AS total FROM agent_runs
       WHERE ${since} AND error_code IS NOT NULL GROUP BY agent, error_code`,
        window,
      ),
      select(
        `SELECT r.agent, s->>'tool' AS tool, count(*)::int AS calls,
         count(*) FILTER (WHERE (s->>'ok') = 'false')::int AS failed
       FROM agent_runs r CROSS JOIN LATERAL jsonb_array_elements(r.steps) AS s
       WHERE r.${since} AND s->>'kind' = 'tool' GROUP BY r.agent, s->>'tool'`,
        window,
      ),
      select(
        `SELECT agent, coalesce(sum(charged_nano), 0)::text AS nano FROM ai_provider_attempts
       WHERE ${since} GROUP BY agent`,
        window,
      ),
      select(
        `SELECT agent, status, count(*)::int AS total FROM agent_jobs WHERE ${since} GROUP BY agent, status`,
        window,
      ),
      select(
        `SELECT agent, skip_reason, count(*)::int AS total FROM agent_jobs
       WHERE ${since} AND skip_reason IS NOT NULL GROUP BY agent, skip_reason`,
        window,
      ),
      select(
        `SELECT agent, trigger_event, count(*)::int AS total FROM agent_jobs WHERE ${since} GROUP BY agent, trigger_event`,
        window,
      ),
      select(
        `SELECT count(*) FILTER (WHERE status = 'queued')::int AS queued,
         count(*) FILTER (WHERE status = 'running')::int AS running,
         count(*) FILTER (WHERE error_code = 'JOB_ORPHANED' AND ${since})::int AS orphaned,
         floor(extract(epoch FROM now() - min(created_at) FILTER (WHERE status = 'queued')))::int AS oldest
       FROM agent_jobs`,
        window,
      ),
      select('SELECT committed_nano::text AS committed FROM ai_budget WHERE id = 1'),
    ]);

  const stopRows = byAgent(stops, (row) => [row.stop_reason, row.total]);
  const errorRows = byAgent(
    errors.filter((row) => KNOWN_ERROR_CODES.has(row.error_code)),
    (row) => ({ code: row.error_code, count: row.total }),
  );
  const toolRows = byAgent(tools, (row) => ({ tool: row.tool, calls: row.calls, failed: row.failed }));
  const statusRows = byAgent(jobStatus, (row) => [row.status, row.total]);
  const skipRows = byAgent(jobSkips, (row) => [row.skip_reason, row.total]);
  const triggerRows = byAgent(jobTriggers, (row) => [row.trigger_event, row.total]);
  const runByAgent = new Map(runs.map((row) => [row.agent, row]));
  const costByAgent = new Map(costs.map((row) => [row.agent, row.nano]));

  const agents = AGENT_IDS.map((agent) => {
    const row = runByAgent.get(agent);
    const total = row?.runs ?? 0;
    const round = (value) => (value === null || value === undefined ? null : Math.round(Number(value)));
    return {
      agent,
      label: LABELS[agent],
      kind: HYBRID.has(agent) ? 'hybrid' : 'model',
      runs: total,
      succeeded: row?.succeeded ?? 0,
      failed: total - (row?.succeeded ?? 0),
      successRate: total === 0 ? null : row.succeeded / total,
      origin: { live: total - (row?.simulated ?? 0), simulated: row?.simulated ?? 0 },
      durationMs: { p50: round(row?.p50), p95: round(row?.p95) },
      tokens: { input: Number(row?.input_tokens ?? 0), output: Number(row?.output_tokens ?? 0) },
      costUsd: nanoToUsd(costByAgent.get(agent) ?? 0),
      stopReasons: countMap(stopRows.get(agent)),
      errorCodes: (errorRows.get(agent) ?? []).sort((a, b) => b.count - a.count),
      tools: (toolRows.get(agent) ?? []).sort((a, b) => b.calls - a.calls),
      jobs: {
        byStatus: countMap(statusRows.get(agent)),
        skipReasons: countMap(skipRows.get(agent)),
        byTrigger: countMap(triggerRows.get(agent)),
      },
    };
  });

  const limitNano = usdToNano(env.AI_BUDGET_USD);
  const committedNano = BigInt(budgetRows[0]?.committed ?? '0');
  const [queue] = queueRows;
  return {
    windowDays: days,
    provider: {
      configured: env.LLM_PROVIDER === 'deepseek' ? 'deepseek' : env.LLM_PROVIDER,
      mode: provider.mode(),
      realExecution: env.AI_REAL_EXECUTION,
    },
    budget: {
      limitUsd: nanoToUsd(limitNano),
      committedUsd: nanoToUsd(committedNano),
      remainingUsd: nanoToUsd(limitNano > committedNano ? limitNano - committedNano : 0n),
      autoReservePct: env.AGENT_AUTO_BUDGET_RESERVE_PCT,
    },
    queue: {
      queued: queue?.queued ?? 0,
      running: queue?.running ?? 0,
      orphanedRecovered: queue?.orphaned ?? 0,
      oldestQueuedAgeSec: queue?.oldest ?? null,
    },
    agents,
    privacy: PRIVACY,
  };
}

module.exports = { getEngineOverview };
