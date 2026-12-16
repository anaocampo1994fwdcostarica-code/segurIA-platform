// FinancialInsights: el modelo elige indicadores y períodos; las agregaciones son deterministas.
// El titular y la póliza salen de la sesión y de la solicitud, nunca del modelo.
const { z } = require('zod');
const { defineTool } = require('../tool-registry');
const finance = require('../../../insurance-finance/finance.service');
const { forModel } = require('../../finance-labels');

const period = z.strictObject({ desde: z.iso.date(), hasta: z.iso.date() });
const indicators = z.object({
  desde: z.string().nullable(),
  hasta: z.string().nullable(),
  por_moneda: z.array(z.record(z.string(), z.unknown())),
  por_mes: z.array(z.record(z.string(), z.unknown())),
  nota: z.string(),
});

/** Los filtros fijados por el titular prevalecen; el modelo solo puede acotar dentro de ellos. */
async function summaryFor(run, { moneda, desde, hasta } = {}) {
  const chosen = run.input.filters ?? {};
  const within = (value) =>
    chosen.from && value < chosen.from ? chosen.from : chosen.to && value > chosen.to ? chosen.to : value;
  const filters = {
    ...chosen,
    ...(!chosen.currency && moneda && { currency: moneda }),
    ...(desde && { from: within(desde) }),
    ...(hasta && { to: within(hasta) }),
  };
  const data = await finance.summary(run.ctx, filters);
  // Los identificadores y los nombres internos no viajan al proveedor: claves y categorías en español.
  const shown = {
    desde: data.from ?? null,
    hasta: data.to ?? null,
    ...forModel({ currencies: data.currencies, monthly: data.monthly.slice(-24) }),
    nota: 'Montos por moneda, sin conversión entre CRC y USD. Use estos rótulos tal como aparecen.',
  };
  run.state.facts.indicators = [...(run.state.facts.indicators ?? []), shown];
  return shown;
}

defineTool({
  name: 'obtener_indicadores',
  label: 'Indicadores financieros calculados',
  description:
    'Totales de gastos propios, categorías y abonos recibidos, por moneda y por mes. Puede acotar moneda o fechas dentro de lo que pidió el titular.',
  agents: ['financial_insights'],
  maxChars: 12_000,
  input: z.strictObject({
    moneda: z.enum(['CRC', 'USD']).optional(),
    desde: z.iso.date().optional(),
    hasta: z.iso.date().optional(),
  }),
  output: indicators,
  run: (args, run) => summaryFor(run, args),
});

defineTool({
  name: 'comparar_periodos',
  label: 'Períodos comparados',
  description: 'Calcula los indicadores de dos períodos para compararlos. No calcula diferencias ni tendencias.',
  agents: ['financial_insights'],
  maxChars: 12_000,
  input: z.strictObject({ primero: period, segundo: period }),
  output: z.object({ primero: indicators, segundo: indicators }),
  run: async ({ primero, segundo }, run) => ({
    primero: await summaryFor(run, primero),
    segundo: await summaryFor(run, segundo),
  }),
});
