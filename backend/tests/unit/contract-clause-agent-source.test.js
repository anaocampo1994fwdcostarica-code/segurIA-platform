const contractClauses = require('../../src/modules/insurance-policies/contract-clause.service');
const clauses = require('../../src/modules/insurance-policies/clause.service');
const sources = require('../../src/modules/insurance-intelligence/agents/sources');
const { getTool } = require('../../src/modules/insurance-intelligence/agents/tool-registry');
const { createEvidenceRegistry } = require('../../src/modules/insurance-intelligence/agents/working-memory');
require('../../src/modules/insurance-intelligence/agents/definitions');

const version = { policyId: 'policy', policyType: 'medical', policyNumber: 'SINT-001' };
const ctx = { userId: 'owner', role: 'insured' };

afterEach(() => jest.restoreAllMocks());

test('recupera solo cláusulas documentadas y vigentes con fuente y página verificables', async () => {
  jest.spyOn(contractClauses, 'resolveForDate').mockResolvedValue({
    sources: { status: 'resolved_sources' },
    clauses: [
      {
        status: 'documented',
        effective: [
          {
            id: 'clause-1',
            clauseType: 'network_condition',
            title: 'Red',
            sourceQuote: 'Atención en red autorizada',
            sourcePage: 4,
            sectionRef: '3.2',
          },
        ],
      },
      {
        status: 'conflict',
        effective: [
          {
            id: 'clause-2',
            clauseType: 'exclusion',
            title: 'Exclusión',
            sourceQuote: 'Texto no resuelto',
            sourcePage: 8,
          },
        ],
      },
    ],
  });
  const result = await sources.searchContractClauses(ctx, version, {
    types: ['network_condition', 'exclusion'],
    query: 'red autorizada',
    asOf: '2026-06-01',
  });
  expect(contractClauses.resolveForDate).toHaveBeenCalledWith(ctx, 'policy', '2026-06-01');
  expect(result).toEqual({
    status: 'resolved_sources',
    items: [
      expect.objectContaining({
        type: 'contract_clause',
        id: 'clause-1',
        pageNumber: 4,
        sectionRef: '3.2',
        text: 'Atención en red autorizada',
      }),
    ],
  });
});

test('no devuelve cláusulas contractuales si las fuentes están en conflicto', async () => {
  jest.spyOn(contractClauses, 'resolveForDate').mockResolvedValue({ sources: { status: 'conflict' }, clauses: [] });
  await expect(sources.searchContractClauses(ctx, version, { asOf: '2026-06-01' })).resolves.toEqual({
    status: 'conflict',
    items: [],
  });
});

test('la herramienta exige que la fecha contractual conste en el mensaje del titular', async () => {
  jest.spyOn(clauses, 'listForVersion').mockResolvedValue([]);
  const resolve = jest.spyOn(contractClauses, 'resolveForDate');
  const agent = getTool('buscar_clausulas').agents.find((id) => id === 'coverage_ai');
  const run = {
    agent: getAgent(agent),
    ctx,
    scope: { version },
    shared: { userText: '¿Qué cubre mi póliza?' },
    state: { evidence: createEvidenceRegistry(), facts: {} },
  };
  const result = await getTool('buscar_clausulas').run({ consulta: 'hospitalización', fecha: '2026-06-01' }, run);
  expect(result.aviso).toMatch(/fecha debe aparecer/i);
  expect(resolve).not.toHaveBeenCalled();
});

test('CoverageAI puede pedir una condición de red del expediente con la fecha del titular', async () => {
  jest.spyOn(clauses, 'listForVersion').mockResolvedValue([]);
  jest.spyOn(sources, 'searchContractClauses').mockResolvedValue({
    status: 'resolved_sources',
    items: [
      {
        type: 'contract_clause',
        id: 'clause-network',
        kind: 'network_condition',
        title: 'Red hospitalaria',
        text: 'Atención en red autorizada',
        pageNumber: 4,
        sectionRef: '3.2',
      },
    ],
  });
  const run = {
    agent: getAgent('coverage_ai'),
    ctx,
    scope: { version },
    shared: { userText: 'Incidente 2026-06-01; ¿aplica la red hospitalaria?' },
    state: { evidence: createEvidenceRegistry(), facts: {} },
  };
  const result = await getTool('buscar_clausulas').run(
    {
      consulta: 'red hospitalaria',
      tipos: ['network_condition'],
      fecha: '2026-06-01',
    },
    run,
  );
  expect(sources.searchContractClauses).toHaveBeenCalledWith(
    ctx,
    version,
    expect.objectContaining({
      types: ['network_condition'],
      asOf: '2026-06-01',
    }),
  );
  expect(result.resultados[0]).toMatchObject({ tipo: 'network_condition', pagina: 4 });
});

function getAgent(id) {
  return require('../../src/modules/insurance-intelligence/agents/definitions').getAgent(id);
}
