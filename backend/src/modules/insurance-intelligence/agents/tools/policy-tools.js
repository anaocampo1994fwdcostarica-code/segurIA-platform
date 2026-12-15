// Herramientas de solo lectura sobre la póliza de la sesión y Knowledge visible.
const { z } = require('zod');
const { CLAUSE_TYPES } = require('../../../insurance-policies/clause.service');
const { defineTool } = require('../tool-registry');
const sources = require('../sources');
const { keywords, redact } = require('../../text-safety');
const benefits = require('../../../insurance-policies/benefit.service');
const CONTRACT_CLAUSE_TYPES = [
  'coverage',
  'exclusion',
  'exception',
  'requirement',
  'waiting_period',
  'territorial_restriction',
  'special_condition',
  'network_condition',
  'definition',
  'procedure',
  'limit',
  'sublimit',
];
const SEARCHABLE_CLAUSE_TYPES = [...new Set([...CLAUSE_TYPES, ...CONTRACT_CLAUSE_TYPES])];

const POLICY_AGENTS = [
  'seguro_chat',
  'coverage_ai',
  'exclusion_ai',
  'claim_assistant',
  'cost_advisor',
  'document_check',
  'policy_reader',
];
const hasVersion = (run) => Boolean(run.scope.version);
const query = z.string().trim().min(2).max(300).describe('Qué se busca, en palabras del dominio');
const found = z.object({
  resultados: z.array(
    z.object({ ref: z.string(), tipo: z.string(), pagina: z.number().nullable(), texto: z.string() }),
  ),
  aviso: z.string().optional(),
});

const show = (run, items, aviso) => ({
  resultados: run.state.evidence.add(items).map((item) => ({
    ref: item.ref,
    tipo: item.kind,
    pagina: item.pageNumber,
    texto: item.text,
  })),
  aviso:
    aviso ??
    (items.length === 0
      ? 'Sin resultados. Pruebe una consulta distinta (no la misma) o abstenga.'
      : 'Estos son todos los resultados de esta consulta: repetirla devuelve lo mismo. Si bastan, llame a finalizar_respuesta citando ref y quote literal.'),
});

defineTool({
  name: 'consultar_poliza',
  label: 'Póliza consultada',
  description:
    'Devuelve el ramo, la versión y cuántas cláusulas confirmadas hay de cada tipo en la póliza de esta consulta. No devuelve el texto.',
  agents: POLICY_AGENTS,
  available: hasVersion,
  input: z.strictObject({}),
  output: z.object({ ramo: z.string(), version: z.number(), clausulasConfirmadas: z.record(z.string(), z.number()) }),
  async run(args, run) {
    const { version } = run.scope;
    const rows = await sources.confirmedClauses(run.ctx, version);
    const count = {};
    for (const row of rows) count[row.clauseType] = (count[row.clauseType] ?? 0) + 1;
    return { ramo: version.policyType, version: version.versionNumber, clausulasConfirmadas: count };
  },
});

defineTool({
  name: 'buscar_clausulas',
  label: 'Cláusulas recuperadas',
  description:
    'Busca cláusulas CONFIRMADAS de la póliza (máx. 8) y devuelve su texto literal con una referencia (C1, C2…) para citar. Una búsqueda suele bastar: repetir la misma consulta devuelve el mismo resultado. Solo vuelva a buscar con otro tema o tipos distintos.',
  agents: POLICY_AGENTS,
  // PolicyReader sobre documentos contractuales no tiene versión: no debe leer cláusulas de ninguna.
  available: (run) => hasVersion(run) && (run.agent?.id !== 'policy_reader' || Boolean(run.scope.version.versionId)),
  maxChars: 9_000,
  // El resultado depende de las palabras clave y los tipos, no de la redacción exacta.
  signature: ({ consulta, tipos, fecha }) => ({ palabras: [...keywords(consulta)], tipos, fecha }),
  input: z.strictObject({
    consulta: query,
    tipos: z.array(z.enum(SEARCHABLE_CLAUSE_TYPES)).min(1).max(SEARCHABLE_CLAUSE_TYPES.length).optional(),
    fecha: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  }),
  output: found,
  async run({ consulta, tipos, fecha }, run) {
    // El agente solo alcanza sus propios tipos de cláusula, pida lo que pida el modelo.
    const allowed = run.agent.clauseTypes;
    const types = allowed ? (tipos ?? allowed).filter((type) => allowed.includes(type)) : tipos;
    const contractAllowed = run.agent.contractClauseTypes;
    const contractTypes = contractAllowed
      ? (tipos ?? contractAllowed).filter((type) => contractAllowed.includes(type))
      : tipos;
    if (types?.length === 0 && (!fecha || contractTypes?.length === 0)) return show(run, []);
    const legacy =
      types?.length === 0 ? [] : await sources.searchClauses(run.ctx, run.scope.version, { types, query: consulta });
    if (!fecha) return show(run, legacy);
    if (!run.shared.userText.includes(fecha))
      return show(
        run,
        legacy,
        'La fecha debe aparecer en su consulta; solicítela antes de consultar cláusulas contractuales.',
      );
    const resolved = await sources.searchContractClauses(run.ctx, run.scope.version, {
      types: contractTypes,
      query: consulta,
      asOf: fecha,
    });
    const items = [...legacy, ...resolved.items];
    const notice =
      resolved.status !== 'resolved_sources'
        ? 'Las fuentes contractuales tienen conflicto o evidencia insuficiente para esa fecha; no concluya una condición y solicite aclaración.'
        : undefined;
    return show(run, items, notice);
  },
});

