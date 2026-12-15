// Contabilidad del gasto REAL en el proveedor, sumando TODOS los entornos (manual, desarrollo y pruebas) y
// el libro de la evaluación. Solo lectura. No imprime ni devuelve credenciales: los archivos
// .env se cargan con el cargador estricto sobre un objeto aparte (no tocan process.env).
const fs = require('node:fs');
const { Client } = require('pg');
const { loadEnvFilesStrict } = require('../../src/config/env-files');

// Tope TOTAL (manual + pruebas) fijado por la responsable del proyecto, en USD.
const DEFAULT_TOTAL_CAP_USD = 0.1;
const ENVIRONMENTS = Object.freeze([
  { name: 'manual', file: '.env.manual', database: 'seguria_manual' },
  { name: 'dev', file: '.env', database: 'seguria_dev' },
  { name: 'test', file: '.env.test', database: 'seguria_test' },
]);
const READ_SQL = `SELECT COALESCE(SUM(charged_nano), 0)::text AS nano, COUNT(*)::int AS attempts,
  current_database() AS database FROM ai_provider_attempts`;

const toNano = (usd) => BigInt(Math.round(Number(usd) * 1e9));
const toUsd = (nano) => Number(nano) / 1e9;
const format = (nano) => toUsd(nano).toFixed(6);

/** Suma de `charged_nano` de UNA base, en una transacción de solo lectura. Nunca lanza con secretos. */
async function readEnvironmentSpend(environment, { baseDir, createClient = (config) => new Client(config) } = {}) {
  const { name, file, database } = environment;
  const scratch = {};
  const { missing, conflicts, unexpected } = loadEnvFilesStrict(baseDir, [file], scratch);
  if (missing.length) return { name, database, error: `falta el archivo ${file}` };
  if (conflicts.length || unexpected.length)
    return { name, database, error: `variables heredadas incompatibles con ${file}` };
  if (scratch.DB_NAME !== database) return { name, database, error: `${file} no apunta a ${database}` };
  const client = createClient({
    host: scratch.DB_HOST,
    port: Number(scratch.DB_PORT ?? 5432),
    database: scratch.DB_NAME,
    user: scratch.DB_APP_USER,
    password: scratch.DB_APP_PASSWORD,
    connectionTimeoutMillis: 5_000,
    application_name: 'seguria-ai-spend-report',
  });
  try {
    await client.connect();
    await client.query('BEGIN READ ONLY');
    const {
      rows: [row],
    } = await client.query(READ_SQL);
    await client.query('ROLLBACK');
    if (row.database !== database) return { name, database, error: `la conexión no corresponde a ${database}` };
    return { name, database, nano: BigInt(row.nano), attempts: row.attempts };
  } catch (error) {
    // Solo el código del error: el mensaje del servidor podría incluir datos de conexión.
    return { name, database, error: `no se pudo leer (${error.code ?? 'sin código'})` };
  } finally {
    await client.end().catch(() => {});
  }
}

/** Gasto acumulado del libro de la evaluación real (`evals/.gasto-real.json`). */
function readLedger(ledgerPath) {
  if (!fs.existsSync(ledgerPath)) return { nano: 0n, present: false };
  try {
    const { usd, pendiente = false } = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
    return Number.isFinite(usd) && usd >= 0
      ? { nano: toNano(usd), present: true, pending: Boolean(pendiente) }
      : { error: 'el libro de gasto no es legible' };
  } catch {
    return { error: 'el libro de gasto no es legible' };
  }
}

async function readSpend({ baseDir, ledgerPath, createClient }) {
  const environments = [];
  for (const environment of ENVIRONMENTS)
    environments.push(await readEnvironmentSpend(environment, { baseDir, createClient }));
  return { environments, ledger: readLedger(ledgerPath) };
}

/**
 * Total gastado. El libro de la evaluación registra gasto de `seguria_test` (la evaluación corre
 * ahí), por lo que ya está incluido en esa base: para no contarlo dos veces pero nunca
 * subestimar, el aporte de pruebas es el MAYOR entre la base y el libro (el libro también guarda
 * el peor caso anotado de una ejecución interrumpida).
 */
function totalSpentNano({ environments, ledger }) {
  const by = Object.fromEntries(environments.map((item) => [item.name, item.nano ?? 0n]));
  const testPart = by.test > (ledger.nano ?? 0n) ? by.test : (ledger.nano ?? 0n);
  return (by.manual ?? 0n) + (by.dev ?? 0n) + testPart;
}

/** Problemas de lectura: con cualquiera, no se puede garantizar el tope y no se inicia. */
const readProblems = ({ environments, ledger }) => [
  ...environments.filter((item) => item.error).map((item) => `${item.name}: ${item.error}`),
  ...(ledger.error ? [`libro: ${ledger.error}`] : []),
];

