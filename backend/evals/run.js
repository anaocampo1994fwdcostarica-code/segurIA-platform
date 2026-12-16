// Ejecutor de evaluaciones. Predeterminado: SIMULADO sobre seguria_test.
//   npm run eval -- [--suite=base|social|asistencia] [--agent=id] [--cases=A,B] [--out=ruta.json] [--compare=ruta.json]
//   Real (requiere autorización expresa):
//   EVAL_LIVE_AUTHORIZED=si npm run eval -- --live --max-usd=0.25 [--stage=1] [--key-file=.env.manual]
//   --total-cap-usd=0.10 tope TOTAL (manual + pruebas) de gasto real; no se inicia si lo supera.
//   --stage=N|todas selecciona las etapas del protocolo real (también sirve en simulado).
// Los casos ejercitan cada agente de forma directa y medible: los eventos de negocio (ADR 0034)
// no deben encolar trabajos paralelos que mezclen llamadas. Debe fijarse antes de cargar la app.
process.env.AGENT_JOBS_ENABLED = 'false';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseArgs, parseEnv } = require('node:util');
const { execFileSync } = require('node:child_process');
const { acquireLiveLock } = require('./lib/live-lock');
const { checkLiveRequest } = require('./lib/live-guard');
const spendLib = require('./lib/spend');
const { STAGES } = require('./lib/stages');
const { writeReport } = require('./lib/report-file');

const MAX_AUTHORIZED_USD = 0.25;
const root = path.resolve(__dirname, '..');
// Gasto real acumulado entre ejecuciones: el tope autorizado es UNO, no por invocación. Para una
// autorización nueva la responsable borra este archivo (local, no versionado).
const LEDGER = path.join(__dirname, '.gasto-real.json');
const ESTIMATE = path.join(__dirname, 'reports', 'estimacion-protocolo-real.json');
const spentBefore = () => (fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, 'utf8')).usd : 0);

const fail = (message) => {
  process.stderr.write(`${message}\n`);
  process.exit(2);
};

const { values: options } = parseArgs({
  options: {
    agent: { type: 'string' },
    cases: { type: 'string' },
    suite: { type: 'string', default: 'base' },
    out: { type: 'string' },
    compare: { type: 'string' },
    live: { type: 'boolean', default: false },
    stage: { type: 'string' },
    'max-usd': { type: 'string' },
    'key-file': { type: 'string' },
    'total-cap-usd': { type: 'string' },
  },
});

let releaseLiveLock;
if (options.live) {
  try {
    releaseLiveLock = acquireLiveLock(`${LEDGER}.lock`);
    process.on('exit', releaseLiveLock);
  } catch (error) {
    fail(error.code === 'EVAL_LIVE_BUSY' ? error.message : 'No se pudo adquirir el bloqueo del modo real.');
  }
}

// Los límites se leen en un proceso aparte con el entorno de pruebas: cargar el motor aquí fijaría el
// proveedor simulado en este proceso antes de configurar el modo real.
function engineLimits() {
  const script =
    "process.env.NODE_ENV='test';require('./tests/setup/integration-env');const l=require('./src/modules/insurance-intelligence/agents/limits');process.stdout.write(JSON.stringify({AGENT_LIMITS:l.AGENT_LIMITS,GLOBAL:l.GLOBAL}))";
  return JSON.parse(execFileSync(process.execPath, ['-e', script], { cwd: root, encoding: 'utf8' }));
}

