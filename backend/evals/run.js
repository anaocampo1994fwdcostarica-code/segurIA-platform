// Ejecutor de evaluaciones. Predeterminado: SIMULADO sobre seguria_test.
//   npm run eval -- [--agent=id] [--cases=A,B] [--out=ruta.json] [--compare=ruta.json]
//   Real (requiere autorización expresa):
//   EVAL_LIVE_AUTHORIZED=si npm run eval -- --live --max-usd=0.25 [--stage=1] [--key-file=.env.manual]
//   --stage=N|todas selecciona las etapas del protocolo real (también sirve en simulado).
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs, parseEnv } = require('node:util');
const { execFileSync } = require('node:child_process');
const { acquireLiveLock } = require('./lib/live-lock');
const { checkLiveRequest } = require('./lib/live-guard');

const MAX_AUTHORIZED_USD = 0.25;
const root = path.resolve(__dirname, '..');
// Gasto real acumulado entre ejecuciones: el tope autorizado es UNO, no por invocación. Para una
// autorización nueva la responsable borra este archivo (local, no versionado).
const LEDGER = path.join(__dirname, '.gasto-real.json');
const spentBefore = () => (fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, 'utf8')).usd : 0);

const fail = (message) => {
  process.stderr.write(`${message}\n`);
  process.exit(2);
};

const { values: options } = parseArgs({
  options: {
    agent: { type: 'string' },
    cases: { type: 'string' },
    out: { type: 'string' },
    compare: { type: 'string' },
    live: { type: 'boolean', default: false },
    stage: { type: 'string' },
    'max-usd': { type: 'string' },
    'key-file': { type: 'string' },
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

/** La clave solo se toma si el modo real fue autorizado; nunca se imprime. */
function liveSettings() {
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
  return { key, budget: remaining.toFixed(9), max, spent };
}

async function main() {
  const live = options.live ? liveSettings() : null;
  process.env.NODE_ENV = 'test';
  // Carga SOLO .env.test, fuerza el simulador y claves efímeras (mismas barreras que las pruebas).
  require('../tests/setup/integration-env');
  process.env.AI_DAILY_LIMIT = '1000';
  // Solo para este proceso de evaluación: el conjunto hace cientos de peticiones desde una IP.
  process.env.RATE_LIMIT_MAX = '10000';
  if (live)
    Object.assign(process.env, { LLM_PROVIDER: 'deepseek', DEEPSEEK_API_KEY: live.key, AI_BUDGET_USD: live.budget });

  const { sequelize } = require('../src/database/models');
  const { assertTestDatabase } = require('../tests/support/assert-test-database');
  const { STAGES, buildReport, loadCases, runCases } = require('./lib/runner');
  await assertTestDatabase(sequelize);

  // El modo real sigue siempre el protocolo por etapas salvo que se pidan casos concretos.
  const stage = options.stage ?? (live && !options.cases && !options.agent ? 'todas' : null);
  if (stage && stage !== 'todas' && !STAGES[stage]) fail('Etapa desconocida (1 a 4 o «todas»).');
  const staged = stage && (stage === 'todas' ? Object.values(STAGES).flat() : STAGES[stage]);
  const ids = staged ?? options.cases?.split(',').map((id) => id.trim());
  const loaded = loadCases({ agent: options.agent, ids });
  const cases = staged ? staged.map((id) => loaded.cases.find((c) => c.id === id)).filter(Boolean) : loaded.cases;
  const { datasetHash } = loaded;
  if (!cases.length) fail('Ningún caso coincide con la selección.');

  let stop = false;
  if (live) {
    // Contador propio de esta evaluación en seguria_test: el tope lo impone la reserva atómica.
    await sequelize.query('UPDATE ai_budget SET committed_nano = 0, updated_at = now() WHERE id = 1');
    // Anotación pesimista: si el proceso muere, el tope consta consumido hasta revisarlo.
    fs.writeFileSync(LEDGER, JSON.stringify({ usd: live.max, pendiente: true }));
    process.on('SIGINT', () => {
      stop = true;
      process.stdout.write('\nDetención solicitada: no se inicia otro caso.\n');
    });
  }

  const committed = async () => {
    const [[row]] = await sequelize.query('SELECT committed_nano::text AS nano FROM ai_budget WHERE id = 1');
    return Number(row.nano) / 1e9;
  };
  const record = async () => fs.writeFileSync(LEDGER, JSON.stringify({ usd: live.spent + (await committed()) }));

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
    const used = await committed();
    report.presupuesto = {
      topeAutorizadoUsd: live.max,
      consumidoAntesUsd: live.spent,
      consumidoEnEstaEjecucionUsd: used,
      detenido: stop,
    };
  }

  const stamp = report.generadoEn.replace(/[-:]/g, '').slice(0, 13);
  const out = path.resolve(root, options.out ?? `evals/reports/${report.modo}-${stamp}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);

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