defineTool({
  name: 'consultar_conocimiento',
  label: 'Material verificado consultado',
  description:
    'Busca en SegurIA Knowledge (material publicado y verificado, máx. 4). Explica conceptos o procedimientos; no es parte del contrato. Referencias K1, K2…',
  agents: ['seguro_chat', 'coverage_ai', 'claim_assistant'],
  available: hasVersion,
  signature: ({ consulta }) => ({ palabras: [...keywords(consulta)] }),
  input: z.strictObject({ consulta: query }),
  output: found,
  async run({ consulta }, run) {
    return show(run, await sources.searchKnowledge(run.ctx, run.scope.version, { query: consulta }));
  },
});

defineTool({
  name: 'consultar_beneficios_contratados',
  label: 'Beneficios contractuales consultados por fecha',
  description:
    'Consulta evidencia manual verificable de beneficios de esta póliza para una fecha ISO indicada por el titular. Distingue oferta de contratación y devuelve citas; no decide cobertura oficial.',
  agents: ['seguro_chat', 'coverage_ai', 'exclusion_ai', 'claim_assistant'],
  available: hasVersion,
  input: z.strictObject({ fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  output: z.object({
    estadoFuentes: z.string(),
    beneficios: z.array(
      z.object({
        nombre: z.string(),
        estado: z.string(),
        limite: z.string().nullable(),
        moneda: z.string().nullable(),
        ref: z.string().nullable(),
        cita: z.string().nullable(),
        pagina: z.number().nullable(),
      }),
    ),
    aviso: z.string().optional(),
  }),
  async run({ fecha }, run) {
    // La fecha de la herramienta no puede proceder de una suposición del modelo.
    if (!run.shared.userText.includes(fecha))
      return {
        estadoFuentes: 'fecha_no_confirmada',
        beneficios: [],
        aviso: 'Pida al titular la fecha en formato AAAA-MM-DD.',
      };
    const resolved = await benefits.resolveForDate(run.ctx, run.scope.version.policyId, fecha);
    run.state.facts ??= {};
    run.state.facts.contractAsOf = fecha;
    const rows = resolved.benefits.slice(0, 20).map((entry) => {
      const benefit = entry.status === 'contracted_documented' ? entry.contracted : null;
      const [evidence] = benefit
        ? run.state.evidence.add([
            {
              type: 'benefit',
              id: benefit.id,
              kind: 'beneficio_contractual',
              title: benefit.name,
              text: redact(benefit.sourceQuote, run.scope.version).slice(0, 600),
              pageNumber: benefit.sourcePage,
              sectionRef: null,
              sourceUrl: null,
              verifiedAt: benefit.createdAt ?? null,
            },
          ])
        : [];
      return {
        nombre: benefit?.name ?? entry.benefitKey,
        estado: entry.status,
        limite: benefit?.limitAmount ?? null,
        moneda: benefit?.currency ?? null,
        ref: evidence?.ref ?? null,
        cita: evidence?.text ?? null,
        pagina: evidence?.pageNumber ?? null,
      };
    });
    return {
      estadoFuentes: resolved.sources.status,
      beneficios: rows,
      aviso: 'Las opciones ofrecidas no acreditan contratación. La aseguradora decide la cobertura oficial.',
    };
  },
});