/** La clave solo se toma si el modo real fue autorizado; nunca se imprime. */
async function liveSettings() {
  const refusal = checkLiveRequest(process.env, options['max-usd'], MAX_AUTHORIZED_USD);
  if (refusal) fail(refusal);
  const max = Number(options['max-usd']);
  let key = process.env.DEEPSEEK_API_KEY;
  if (options['key-file'])
    key = parseEnv(fs.readFileSync(path.resolve(root, options['key-file']), 'utf8')).DEEPSEEK_API_KEY;
  if (!key) fail('Falta la clave del proveedor (DEEPSEEK_API_KEY o --key-file).');
  const spent = spentBefore();
  const remaining = max - spent;
  if (!(remaining > 0)) fail(`El tope autorizado ya se consumió (USD ${spent}).`);
  const totalCap =
    options['total-cap-usd'] === undefined ? spendLib.DEFAULT_TOTAL_CAP_USD : Number(options['total-cap-usd']);
  if (!(totalCap > 0)) fail('--total-cap-usd debe ser un número positivo.');

  // Verificación previa del tope TOTAL entre entornos (antes de cargar el motor y de conectar a
  // la base de evaluación). Falla cerrado: sin lectura completa, sin estimación o con el peor
  // caso por encima del tope no se inicia y nunca se llama al proveedor.
  const estimate = spendLib.loadEstimate(ESTIMATE);
  const staged = options.stage ?? (!options.cases && !options.agent ? 'todas' : null);
  if (staged && staged !== 'todas' && !STAGES[staged]) fail('Etapa desconocida (1 a 4 o «todas»).');
  const ids = staged
    ? staged === 'todas'
      ? Object.values(STAGES).flat()
      : STAGES[staged]
    : (options.cases?.split(',').map((id) => id.trim()) ??
      (estimate?.casos ?? []).filter((c) => c.agente === options.agent).map((c) => c.id));
  const worst = estimate
    ? spendLib.stageWorstCaseUsd(ids, estimate, engineLimits())
    : {
        error:
          'falta la estimación del protocolo (npm run eval -- --stage=todas --out=evals/reports/estimacion-protocolo-real.json)',
      };
  if (worst.error) fail(`No se puede calcular el peor caso de la selección: ${worst.error}.`);
  const spend = await spendLib.readSpend({ baseDir: root, ledgerPath: LEDGER });
  const verdict = spendLib.evaluateTotalCap({ spend, worstCaseUsd: worst.usd, totalCapUsd: totalCap });
  const say = (line) => process.stdout.write(`${line}\n`);
  say('Gasto real acumulado (solo lectura):');
  for (const line of spendLib.describeSpend(spend, totalCap)) say(line);
  say(`  Peor caso teórico de la selección: USD ${worst.usd.toFixed(6)} (tope total USD ${totalCap})`);
  if (!verdict.allowed) fail(verdict.reason);
  // La reserva atómica nunca dejará gastar más que el remanente de ambos topes.
  const budget = Math.min(remaining, verdict.remainingUsd);
  return { key, budget: budget.toFixed(9), max, spent, totalCap };
}

