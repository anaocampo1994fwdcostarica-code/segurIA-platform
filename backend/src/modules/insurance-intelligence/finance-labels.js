// FinancialInsights: el modelo nunca recibe ni devuelve nombres internos (totalOutflow, outOfPocket,
// out_of_pocket…). Los indicadores se le entregan con rótulos en español y, si aun así escribe un nombre
// interno, se reemplaza por su rótulo; cualquier otro identificador técnico descarta la explicación.

// Rótulos de las columnas de un resumen por moneda (finance.summary → currencies[]).
const ROW_LABELS = Object.freeze({
  currency: 'moneda',
  expenses: 'gastos registrados',
  premiums: 'primas',
  deductible: 'deducible',
  copay: 'copagos',
  outOfPocket: 'gasto de bolsillo',
  other: 'otros gastos',
  reimbursementsReceived: 'reembolsos recibidos',
  totalOutflow: 'salida total de dinero',
});

// Categorías de gasto (personal_expenses.expense_type) y su nombre en el resumen mensual.
const CATEGORY_LABELS = Object.freeze({
  premium: 'primas',
  deductible: 'deducible',
  copay: 'copagos',
  out_of_pocket: 'gasto de bolsillo',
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

const translateRow = (row) =>
  Object.fromEntries(Object.entries(row).map(([key, value]) => [ROW_LABELS[key] ?? key, value]));

const translateMonth = (row) => ({
  mes: row.month,
  moneda: row.currency,
  'gastos registrados': row.expenses,
  'reembolsos recibidos': row.reimbursementsReceived,
  'por categoría': Object.fromEntries(
    Object.entries(row.categories ?? {}).map(([key, value]) => [CATEGORY_LABELS[key] ?? key, value]),
  ),
});

/** Indicadores tal como los ve el modelo: claves y categorías en español, mismas cifras. */
function forModel({ currencies = [], monthly = [] }) {
  return {
    [SOURCE_LABELS.currencies]: currencies.map(translateRow),
    [SOURCE_LABELS.monthly]: monthly.map(translateMonth),
  };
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
const sanitize = (text) =>
  String(text ?? '').replace(NAME_PATTERN, (name) => byLowerName.get(name.toLowerCase()) ?? name);

/** Tras sanear, ¿queda un identificador técnico que no se sabe traducir? */
const hasUnknownTechnicalName = (text) => TECHNICAL_TOKEN.test(sanitize(text));

/** Resultado guardado de una ejecución anterior: se muestra con los rótulos, sin tocar las cifras. */
function cleanStoredInsight(data) {
  if (!data || typeof data !== 'object') return data;
  return {
    ...data,
    ...(typeof data.summary === 'string' && { summary: sanitize(data.summary) }),
    ...(Array.isArray(data.observations) && {
      observations: data.observations.map((item) =>
        item && typeof item.statement === 'string' ? { ...item, statement: sanitize(item.statement) } : item,
      ),
    }),
  };
}

module.exports = {
  CANONICAL_SOURCE,
  CATEGORY_LABELS,
  ROW_LABELS,
  SOURCE_LABELS,
  cleanStoredInsight,
  forModel,
  hasUnknownTechnicalName,
  sanitize,
};
