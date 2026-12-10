// Informe de SOLO LECTURA del consumo de IA en el proveedor, por entorno (manual y pruebas) y
// del libro de la evaluación real. No imprime credenciales ni toca datos.
//   npm run ai:spend [-- --total-cap-usd=0.10]
const path = require('node:path');
const { parseArgs } = require('node:util');
const { DEFAULT_TOTAL_CAP_USD, describeSpend, evaluateTotalCap, readSpend } = require('../evals/lib/spend');

const root = path.resolve(__dirname, '..');
const { values } = parseArgs({ options: { 'total-cap-usd': { type: 'string' } } });
const cap = values['total-cap-usd'] === undefined ? DEFAULT_TOTAL_CAP_USD : Number(values['total-cap-usd']);

async function main() {
  if (!(cap > 0)) throw new Error('--total-cap-usd debe ser un número positivo');
  const spend = await readSpend({ baseDir: root, ledgerPath: path.join(root, 'evals', '.gasto-real.json') });
  process.stdout.write('Consumo de IA registrado (USD, solo lectura):\n');
  for (const line of describeSpend(spend, cap)) process.stdout.write(`${line}\n`);
  const verdict = evaluateTotalCap({ spend, worstCaseUsd: 0, totalCapUsd: cap });
  if (!verdict.allowed) {
    process.stderr.write(`${verdict.reason}\n`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
});
