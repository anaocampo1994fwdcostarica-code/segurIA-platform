// FinancialInsights: el modelo nunca recibe ni devuelve nombres internos (totalOutflow, outOfPocket,
// out_of_pocket…). Los indicadores se le entregan con rótulos en español y, si aun así escribe un nombre
// interno, se reemplaza por su rótulo; cualquier otro identificador técnico descarta la explicación.

const { numbersIn } = require('./text-safety');

// Rótulos de las columnas de un resumen por moneda (finance.summary → currencies[]).
// Los rótulos son los mismos que usa la tabla de «Mis finanzas» (Primas, Deducibles, Copagos, Gastos directos…).
const ROW_LABELS = Object.freeze({
  currency: 'moneda',
  expenses: 'gastos registrados',
  premiums: 'primas',
  deductible: 'deducibles',
  copay: 'copagos',
  outOfPocket: 'gastos directos',
  other: 'otros gastos',
  reimbursementsReceived: 'reembolsos recibidos',
  totalOutflow: 'salida total de dinero',
});

// Categorías de gasto (personal_expenses.expense_type) y su nombre en el resumen mensual.
const CATEGORY_LABELS = Object.freeze({
  premium: 'primas',
  deductible: 'deducibles',
  copay: 'copagos',
  out_of_pocket: 'gastos directos',
  other: 'otros gastos',
});

// Contenedores que el modelo ve y que elige como «fuente» de cada observación.
const SOURCE_LABELS = Object.freeze({ currencies: 'por_moneda', monthly: 'por_mes' });
const CANONICAL_SOURCE = Object.freeze({
  por_moneda: 'currencies',
  por_mes: 'monthly',
  currencies: 'currencies',
  monthly: 'monthly',
});

// ---------------------------------------------------------------------------------------------
// Montos: el mismo formato que el resto de la app (₡110 000,00; $1 500,00). Solo cambia cómo se escribe: el
// valor no se toca, así que la validación de cifras compara siempre el mismo número.
// ---------------------------------------------------------------------------------------------
const NBSP = '\u00a0';
const SYMBOLS = Object.freeze({ CRC: '₡', USD: '$' });
const NUMERIC = /^-?\d+(\.\d+)?$/;

/** «110000.00» + CRC → «₡110 000,00» (espacio de no separación en los miles). */
function formatAmount(value, currency) {
  const text = String(value).trim();
  if (!NUMERIC.test(text)) return text;
  const negative = text.startsWith('-');
  const [whole, fraction = ''] = text.replace('-', '').split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  const symbol = SYMBOLS[currency] ?? (currency ? `${currency}${NBSP}` : '');
  return `${negative ? '-' : ''}${symbol}${grouped},${fraction.padEnd(2, '0')}`;
}
const money = (value, currency) =>
  typeof value === 'string' && NUMERIC.test(value) ? formatAmount(value, currency) : value;

const translateRow = (row) =>
  Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      ROW_LABELS[key] ?? key,
      key === 'currency' ? value : money(value, row.currency),
    ]),
  );

const translateMonth = (row) => ({
  mes: row.month,
  moneda: row.currency,
  'gastos registrados': money(row.expenses, row.currency),
  'reembolsos recibidos': money(row.reimbursementsReceived, row.currency),
  'por categoría': Object.fromEntries(
    Object.entries(row.categories ?? {}).map(([key, value]) => [
      CATEGORY_LABELS[key] ?? key,
      money(value, row.currency),
    ]),
  ),
});

/** Indicadores tal como los ve el modelo: claves y categorías en español y montos con formato de pantalla. */
function forModel({ currencies = [], monthly = [] }) {
  return {
    [SOURCE_LABELS.currencies]: currencies.map(translateRow),
    [SOURCE_LABELS.monthly]: monthly.map(translateMonth),
  };
}

// Cifra canónica (sin separadores ni ceros decimales) → monedas en las que aparece como indicador.
function amountIndex(metrics) {
  const index = new Map();
  const add = (value, currency) => {
    if (typeof value !== 'string' || !NUMERIC.test(value) || !currency) return;
    const key = numbersIn(value)[0];
    if (!index.has(key)) index.set(key, new Set());
    index.get(key).add(currency);
  };
  for (const row of metrics?.currencies ?? [])
    for (const [key, value] of Object.entries(row)) if (key !== 'currency') add(value, row.currency);
  for (const row of metrics?.monthly ?? []) {
    add(row.expenses, row.currency);
    add(row.reimbursementsReceived, row.currency);
    for (const value of Object.values(row.categories ?? {})) add(value, row.currency);
  }
  return index;
}

const SYMBOL_CURRENCY = Object.freeze({ '₡': 'CRC', CRC: 'CRC', $: 'USD', US$: 'USD', USD: 'USD' });
// [símbolo] número: el número usa la misma forma que reconoce el validador de cifras.
const AMOUNT_TOKEN =
  /(?:(₡|US\$|\$|CRC|USD)[ \u00a0]?)?(\d+(?:(?:[.,]|[^\S\t](?=\d{3}(?!\d)))\d+)*)(?:[ \u00a0]+(?:colones|d[oó]lares)\b)?/giu;