async function main() {
  const live = options.live ? await liveSettings() : null;
  process.env.NODE_ENV = 'test';
  // Carga SOLO .env.test, fuerza el simulador y claves efímeras (mismas barreras que las pruebas).
  require('../tests/setup/integration-env');
  process.env.AI_DAILY_LIMIT = '1000';
  // Solo para este proceso de evaluación: el conjunto hace cientos de peticiones desde una IP.
  process.env.RATE_LIMIT_MAX = '10000';
  if (live)
    Object.assign(process.env, {
      LLM_PROVIDER: 'deepseek',
      DEEPSEEK_API_KEY: live.key,
      // ADR 0035: la evaluación real ya exige autorización expresa (live-guard) y comparte el tope total.
      AI_REAL_EXECUTION: 'automatic',
      AI_TOTAL_CAP_USD: String(live.totalCap),
      AI_SHARED_LEDGER_FILE:
        process.env.AI_SHARED_LEDGER_FILE ||
        path.join(process.env.LOCALAPPDATA ?? os.homedir(), 'SegurIA', 'ai-ledger.jsonl'),
    });

  const { sequelize } = require('../src/database/models');
  const { assertTestDatabase } = require('../tests/support/assert-test-database');
  const { STAGES, buildReport, loadCases, runCases } = require('./lib/runner');
  await assertTestDatabase(sequelize);

  // El modo real sigue siempre el protocolo por etapas salvo que se pidan casos concretos.
  const stage = options.stage ?? (live && !options.cases && !options.agent ? 'todas' : null);
  if (stage && stage !== 'todas' && !STAGES[stage]) fail('Etapa desconocida (1 a 4 o «todas»).');
  const staged = stage && (stage === 'todas' ? Object.values(STAGES).flat() : STAGES[stage]);
  const ids = staged ?? options.cases?.split(',').map((id) => id.trim());
  if (!['base', 'social', 'asistencia'].includes(options.suite))
    fail('Suite desconocida («base», «social» o «asistencia»).');
  if (live && options.suite !== 'base') fail('Las suites social y asistencia solo se ejecutan en simulado.');
  const loaded = loadCases({ agent: options.agent, ids, suite: options.suite });
  const cases = staged ? staged.map((id) => loaded.cases.find((c) => c.id === id)).filter(Boolean) : loaded.cases;
  const { datasetHash } = loaded;
  if (!cases.length) fail('Ningún caso coincide con la selección.');

  const committed = async () => {
    const [[row]] = await sequelize.query('SELECT committed_nano::text AS nano FROM ai_budget WHERE id = 1');
    return Number(row.nano) / 1e9;
  };
  // El contador de la base NO se reinicia (es parte del registro de consumo): se mide por diferencia.
  const committedAtStart = live ? await committed() : 0;
  const usedNow = async () => Math.max(0, (await committed()) - committedAtStart);

  let stop = false;
  if (live) {
    // Tope de esta ejecución: lo ya comprometido en la base más el remanente autorizado.
    process.env.AI_BUDGET_USD = (committedAtStart + Number(live.budget)).toFixed(9);
    // Anotación pesimista: si el proceso muere, el tope consta consumido hasta revisarlo.
    fs.writeFileSync(LEDGER, JSON.stringify({ usd: live.max, pendiente: true }));
    process.on('SIGINT', () => {
      stop = true;
      process.stdout.write('\nDetención solicitada: no se inicia otro caso.\n');
    });
  }

  const record = async () => fs.writeFileSync(LEDGER, JSON.stringify({ usd: live.spent + (await usedNow()) }));

  const results = await runCases({
    cases,
    shouldStop: () => stop,
    onResult: async (r) => {
      const failed = r.comprobaciones.filter((c) => !c.ok).map((c) => c.name);
      process.stdout.write(`${r.aprobado ? 'OK  ' : 'FALLA'} ${r.id} ${r.observado.estado} ${failed.join('; ')}\n`);
      // En modo real se detiene ante presupuesto agotado o un contrato que el proveedor no cumple.
      // En modo real cualquier fallo del proveedor o del presupuesto detiene el consumo.
      if (
        live &&
        /AI_(?!CONSENT)[A-Z_]+|provider_error|no_ejecutado/.test(`${r.observado.estado} ${r.observado.error}`)
      )
        stop = true;
      // Compatibilidad: el modelo pide una herramienta, recibe su resultado y decide después.
      if (live && r.id === STAGES[1][0] && !(r.observado.herramientas.length && r.observado.decisiones.length > 1)) {
        stop = true;
        process.stdout.write('El contrato de herramientas no se cumplió: se detiene el consumo.\n');
      }
    },
  });

  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const engine = `${git('rev-parse', '--short', 'HEAD')}${git('status', '--porcelain', '--', 'src', 'evals/lib') ? '+cambios' : ''}`;
  const report = buildReport(results, {
    datasetHash,
    engine,
    selection: { agente: options.agent ?? null, casos: ids ?? null },
  });
  if (live) {
    await record();
    const used = await usedNow();
    report.presupuesto = {
      topeAutorizadoUsd: live.max,
      consumidoAntesUsd: live.spent,
      consumidoEnEstaEjecucionUsd: used,
      detenido: stop,
    };
  }

  const content = `${JSON.stringify(report, null, 2)}\n`;
  const out = writeReport(
    { root, out: options.out, mode: report.modo, generatedAt: report.generadoEn, live: Boolean(live) },
    content,
  );

  process.stdout.write(`\nModo ${report.modo} · modelo ${report.modelo} · motor ${engine} · conjunto ${datasetHash}\n`);
  for (const [key, metric] of Object.entries(report.resumen)) {
    if (key === 'operacion') continue;
    const value = metric.valor === null ? 'n/a' : `${(metric.valor * 100).toFixed(1)} %`;
    process.stdout.write(
      `  ${metric.label.padEnd(40)} ${value.padStart(8)}  (${metric.aprobadas}/${metric.aplicables})\n`,
    );
  }
  process.stdout.write(`  ${JSON.stringify(report.resumen.operacion)}\n`);
  if (report.presupuesto) process.stdout.write(`  Presupuesto: ${JSON.stringify(report.presupuesto)}\n`);

  if (options.compare) {
    const before = JSON.parse(fs.readFileSync(path.resolve(root, options.compare), 'utf8'));
    const previous = new Map(before.casos.map((c) => [c.id, c.aprobado]));
    const changed = results.filter((r) => previous.has(r.id) && previous.get(r.id) !== r.aprobado);
    process.stdout.write(`\nComparación con ${options.compare} (${before.modo}, ${before.motor.commit}):\n`);
    for (const r of changed) process.stdout.write(`  ${r.id}: ${r.aprobado ? 'ahora aprueba' : 'ahora FALLA'}\n`);
    if (!changed.length) process.stdout.write('  Sin cambios por caso.\n');
  }
  process.stdout.write(`\nInforme: ${path.relative(root, out)}\n`);
  await sequelize.close();
}

main().catch((error) => {
  process.stderr.write(`La evaluación no terminó: ${error.message}\n`);
  process.exit(1);
});
