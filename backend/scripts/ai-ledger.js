// Libro compartido del gasto real (ADR 0035).
//   npm run ai:ledger -- status
//   npm run ai:ledger -- init --confirm      (línea base = gasto verificado de las bases y del libro de evaluación)
// `init` solo lo ejecuta la responsable al autorizar IA real. Nunca sobrescribe ni borra registros.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseArgs } = require('node:util');
const ledger = require('../src/modules/insurance-intelligence/shared-ledger');
const spendLib = require('../evals/lib/spend');

const root = path.resolve(__dirname, '..');
const file =
  process.env.AI_SHARED_LEDGER_FILE ||
  path.join(process.env.LOCALAPPDATA ?? os.homedir(), 'SegurIA', 'ai-ledger.jsonl');
const { values, positionals } = parseArgs({ allowPositionals: true, options: { confirm: { type: 'boolean' } } });
const usd = (value) => (Number(value) / 1e9).toFixed(6);

async function main() {
  const [command = 'status'] = positionals;
  if (command === 'status') {
    if (!fs.existsSync(file)) {
      process.stdout.write(`Sin libro compartido en ${file}: la IA real no puede ejecutarse.\n`);
      return;
    }
    const { baselineNano, totalNano } = ledger.read(file);
    process.stdout.write(`Libro ${file}\n  línea base USD ${usd(baselineNano)}\n  total       USD ${usd(totalNano)}\n`);
    return;
  }
  if (command !== 'init' || !values.confirm) throw new Error('Use: status | init --confirm');
  const spend = await spendLib.readSpend({ baseDir: root, ledgerPath: path.join(root, 'evals', '.gasto-real.json') });
  const verdict = spendLib.evaluateTotalCap({ spend, worstCaseUsd: 0, totalCapUsd: 1_000_000 });
  if (!verdict.allowed) throw new Error(verdict.reason);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const baselineNano = BigInt(Math.round(verdict.spentUsd * 1e9));
  ledger.init(file, { baselineNano, note: 'Gasto verificado en las bases locales y el libro de evaluación' });
  process.stdout.write(`Libro creado en ${file} con línea base USD ${usd(baselineNano)}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
});