/**
 * Reescribe los montos del texto con el formato de pantalla. SOLO toca una cifra que coincide con un indicador
 * calculado y cuya moneda es inequívoca, y solo si parece un monto (lleva decimales o símbolo de moneda): un año,
 * un conteo o un porcentaje no se tocan. El valor no cambia, solo su escritura.
 */
function displayAmounts(text, metrics) {
  const index = amountIndex(metrics);
  if (!index.size) return String(text);
  return String(text).replace(AMOUNT_TOKEN, (match, symbol, number) => {
    const key = numbersIn(number)[0];
    const currencies = index.get(key);
    if (!currencies || currencies.size !== 1) return match;
    const [currency] = currencies;
    const hasDecimals = /[.,]\d{1,2}$/.test(number);
    if (!symbol && !hasDecimals) return match;
    if (symbol && SYMBOL_CURRENCY[symbol.toUpperCase()] !== currency) return match;
    return formatAmount(key, currency);
  });
}

// Nombre interno → rótulo. Se buscan sin distinguir mayúsculas y como palabra completa.
const INTERNAL_NAMES = Object.freeze({
  ...Object.fromEntries(Object.entries(ROW_LABELS).filter(([key]) => key !== 'currency')),
  ...Object.fromEntries(Object.entries(CATEGORY_LABELS).filter(([key]) => key.includes('_') || key === 'premium')),
  reimbursements_received: ROW_LABELS.reimbursementsReceived,
  total_outflow: ROW_LABELS.totalOutflow,
  claimSpend: 'gasto médico de los reembolsos',
  claimSpendMonthly: 'gasto médico mensual de los reembolsos',
  currencies: 'totales por moneda',
  monthly: 'movimientos por mes',
});
// «expenses», «premium», «other», «copay», «deductible» son palabras sueltas del inglés; solo se corrigen en
// minúsculas si no forman parte de una frase en español, por eso van aparte y exigen la clave exacta.
const AMBIGUOUS = new Set(['expenses', 'other', 'copay', 'deductible', 'premium']);
const NAME_PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}_])(${Object.keys(INTERNAL_NAMES)
    .filter((name) => !AMBIGUOUS.has(name))
    .sort((a, b) => b.length - a.length)
    .join('|')})(?![\\p{L}\\p{N}_])`,
  'giu',
);
// Un identificador técnico que no está en la tabla: camelCase o snake_case dentro del texto.
const TECHNICAL_TOKEN =
  /(?<![\p{L}\p{N}])[a-z]+(?:[A-Z][a-z0-9]+)+(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])[a-z]+(?:_[a-z0-9]+)+(?![\p{L}\p{N}])/u;

const byLowerName = new Map(Object.entries(INTERNAL_NAMES).map(([name, label]) => [name.toLowerCase(), label]));

/** Reemplaza los nombres internos conocidos por su rótulo en español. */
// «Gasto de bolsillo» es como lo llamaba la explicación; la tabla de Mis finanzas dice «Gastos directos».
const LEGACY_PHRASES = [
  [/\bgastos de bolsillo\b/gi, 'gastos directos'],
  [/\bgasto de bolsillo\b/gi, 'gasto directo'],
];
const sanitize = (text) =>
  LEGACY_PHRASES.reduce(
    (result, [pattern, label]) => result.replace(pattern, label),
    String(text ?? '').replace(NAME_PATTERN, (name) => byLowerName.get(name.toLowerCase()) ?? name),
  );

/** Tras sanear, ¿queda un identificador técnico que no se sabe traducir? */
const hasUnknownTechnicalName = (text) => TECHNICAL_TOKEN.test(sanitize(text));

/** Texto para mostrar: rótulos de la tabla y montos con formato de pantalla; las cifras no cambian de valor. */
const present = (text, metrics) => displayAmounts(sanitize(text), metrics);

/** Resultado guardado de una ejecución anterior: se muestra con los rótulos y el formato, sin tocar las cifras. */
function cleanStoredInsight(data) {
  if (!data || typeof data !== 'object') return data;
  return {
    ...data,
    ...(typeof data.summary === 'string' && { summary: present(data.summary, data.metrics) }),
    ...(Array.isArray(data.observations) && {
      observations: data.observations.map((item) =>
        item && typeof item.statement === 'string'
          ? { ...item, statement: present(item.statement, data.metrics) }
          : item,
      ),
    }),
  };
}

module.exports = {
  CANONICAL_SOURCE,
  displayAmounts,
  formatAmount,
  CATEGORY_LABELS,
  ROW_LABELS,
  SOURCE_LABELS,
  cleanStoredInsight,
  forModel,
  hasUnknownTechnicalName,
  sanitize,
};
