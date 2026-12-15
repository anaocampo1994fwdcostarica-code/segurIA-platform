// Orquestación controlada: solo SeguroChat delega, con profundidad 1 y presupuesto compartido.
// El especialista no tiene esta herramienta, así que no hay ciclos entre agentes.
const { z } = require('zod');
const { defineTool } = require('../tool-registry');
const { GLOBAL } = require('../limits');
const { redact } = require('../../text-safety');

const DELEGABLE = ['coverage_ai', 'exclusion_ai', 'claim_assistant', 'cost_advisor'];

defineTool({
  name: 'delegar_agente',
  label: 'Consulta delegada a un especialista',
  description:
    'Delega UNA consulta a un especialista y devuelve sus puntos ya verificados. coverage_ai: coberturas, límites y deducibles. exclusion_ai: exclusiones y plazos de espera. cost_advisor: estimar un gasto concreto con la herramienta de cálculo (incluya los montos que dio el titular). claim_assistant: pasos y requisitos de una reclamación propia registrada.',
  agents: ['seguro_chat'],
  delegates: true,
  maxChars: 8_000,
  available: (run) => run.depth < GLOBAL.depth && Boolean(run.scope.version),
  input: z.strictObject({ agente: z.enum(DELEGABLE), consulta: z.string().trim().min(5).max(500) }),
  output: z.object({
    agente: z.string(),
    estado: z.string(),
    puntos: z.array(z.object({ texto: z.string(), citas: z.array(z.object({ ref: z.string(), quote: z.string() })) })),
    noEncontrado: z.array(z.string()),
    aclaracion: z.string().optional(),
    calculo: z.record(z.string(), z.string()).optional(),
  }),
  async run({ agente, consulta }, run) {
    if (run.shared.delegations >= GLOBAL.delegations)
      return { agente, estado: 'limite_de_delegaciones', puntos: [], noEncontrado: [] };
    if (agente === 'claim_assistant' && !run.scope.claimId)
      return {
        agente,
        estado: 'sin_reclamacion_registrada',
        puntos: [],
        noEncontrado: ['No hay un seguimiento de reclamación abierto para esta póliza.'],
      };
    run.shared.delegations += 1;
    // Carga diferida: el motor depende del registro de herramientas.
    const { runAgent } = require('../runtime');
    const { settle, settleCost } = require('../outcome');
    const result = await runAgent({
      agentId: agente,
      ctx: run.ctx,
      scope: run.scope,
      objective: redact(consulta, run.scope.version),
      parent: run,
    });
    const shaped = agente === 'cost_advisor' ? settleCost(result) : settle(result);
    const { calculation, scenario } = run.state.facts;
    // El escenario estimado queda como recuerdo de CostAdvisor para poder continuarlo.
    if (agente === 'cost_advisor' && calculation && shaped.status === 'answered') {
      const clauseIds = [...new Set(shaped.result.points.flatMap((p) => p.citations.map((c) => c.id)))];
      await require('../memory-policies').remember(
        'cost_advisor',
        { ctx: run.ctx, scope: run.scope, input: {} },
        { topics: ['escenario de gasto'], statements: [], clauseIds, data: { scenario, calculation } },
        result.run.id,
      );
    }
    return {
      agente,
      estado: shaped.status,
      puntos: shaped.result.points.map((point) => ({
        texto: point.statement,
        citas: point.citations.map(({ ref, quote }) => ({ ref, quote })),
      })),
      noEncontrado: shaped.result.notFound,
      ...(shaped.clarification && { aclaracion: shaped.clarification }),
      ...(agente === 'cost_advisor' && run.state.facts.calculation && { calculo: run.state.facts.calculation }),
    };
  },
});
