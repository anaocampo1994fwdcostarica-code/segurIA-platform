// CostAdvisor: el modelo elige qué parámetros consultar y pide el cálculo; la aritmética es
// exclusivamente la del servicio determinista existente.
const { z } = require('zod');
const { defineTool } = require('../tool-registry');
const calculator = require('../../../insurance-finance/cost-calculation.service');
const sources = require('../sources');
const { numbersSupported } = require('../../text-safety');
const { requestsGuaranteedPayout } = require('../../safety-intents');

const TYPES = ['deductible', 'copay', 'limit', 'coverage'];
const money = z.string().regex(/^\d{1,10}(\.\d{1,2})?$/);
const result = z.record(z.string(), z.string());

defineTool({
  name: 'consultar_parametros',
  label: 'Deducible, copago y límites consultados',
  description:
    'Devuelve las cláusulas confirmadas de deducible, copago, límite y cobertura con su monto y moneda cuando constan. Referencias C1, C2…',
  agents: ['cost_advisor'],
  maxChars: 12_000,
  available: (run) => Boolean(run.scope.version),
  input: z.strictObject({ fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }),
  output: z.object({
    parametros: z.array(
      z.object({
        ref: z.string(),
        tipo: z.string(),
        monto: z.number().nullable(),
        moneda: z.string().nullable(),
        texto: z.string(),
      }),
    ),
  }),
  async run(args, run) {
    const only = run.input.clauseIds?.length ? run.input.clauseIds : null;
    const rows = (await sources.confirmedClauses(run.ctx, run.scope.version, TYPES))
      .filter((row) => !only || only.includes(row.id))
      .slice(0, 12);
    const items = await sources.liveSources(run.ctx, run.scope.version, { clauseIds: rows.map((row) => row.id) });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const parametros = run.state.evidence.add(items ?? []).map((item) => ({
      ref: item.ref,
      tipo: item.kind,
      monto: byId.get(item.id).amount,
      moneda: byId.get(item.id).currency,
      texto: item.text,
    }));
    const fecha = args.fecha;
    if (fecha && run.shared.userText.includes(fecha)) {
      const resolved = await sources.searchContractClauses(run.ctx, run.scope.version, {
        types: ['deductible', 'copay', 'limit', 'sublimit', 'coverage', 'special_condition'],
        query: 'deducible copago límite cobertura', asOf: fecha, limit: 12,
      });
      if (resolved.status === 'resolved_sources') {
        parametros.push(...run.state.evidence.add(resolved.items).map((item) => ({
          ref: item.ref, tipo: item.kind, monto: null, moneda: null, texto: item.text,
        })));
        run.state.facts.contractAsOf = fecha;
      }
    }
    run.state.facts.parameters = parametros;
    return { parametros };
  },
});

/** Moneda escrita como la diría el titular. */
const asCurrencyCodes = (text) =>
  String(text)
    .replace(/colones|col[oó]n\b|₡/gi, ' CRC ')
    .replace(/d[oó]lar(es)?|US\$/gi, ' USD ');

/** Control contra parámetros inventados u omitidos por el modelo. Devuelve el motivo o null. */
function checkScenario(args, run) {
  if (requestsGuaranteedPayout(run.shared.userText))
    return 'No se puede calcular un pago garantizado. Reformule la solicitud como una estimación orientativa.';
  const parameters = run.state.facts.parameters;
  if (!parameters) return 'Consulte primero los parámetros de la póliza.';
  const said = [run.shared.userText, ...(run.shared.userHistory ?? [])].map(asCurrencyCodes);
  const known = [
    ...said,
    ...parameters.flatMap((item) => [item.texto, `${item.monto ?? ''}`, item.moneda ?? '']),
    JSON.stringify(run.state.facts.recalled ?? []),
  ];
  const used = [args.amount, args.deductible, args.copayPercent, args.copayFixed, args.limit]
    .filter((value) => value !== null && Number(value) !== 0)
    .map(String);
  if (!numbersSupported(used.join(' ; '), known) || !known.some((text) => text.includes(args.currency)))
    return 'Hay valores o una moneda que no constan en la consulta ni en las cláusulas. Pida aclaración.';
  // Omitir un deducible o copago que la póliza sí establece inflaría la estimación.
  const form = run.input.scenario;
  const waived = (word, field) =>
    (form && Number(form[field] ?? 0) === 0) ||
    said.some((text) => new RegExp(`(sin ${word}|${word}\\D{0,8}\\b0\\b)`, 'i').test(text));
  const has = (type) => parameters.some((item) => item.tipo === type);
  if (Number(args.deductible) === 0 && has('deductible') && !waived('deducible', 'deductible'))
    return 'La póliza establece un deducible: indíquelo o pida aclaración.';
  if (args.copayPercent === 0 && Number(args.copayFixed) === 0 && has('copay') && !waived('copago', 'copayPercent'))
    return 'La póliza establece un copago: indíquelo o pida aclaración.';
  return null;
}

defineTool({
  name: 'calcular_estimacion',
  label: 'Herramienta de cálculo ejecutada',
  description:
    'Calcula una estimación con el método determinista de SegurIA (deducible, copago, tope). Los valores deben proceder del titular, de una cláusula consultada o de un escenario recordado: no los invente. Una sola moneda.',
  agents: ['cost_advisor'],
  input: z.strictObject({
    currency: z.enum(['CRC', 'USD']),
    amount: money,
    deductible: money,
    copayPercent: z.number().min(0).max(100).default(0),
    copayFixed: money.default('0'),
    limit: money.nullable().default(null),
  }),
  output: z.object({ calculo: result.optional(), error: z.string().optional() }),
  run(args, run) {
    const problem = checkScenario(args, run);
    if (problem) return { error: problem };
    run.state.facts.calculation = calculator.estimate(args);
    run.state.facts.scenario = args;
    return { calculo: run.state.facts.calculation };
  },
});
