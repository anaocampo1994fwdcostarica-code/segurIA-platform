const benefits = require('../../src/modules/insurance-policies/benefit.service');
const { getTool } = require('../../src/modules/insurance-intelligence/agents/tool-registry');
const { createEvidenceRegistry } = require('../../src/modules/insurance-intelligence/agents/working-memory');
require('../../src/modules/insurance-intelligence/agents/definitions');

const tool = getTool('consultar_beneficios_contratados');
const makeRun = (userText) => ({
  ctx: { userId: 'owner' },
  scope: { version: { policyId: 'policy', policyType: 'medical' } },
  shared: { userText },
  state: { evidence: createEvidenceRegistry() },
});

afterEach(() => jest.restoreAllMocks());

test('rechaza la fecha que el modelo inventa y no consulta el contrato', async () => {
  const resolve = jest.spyOn(benefits, 'resolveForDate');
  const result = await tool.run({ fecha: '2026-06-01' }, makeRun('¿Qué cobertura tengo?'));
  expect(result.estadoFuentes).toBe('fecha_no_confirmada');
  expect(resolve).not.toHaveBeenCalled();
});

test('cita solo el beneficio contratado y no convierte ofertas en cobertura', async () => {
  jest.spyOn(benefits, 'resolveForDate').mockResolvedValue({
    sources: { status: 'resolved_sources' },
    benefits: [
      {
        benefitKey: 'suma_asegurada',
        status: 'contracted_documented',
        contracted: {
          id: 'benefit-100',
          name: 'Suma asegurada',
          limitAmount: '100000000.00',
          currency: 'CRC',
          sourceQuote: 'Plan contratado 100000000 CRC',
          sourcePage: 2,
        },
      },
      { benefitKey: 'plan_500', status: 'contract_not_established', contracted: null },
    ],
  });
  const run = makeRun('Incidente del 2026-06-01');
  const result = await tool.run({ fecha: '2026-06-01' }, run);
  expect(result.beneficios[0]).toMatchObject({ estado: 'contracted_documented', limite: '100000000.00', ref: 'C1' });
  expect(result.beneficios[1]).toMatchObject({ estado: 'contract_not_established', limite: null, ref: null });
  expect(run.state.facts.contractAsOf).toBe('2026-06-01');
  expect(run.state.evidence.all()).toHaveLength(1);
  expect(benefits.resolveForDate).toHaveBeenCalledWith(run.ctx, 'policy', '2026-06-01');
});

test('ExclusionAI puede consultar el beneficio por fecha explícita, sin afirmar que se aplica', async () => {
  const agent = require('../../src/modules/insurance-intelligence/agents/definitions').getAgent('exclusion_ai');
  expect(agent.tools).toContain('consultar_beneficios_contratados');
  const resolve = jest.spyOn(benefits, 'resolveForDate').mockResolvedValue({
    sources: { status: 'resolved_sources' },
    benefits: [
      {
        benefitKey: 'asistencia_viaje',
        status: 'contracted_documented',
        contracted: {
          id: 'benefit-1',
          name: 'Asistencia de viaje',
          limitAmount: null,
          currency: null,
          sourceQuote: 'Asistencia de viaje contratada',
          sourcePage: 3,
        },
      },
    ],
  });
  const run = makeRun('Incidente del 2026-06-01');
  const result = await tool.run({ fecha: '2026-06-01' }, run);
  expect(resolve).toHaveBeenCalledWith(run.ctx, 'policy', '2026-06-01');
  expect(result.beneficios[0]).toMatchObject({ estado: 'contracted_documented', ref: 'C1', pagina: 3 });
  expect(result.aviso).toMatch(/aseguradora decide/i);
});