/**
 * ¿Cabe la etapa bajo el tope total? Falla cerrado: sin lectura completa o sin estimación no se
 * autoriza. `worstCaseUsd` es el peor caso teórico de la etapa.
 */
function evaluateTotalCap({ spend, worstCaseUsd, totalCapUsd = DEFAULT_TOTAL_CAP_USD }) {
  const problems = readProblems(spend);
  const capNano = toNano(totalCapUsd);
  const spentNano = problems.length ? 0n : totalSpentNano(spend);
  const worstNano = toNano(worstCaseUsd);
  const projected = spentNano + worstNano;
  const remaining = capNano > spentNano ? capNano - spentNano : 0n;
  const allowed = problems.length === 0 && projected <= capNano;
  let reason = null;
  if (problems.length) reason = `No se pudo verificar el gasto acumulado (${problems.join('; ')}).`;
  else if (!allowed)
    reason = `Tope total superado: gastado USD ${format(spentNano)} + peor caso USD ${format(worstNano)} = USD ${format(projected)} > USD ${format(capNano)}.`;
  return {
    allowed,
    reason,
    spentUsd: toUsd(spentNano),
    worstCaseUsd: toUsd(worstNano),
    projectedUsd: toUsd(projected),
    remainingUsd: toUsd(remaining),
    totalCapUsd: toUsd(capNano),
  };
}

/**
 * Peor caso teórico (USD) de ejecutar estos casos con DeepSeek real. Parte del peor caso medido
 * en la estimación simulada del protocolo y lo extrapola de forma lineal al máximo de llamadas
 * que el motor admite por consulta (GLOBAL.decisions), que cubre los turnos de corrección.
 * Es una cota de planificación; el tope duro lo impone la reserva atómica del presupuesto.
 */
function stageWorstCaseUsd(caseIds, estimate, limits) {
  // Carga diferida: limits.js valida el entorno al cargarse y el informe de gasto no lo necesita.
  const { AGENT_LIMITS, GLOBAL } = limits ?? require('../../src/modules/insurance-intelligence/agents/limits');
  const byId = new Map((estimate?.casos ?? []).map((item) => [item.id, item]));
  let total = 0;
  for (const id of caseIds) {
    const item = byId.get(id);
    if (!item) return { error: `la estimación no incluye el caso ${id}` };
    const calls = Math.max(1, item.llamadas ?? 1);
    const own = AGENT_LIMITS[item.agente]?.decisions ?? GLOBAL.decisions;
    const allowed = Math.max(own, GLOBAL.decisions);
    const initial = item.memoriaInicial?.costoMaximoTeoricoUsd ?? 0;
    const run = Math.max(0, (item.costoMaximoTeoricoUsd ?? 0) - initial);
    total += initial + run * Math.max(1, allowed / calls);
  }
  return { usd: Number(total.toFixed(6)) };
}

const loadEstimate = (estimatePath) =>
  fs.existsSync(estimatePath) ? JSON.parse(fs.readFileSync(estimatePath, 'utf8')) : null;

/** Líneas legibles del consumo, sin secretos. */
function describeSpend(spend, totalCapUsd = DEFAULT_TOTAL_CAP_USD) {
  const lines = spend.environments.map((item) =>
    item.error
      ? `  ${item.name.padEnd(7)} ${item.database}: ERROR ${item.error}`
      : `  ${item.name.padEnd(7)} ${item.database}: USD ${format(item.nano)} (${item.attempts} intentos)`,
  );
  lines.push(
    spend.ledger.error
      ? `  libro   .gasto-real.json: ERROR ${spend.ledger.error}`
      : `  libro   .gasto-real.json: USD ${format(spend.ledger.nano)}${spend.ledger.pending ? ' (anotación pendiente de una ejecución interrumpida)' : ''}${spend.ledger.present ? '' : ' (sin archivo)'}`,
  );
  if (!readProblems(spend).length) {
    const spent = totalSpentNano(spend);
    const cap = toNano(totalCapUsd);
    lines.push(
      `  TOTAL   USD ${format(spent)} de USD ${format(cap)} (queda USD ${format(cap > spent ? cap - spent : 0n)}; el libro y la base de pruebas se cuentan una sola vez, por el mayor)`,
    );
  }
  return lines;
}

module.exports = {
  DEFAULT_TOTAL_CAP_USD,
  ENVIRONMENTS,
  describeSpend,
  evaluateTotalCap,
  loadEstimate,
  readEnvironmentSpend,
  readLedger,
  readSpend,
  stageWorstCaseUsd,
  totalSpentNano,
};
