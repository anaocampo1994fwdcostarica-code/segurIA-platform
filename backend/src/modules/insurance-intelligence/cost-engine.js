// Motor de cálculo de «Estimar costos». Determinista, en céntimos enteros; la IA nunca calcula.
// No impone una fórmula universal: recibe los parámetros ya resueltos de la póliza (con su orden de
// aplicación) y cada concepto se aplica UNA sola vez. La cobertura % y el coaseguro son el mismo
// concepto visto desde lados opuestos, por eso el motor solo recibe el % a cargo del asegurado.
const cents = (value) => Math.round(Number(value) * 100);
const fromCents = (value) => (value / 100).toFixed(2);
const percentOf = (base, percent) => Math.round((base * Math.round(Number(percent) * 100)) / 10_000);

const ORDERS = new Set(['deductible_first', 'coinsurance_first']);

/**
 * @param {object} input
 * @param {'CRC'|'USD'} input.currency
 * @param {string} input.amount costo del servicio
 * @param {'in'|'out'} input.modality dentro de la red (pago directo) o fuera (reembolso)
 * @param {string|null} input.recognizedTariff tarifa reconocida; null = se parte del monto facturado
 * @param {string} input.deductiblePending deducible que aún falta cubrir
 * @param {number} input.patientPercent % del gasto reconocido a cargo del asegurado (coaseguro)
 * @param {string|null} [input.coinsuranceCap] tope del coaseguro por evento
 * @param {string} [input.copay] copago fijo a cargo del asegurado
 * @param {string|null} [input.serviceLimit] tope que paga la aseguradora por este servicio
 * @param {string|null} [input.insuredLimit] suma máxima asegurada
 * @param {string} [input.order] orden de aplicación de la póliza
 */
function calculate(input) {
  const order = input.order ?? 'deductible_first';
  if (!ORDERS.has(order)) throw new Error('Orden de aplicación no admitido');
  const amount = cents(input.amount);
  const tariff = (input.recognizedTariff ?? null) === null ? amount : cents(input.recognizedTariff);
  const recognized = Math.min(amount, tariff);
  const excess = amount - recognized;
  const deductible = cents(input.deductiblePending ?? 0);
  const percent = Number(input.patientPercent ?? 0);

  let deductibleApplied;
  let coinsurance;
  if (order === 'deductible_first') {
    deductibleApplied = Math.min(recognized, deductible);
    coinsurance = percentOf(recognized - deductibleApplied, percent);
  } else {
    coinsurance = percentOf(recognized, percent);
    deductibleApplied = Math.min(recognized - coinsurance, deductible);
  }
  let coinsuranceCapped = 0;
  if ((input.coinsuranceCap ?? null) !== null && coinsurance > cents(input.coinsuranceCap)) {
    coinsuranceCapped = coinsurance - cents(input.coinsuranceCap);
    coinsurance -= coinsuranceCapped;
  }
  const afterShares = recognized - deductibleApplied - coinsurance;
  const copay = Math.min(afterShares, cents(input.copay ?? 0));
  let insurer = afterShares - copay;
  const limits = [input.serviceLimit, input.insuredLimit].filter((value) => (value ?? null) !== null).map(cents);
  const cap = limits.length ? Math.min(...limits) : null;
  const overLimit = cap !== null && insurer > cap ? insurer - cap : 0;
  insurer -= overLimit;

  const patient = amount - insurer;
  const lines = [
    { key: 'excess', amount: fromCents(excess) },
    { key: 'deductible', amount: fromCents(deductibleApplied) },
    { key: 'coinsurance', amount: fromCents(coinsurance) },
    { key: 'copay', amount: fromCents(copay) },
    { key: 'over_limit', amount: fromCents(overLimit) },
  ].filter((line) => cents(line.amount) > 0);
  return {
    currency: input.currency,
    modality: input.modality,
    order,
    amount: fromCents(amount),
    recognizedAmount: fromCents(recognized),
    // Solo en reembolso el asegurado paga todo y luego recupera lo que reconoce la aseguradora.
    advance: input.modality === 'out' ? fromCents(amount) : null,
    insurerPays: fromCents(insurer),
    patientPays: fromCents(patient),
    lines,
    share: amount === 0 ? 0 : Number(((insurer / amount) * 100).toFixed(2)),
  };
}

module.exports = { calculate, ORDERS };
