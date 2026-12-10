const contractClauses = require('../../src/modules/insurance-policies/contract-clause.service');
const clauses = require('../../src/modules/insurance-policies/clause.service');
const sources = require('../../src/modules/insurance-intelligence/agents/sources');
const { getTool } = require('../../src/modules/insurance-intelligence/agents/tool-registry');
const { createEvidenceRegistry } = require('../../src/modules/insurance-intelligence/agents/working-memory');
require('../../src/modules/insurance-intelligence/agents/definitions');

const version = { policyId: 'policy', policyType: 'medical', policyNumber: 'SINT-001' };
const ctx = { userId: 'owner', role: 'insured' };
const makeRun = (agent, userText) => ({
  agent: require('../../src/modules/insurance-intelligence/agents/definitions').getAgent(agent),
  ctx,
  scope: { version },
  shared: { userText },
  input: { items: [] },
  state: { evidence: createEvidenceRegistry(), facts: {} },
});

afterEach(() => jest.restoreAllMocks());

test('CostAdvisor solo incorpora cláusulas de costos con fecha explícita y conserva cita', async () => {
  jest.spyOn(clauses, 'listForVersion').mockResolvedValue([]);
  const search = jest.spyOn(sources, 'searchContractClauses').mockResolvedValue({
    status: 'resolved_sources',
    items: [
      {
        type: 'contract_clause',
        id: 'cost-1',
        kind: 'deductible',
        title: 'Deducible',
        text: 'Deducible de 50000 colones',
        pageNumber: 7,
        sectionRef: '4.1',
      },
    ],
  });
  const tool = getTool('consultar_parametros');
  const unconfirmed = makeRun('cost_advisor', '¿Cuánto pago?');
  await tool.run({ fecha: '2026-06-01' }, unconfirmed);
  expect(search).not.toHaveBeenCalled();

  const run = makeRun('cost_advisor', 'Incidente 2026-06-01');
  const result = await tool.run({ fecha: '2026-06-01' }, run);
  expect(search).toHaveBeenCalledWith(
    ctx,
    version,
    expect.objectContaining({
      types: expect.arrayContaining(['deductible', 'copay', 'limit']),
      asOf: '2026-06-01',
    }),
  );
  expect(result.parametros).toEqual([expect.objectContaining({ tipo: 'deductible', ref: 'C1', monto: null })]);
  expect(run.state.evidence.all()[0]).toMatchObject({ text: 'Deducible de 50000 colones', pageNumber: 7 });
});

test('DocumentCheck solo usa requisitos contractuales con fecha explícita y fuente resuelta', async () => {
  jest.spyOn(clauses, 'listForVersion').mockResolvedValue([]);
  const resolve = jest.spyOn(contractClauses, 'resolveForDate').mockResolvedValue({
    sources: { status: 'resolved_sources' },
    clauses: [
      {
        status: 'documented',
        effective: [
          {
            id: 'req-1',
            clauseType: 'requirement',
            title: 'Factura',
            sourceQuote: 'Presentar factura original',
            sourcePage: 9,
            sectionRef: '5.2',
          },
        ],
      },
    ],
  });
  const tool = getTool('consultar_requisitos');
  const unconfirmed = makeRun('document_check', '¿Qué documentos faltan?');
  await tool.run({ fecha: '2026-06-01' }, unconfirmed);
  expect(resolve).not.toHaveBeenCalled();

  const run = makeRun('document_check', 'Reclamación del 2026-06-01');
  const result = await tool.run({ fecha: '2026-06-01' }, run);
  expect(result.requisitos).toEqual([{ ref: 'C1', texto: 'Presentar factura original' }]);
  expect(run.state.evidence.all()[0]).toMatchObject({ pageNumber: 9, sectionRef: '5.2' });
  expect(run.state.facts.contractAsOf).toBe('2026-06-01');
});

test('DocumentCheck excluye requisitos contractuales si hay conflicto de fuentes', async () => {
  jest.spyOn(clauses, 'listForVersion').mockResolvedValue([]);
  jest.spyOn(contractClauses, 'resolveForDate').mockResolvedValue({ sources: { status: 'conflict' }, clauses: [] });
  const result = await getTool('consultar_requisitos').run(
    { fecha: '2026-06-01' },
    makeRun('document_check', 'Reclamación del 2026-06-01'),
  );
  expect(result.requisitos).toEqual([]);
});
